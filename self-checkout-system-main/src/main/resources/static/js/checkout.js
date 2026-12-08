

// ---------------------------
// Toast Notifications
// ---------------------------

function showToast(message, type = "success") {
    let background;

    switch (type) {
        case "success":
            background = "#28a745";
            break;
        case "error":
            background = "#dc3545";
            break;
        case "warning":
            background = "#ffc107";
            break;
        case "info":
            background = "#0d6efd";
            break;
        default:
            background = "#343a40";
    }

    if (typeof Toastify === "function") {
        Toastify({
            text: message,
            duration: 3000,
            gravity: "top",
            position: "right",
            close: true,
            stopOnFocus: true,
            style: {
                background: background
            }
        }).showToast();
    } else {
        alert(message);
    }
}

// =======================================================
// Self Checkout System
// checkout.js
// Enhanced Kiosk Version
// =======================================================

let html5QrCode = null;
let cameraRunning = false;
let cameraPaused = false;
let cameraInitializing = false;
let cameraCancelRequested = false;
let awaitingModalShown = false;
let cameraOperationQueue = Promise.resolve();
let activeMediaStreamTracks = [];
let cameraModal = null;
let scanInProgress = false;
let lastScannedBarcode = null;
let lastCameraBarcode = null;
let lastCameraScanAt = 0;
let lastCameraContinuousSeenAt = 0;
let currentScannedProduct = null;
let hiResScanTimer = null;
let hiResDecodeRaf = null;
let lastDecodeErrorLogAt = 0;
let decodeAttemptCount = 0;
let cameraOpenedAtPerf = 0;
let lastDecodeSuccessAtPerf = 0;
let currentCartItems = [];
let addingScannedCardProduct = false;
let upiDemoModal = null;
let checkoutInProgress = false;

const DUPLICATE_SCAN_COOLDOWN_MS = 3500;
const CONTINUOUS_PRESENCE_GAP_MS = 1200;
const FAST_DECODE_INTERVAL_MS = 75;

const barcodeCatalogCache = new Map();
const recommendationsCache = new Map();
let preloadCatalogPromise = null;
let cachedNativeEan13Support = null;
let nativeBarcodeDetectorInstance = null;

const scanPerfMetrics = {
    cameraInitSamplesMs: [],
    decodeLatencySamplesMs: [],
    apiLookupSamplesMs: [],
    totalScanSamplesMs: [],
    skippedIdenticalFrames: 0,
    skippedStaticFrames: 0,
    duplicatesSuppressed: 0,
    lastMeasurement: null
};
window.__scanMetrics = scanPerfMetrics;

function getScanPerformanceStats() {
    const avg = (arr) => arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : 0;
    return {
        avgCameraInitMs: avg(scanPerfMetrics.cameraInitSamplesMs),
        avgDecodeMs: avg(scanPerfMetrics.decodeLatencySamplesMs),
        avgApiLookupMs: avg(scanPerfMetrics.apiLookupSamplesMs),
        avgTotalScanMs: avg(scanPerfMetrics.totalScanSamplesMs),
        skippedIdenticalFrames: scanPerfMetrics.skippedIdenticalFrames,
        skippedStaticFrames: scanPerfMetrics.skippedStaticFrames,
        duplicatesSuppressed: scanPerfMetrics.duplicatesSuppressed,
        lastMeasurement: scanPerfMetrics.lastMeasurement
    };
}
window.getScanPerformanceStats = getScanPerformanceStats;

async function prefetchBarcodedCatalog() {
    if (preloadCatalogPromise) {
        return preloadCatalogPromise;
    }
    preloadCatalogPromise = fetch("/api/scan/preload", { credentials: "same-origin" })
        .then((res) => (res.ok ? res.json() : []))
        .then((products) => {
            if (Array.isArray(products)) {
                products.forEach((p) => {
                    if (p && p.barcode) {
                        barcodeCatalogCache.set(String(p.barcode).trim(), p);
                    }
                });
                console.log(`[SmartBazaar Perf] Preloaded ${barcodeCatalogCache.size} barcoded products for instant scan display.`);
            }
        })
        .catch(() => {});
    return preloadCatalogPromise;
}

// ---------------------------
// Page Load
// ---------------------------

window.addEventListener("load", () => {
    refreshCart();
    prefetchBarcodedCatalog();
    // Pre-check voice service status so local Whisper server wakes up before user clicks Voice
    fetch("/api/voice/status", { credentials: "same-origin" }).catch(() => {});

    const barcodeInput = document.getElementById("barcodeInput");

    if (barcodeInput) {
        barcodeInput.focus();

        barcodeInput.addEventListener("keypress", function (event) {
            if (event.key === "Enter") {
                scanBarcode();
            }
        });
    }
});

// ---------------------------
// Sound
// ---------------------------

function playBeep() {
    const beep = document.getElementById("beepSound");

    if (beep) {
        beep.currentTime = 0;
        beep.play().catch(() => {});
    }
}

function playSuccessSound() {
    const successSound = document.getElementById("successSound");

    if (successSound) {
        successSound.currentTime = 0;

        successSound.play().catch(error => {
            console.log("Unable to play success sound.", error);
        });
    }
}

function updateSuccessPopup() {
    const amount = document.getElementById("total").innerText;
    const paymentMethod = document.getElementById("paymentMethod").value;

    document.getElementById("popupAmount").innerText = "₹" + amount;
    document.getElementById("popupMethod").innerText = paymentMethod;
}

// ---------------------------
// Loading Spinner
// ---------------------------

function showSpinner() {
    document.getElementById("loadingSpinner").classList.add("show");
}

function hideSpinner() {
    document.getElementById("loadingSpinner").classList.remove("show");
}

// ---------------------------
// Success Popup
// ---------------------------

function showSuccessPopup() {
    document.getElementById("successPopup").classList.add("show");
}

function hideSuccessPopup() {
    document.getElementById("successPopup").classList.remove("show");
}

// ---------------------------
// Barcode Validation & Display
// ---------------------------

function validateBarcodeString(raw) {
    const barcode = String(raw || "").trim();

    if (barcode === "") {
        return { valid: false, message: "Please enter a barcode." };
    }

    if (!/^\d+$/.test(barcode)) {
        return { valid: false, message: "Barcode must contain digits only." };
    }

    const len = barcode.length;
    const isStoreCode = len >= 1 && len <= 3;
    const isRetailBarcode = len === 8 || len === 12 || len === 13;

    if (!isStoreCode && !isRetailBarcode) {
        return {
            valid: false,
            message: "Enter a valid 13-digit EAN-13 (or 8/12-digit retail / 1–3 digit store) barcode."
        };
    }

    return { valid: true, barcode };
}

const DEFAULT_PRODUCT_IMAGE_URL = "/images/products/default_product.jpg";

function isProductPricePending(product) {
    return !product || product.price === null || product.price === undefined || Number.isNaN(Number(product.price));
}

function isProductStockPending(product) {
    return !product || product.stockQty === null || product.stockQty === undefined || Number.isNaN(Number(product.stockQty));
}

function isProductUnavailableForCart(product) {
    return isProductPricePending(product) || isProductStockPending(product) || product.stockQty <= 0;
}

function formatProductPrice(product) {
    if (isProductPricePending(product)) {
        return "Price Pending";
    }
    return `₹${Number(product.price).toFixed(2)}`;
}

async function extractApiErrorMessage(response, fallbackMessage) {
    const raw = await response.text();
    if (!raw || !raw.trim()) {
        return fallbackMessage;
    }
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && typeof parsed.message === "string" && parsed.message.trim() && parsed.message !== "No message available") {
                return parsed.message.trim();
            }
            if (parsed && typeof parsed.error === "string" && parsed.error.trim()) {
                return parsed.error.trim();
            }
        } catch (_) {
            // Fall through to plain-text fallback
        }
        return fallbackMessage;
    }
    return trimmed.length > 220 ? trimmed.slice(0, 220) : trimmed;
}

function getProductImageUrl(product) {
    if (product && product.imagePath && product.imagePath.trim() !== "") {
        return `/images/products/${encodeURIComponent(product.imagePath.trim())}`;
    }
    return DEFAULT_PRODUCT_IMAGE_URL;
}

function displayScannedProduct(product) {
    currentScannedProduct = product;

    const card = document.getElementById("scannedProductCard");
    if (!card) return;

    const imgEl = document.getElementById("scannedProductImg");
    imgEl.onerror = () => {
        imgEl.onerror = null;
        imgEl.src = DEFAULT_PRODUCT_IMAGE_URL;
    };
    imgEl.src = getProductImageUrl(product);
    imgEl.style.display = "inline-block";

    document.getElementById("scannedProductCategory").innerText = product.category || "Grocery";
    document.getElementById("scannedProductName").innerText = product.name || "-";
    document.getElementById("scannedProductBarcode").innerText = product.barcode || "-";

    const itemNoRow = document.getElementById("scannedProductItemNoRow");
    const itemNoEl = document.getElementById("scannedProductItemNo");
    if (itemNoRow && itemNoEl) {
        if (product.itemNumber && product.itemNumber.trim() !== "") {
            itemNoEl.innerText = product.itemNumber.trim();
            itemNoRow.style.display = "block";
        } else {
            itemNoEl.innerText = "-";
            itemNoRow.style.display = "none";
        }
    }

    const resolvedPack = (product.packSize && product.packSize.trim() !== "")
        ? product.packSize.trim()
        : (product.unit && product.unit.trim() !== "" ? product.unit.trim() : "Standard pack");
    document.getElementById("scannedProductUnit").innerText = resolvedPack;

    const priceEl = document.getElementById("scannedProductPrice");
    const stockEl = document.getElementById("scannedProductStock");
    const addBtn = document.getElementById("scannedAddToCartBtn");
    const pendingPrice = isProductPricePending(product);
    const pendingStock = isProductStockPending(product);

    if (pendingPrice) {
        priceEl.innerText = "Price Pending (Verify MRP)";
        priceEl.className = "text-warning fw-bold fs-5 mb-2";
    } else {
        priceEl.innerText = `₹${Number(product.price).toFixed(2)}`;
        priceEl.className = "text-success fw-bold fs-3 mb-2";
    }

    if (pendingPrice || pendingStock) {
        if (!pendingStock && product.stockQty > 0) {
            stockEl.innerText = `In Stock (${product.stockQty} available) • MRP pending verification`;
        } else if (pendingStock && !pendingPrice) {
            stockEl.innerText = "Stock verification pending";
        } else {
            stockEl.innerText = "Price & stock verification pending";
        }
        stockEl.className = "text-warning";
        addBtn.disabled = true;
        addBtn.innerText = pendingPrice ? "MRP Pending Verification" : "Stock Pending Verification";
    } else if (product.stockQty > 0) {
        stockEl.innerText = `In Stock (${product.stockQty} available)`;
        stockEl.className = "text-success";
        addBtn.disabled = false;
        addBtn.innerText = "🛒 Add to Cart";
    } else {
        stockEl.innerText = "Out of Stock";
        stockEl.className = "text-danger";
        addBtn.disabled = true;
        addBtn.innerText = "Out of Stock";
    }

    card.style.display = "block";
}

async function addScannedCardProductToCart() {
    if (!currentScannedProduct || addingScannedCardProduct) return;

    if (isProductUnavailableForCart(currentScannedProduct)) {
        showToast("Price or stock verification is still pending for this product.", "warning");
        return;
    }

    addingScannedCardProduct = true;
    const addBtn = document.getElementById("scannedAddToCartBtn");
    if (addBtn) addBtn.disabled = true;

    try {
        const addResponse = await fetch(`/api/cart/add/${currentScannedProduct.id}`, {
            method: "POST",
            credentials: "same-origin"
        });

        if (!addResponse.ok) {
            const msg = await extractApiErrorMessage(addResponse, "Unable to add product to cart.");
            showToast(msg, "error");
            return;
        }

        playBeep();
        showToast(`${currentScannedProduct.name} added to cart.`, "success");
        await refreshCart(currentScannedProduct.id);

        if (currentScannedProduct.barcode) {
            lastScannedBarcode = currentScannedProduct.barcode;
            await showRecommendations(currentScannedProduct.barcode);
        }
    } catch (error) {
        console.error(error);
        showToast("Unable to add product to cart.", "error");
    } finally {
        addingScannedCardProduct = false;
        if (addBtn && currentScannedProduct && !isProductUnavailableForCart(currentScannedProduct)) {
            addBtn.disabled = false;
        }
    }
}

// ---------------------------
// Barcode Scan (Manual Entry)
// ---------------------------

async function scanBarcode() {
    const barcodeInput = document.getElementById("barcodeInput");
    const check = validateBarcodeString(barcodeInput.value);

    if (!check.valid) {
        showToast(check.message, "warning");
        barcodeInput.focus();
        return;
    }

    const barcode = check.barcode;
    const tScanStart = performance.now();

    try {
        const cached = barcodeCatalogCache.get(barcode);
        if (cached) {
            playBeep();
            displayScannedProduct(cached);
        }

        const tApiStart = performance.now();
        const response = await fetch(`/api/scan/${encodeURIComponent(barcode)}`);
        const apiMs = performance.now() - tApiStart;

        if (!response.ok) {
            const msg = await response.text();
            document.getElementById("scannedProductCard").style.display = "none";
            currentScannedProduct = null;
            showToast(msg || `Barcode ${barcode} is not registered.`, "error");
            barcodeInput.focus();
            return;
        }

        const product = await response.json();
        if (product && product.barcode) {
            barcodeCatalogCache.set(String(product.barcode).trim(), product);
        }
        lastScannedBarcode = product.barcode;

        if (!cached) {
            playBeep();
        }
        displayScannedProduct(product);
        const totalMs = performance.now() - tScanStart;
        scanPerfMetrics.apiLookupSamplesMs.push(apiMs);
        scanPerfMetrics.totalScanSamplesMs.push(totalMs);
        scanPerfMetrics.lastMeasurement = {
            source: cached ? "manual+preload-cache" : "manual",
            barcode: product.barcode,
            apiMs: Number(apiMs.toFixed(2)),
            totalMs: Number(totalMs.toFixed(2))
        };

        showToast(`Found: ${product.name} (${formatProductPrice(product)})`, "success");

        barcodeInput.value = "";
        barcodeInput.focus();

        // Non-blocking recommendations fetch so scanned product display returns immediately
        void showRecommendations(product.barcode);

    } catch (error) {
        console.error(error);
        showToast("Unable to look up barcode.", "error");
    }
}

// ---------------------------
// Refresh Cart
// ---------------------------

async function refreshCart(highlightProductId = null) {
    try {
        const response = await fetch("/api/cart", {
            credentials: "same-origin",
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Unable to load cart.");
        }

        const cart = await response.json();
        currentCartItems = Array.isArray(cart.items) ? cart.items : [];
        const cartBody = document.getElementById("cartBody");

        cartBody.innerHTML = "";

        currentCartItems.forEach(item => {
            const rowClass =
                highlightProductId === item.product.id
                    ? "scan-glow quantity-updated"
                    : "";

            const thumbUrl = getProductImageUrl(item.product);
            cartBody.innerHTML += `
                <tr class="${rowClass}">
                    <td class="text-start">
                        <div class="d-flex align-items-center gap-2">
                            <img src="${thumbUrl}"
                                 alt="${item.product.name}"
                                 style="width:44px; height:44px; object-fit:contain; border-radius:8px; background:#fff; border:1px solid #C5D8CC; padding:3px; flex-shrink:0;"
                                 onerror="this.onerror=null;this.src='${DEFAULT_PRODUCT_IMAGE_URL}';">
                            <span>${item.product.name}</span>
                        </div>
                    </td>
                    <td>
                        <button
                            class="btn btn-secondary btn-sm"
                            onclick="decreaseQuantity(${item.product.id})">
                            -
                        </button>

                        <span class="mx-2 fw-bold">
                            ${item.quantity}
                        </span>

                        <button
                            class="btn btn-success btn-sm"
                            onclick="increaseQuantity(${item.product.id})">
                            +
                        </button>
                    </td>
                    <td>₹${item.product.price}</td>
                    <td>₹${item.lineTotal}</td>
                    <td>
                        <button
                            class="btn btn-danger btn-sm"
                            onclick="removeItem(${item.product.id})">
                            Remove
                        </button>
                    </td>
                </tr>
            `;
        });

        document.getElementById("subtotal").innerText = cart.subtotal;
        document.getElementById("tax").innerText = cart.tax;
        document.getElementById("total").innerText = cart.total;

        await showRecommendedProducts();

    } catch (error) {
        console.error(error);
        showToast("Unable to refresh cart.", "error");
    }
}

// ---------------------------
// Open Camera
// ---------------------------

async function supportsNativeEan13Detector() {
    if (cachedNativeEan13Support !== null) {
        return cachedNativeEan13Support;
    }
    if (typeof window === "undefined" || typeof window.BarcodeDetector !== "function") {
        cachedNativeEan13Support = false;
        return false;
    }
    try {
        if (typeof window.BarcodeDetector.getSupportedFormats === "function") {
            const supported = await window.BarcodeDetector.getSupportedFormats();
            const hasEan13 = Array.isArray(supported) && supported.includes("ean_13");
            cachedNativeEan13Support = hasEan13;
            if (hasEan13 && !nativeBarcodeDetectorInstance) {
                const desired = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"]
                    .filter((f) => supported.includes(f));
                nativeBarcodeDetectorInstance = new window.BarcodeDetector({
                    formats: desired.length > 0 ? desired : ["ean_13"]
                });
            }
            return hasEan13;
        }
    } catch (err) {
        console.warn("[SmartBazaar Scanner] Native BarcodeDetector capability check failed:", err);
    }
    cachedNativeEan13Support = false;
    return false;
}

const REQUIRED_BARCODE_FORMATS = ["EAN_13", "EAN_8", "UPC_A", "UPC_E", "CODE_128"];
let activeScannerFormatSummary = REQUIRED_BARCODE_FORMATS.join(",");

function enableZxingTryHarder(scannerInstance) {
    try {
        const core = scannerInstance && scannerInstance.qrcode;
        if (!core) return;
        const decoders = [core.primaryDecoder, core.secondaryDecoder].filter(Boolean);
        decoders.forEach((decoder) => {
            if (!decoder.hints || typeof decoder.hints.set !== "function") {
                return;
            }
            // ZXing DecodeHintType.TRY_HARDER = 3 (disabled by default in html5-qrcode)
            decoder.hints.set(3, true);

            // Ensure ZXing DecodeHintType.POSSIBLE_FORMATS = 2 explicitly includes all 1D formats
            if (decoder.formatMap && typeof Html5QrcodeSupportedFormats !== "undefined") {
                const mappedFormats = REQUIRED_BARCODE_FORMATS
                    .map((name) => Html5QrcodeSupportedFormats[name])
                    .map((libFmt) => (libFmt !== undefined ? decoder.formatMap.get(libFmt) : undefined))
                    .filter((v) => v !== undefined);
                if (mappedFormats.length > 0) {
                    const existing = Array.isArray(decoder.hints.get(2)) ? decoder.hints.get(2) : [];
                    const merged = Array.from(new Set([...existing, ...mappedFormats]));
                    decoder.hints.set(2, merged);
                }
            }
        });
    } catch (err) {
        console.warn("[SmartBazaar Scanner] Could not apply ZXing TRY_HARDER / format hints:", err);
    }
}

function logConfiguredDecoderInfo(scannerInstance, configuredFormats) {
    try {
        const formatNames = Array.isArray(configuredFormats)
            ? configuredFormats.map((f) => {
                if (typeof Html5QrcodeSupportedFormats !== "undefined") {
                    const entry = Object.entries(Html5QrcodeSupportedFormats).find(([, val]) => val === f);
                    if (entry) return entry[0];
                }
                return String(f);
            })
            : ["DEFAULT_ALL"];

        activeScannerFormatSummary = formatNames.join(",");

        const core = scannerInstance && scannerInstance.qrcode;
        const decoders = core ? [core.primaryDecoder, core.secondaryDecoder].filter(Boolean) : [];
        const hintDetails = decoders.map((dec, idx) => {
            if (dec.hints && typeof dec.hints.get === "function") {
                const tryHarder = dec.hints.get(3);
                const zxingFormats = dec.hints.get(2);
                return `decoder#${idx}(TRY_HARDER=${Boolean(tryHarder)}, POSSIBLE_FORMATS=${Array.isArray(zxingFormats) ? JSON.stringify(zxingFormats) : "all"})`;
            }
            return `decoder#${idx}(nativeBarcodeDetector)`;
        });

        console.log(
            `[SmartBazaar Scanner] Decoder formats enabled: [${formatNames.join(", ")}] | ${hintDetails.join(" | ") || "unknown"}`
        );
    } catch (err) {
        console.warn("[SmartBazaar Scanner] Unable to inspect decoder hints:", err);
    }
}

function getReadableScannerState(scannerInstance) {
    if (!scannerInstance || typeof scannerInstance.getState !== "function") {
        return "UNKNOWN";
    }
    const state = scannerInstance.getState();
    const stateMap = { 0: "UNKNOWN", 1: "NOT_STARTED", 2: "SCANNING", 3: "PAUSED" };
    return `${state} (${stateMap[state] || "OTHER"})`;
}

const EAN13_L_CODES = [
    [3, 2, 1, 1], [2, 2, 2, 1], [2, 1, 2, 2], [1, 4, 1, 1], [1, 1, 3, 2],
    [1, 2, 3, 1], [1, 1, 1, 4], [1, 3, 1, 2], [1, 2, 1, 3], [3, 1, 1, 2]
];
const EAN13_G_CODES = [
    [1, 1, 2, 3], [1, 2, 2, 2], [2, 2, 1, 2], [1, 1, 4, 1], [2, 3, 1, 1],
    [1, 3, 2, 1], [4, 1, 1, 1], [2, 1, 3, 1], [3, 1, 2, 1], [2, 1, 1, 3]
];
const EAN13_FIRST_PARITIES = {
    LLLLLL: 0, LLGLGG: 1, LLGGLG: 2, LLGGGL: 3, LGLLGG: 4,
    LGGLLG: 5, LGGGLL: 6, LGLGLG: 7, LGLGGL: 8, LGGLGL: 9
};

function decodeEan13DigitRuns(r0, r1, r2, r3, allowG) {
    const total = r0 + r1 + r2 + r3;
    if (total <= 0) return null;
    const scale = 7 / total;
    const w0 = r0 * scale;
    const w1 = r1 * scale;
    const w2 = r2 * scale;
    const w3 = r3 * scale;
    // Edge-to-edge distances cancel uniform webcam focus blur / ink spread
    const e01 = w0 + w1;
    const e12 = w1 + w2;

    let best = null;
    const tryTable = (table, parity) => {
        for (let d = 0; d < 10; d++) {
            const p = table[d];
            const err =
                Math.abs(w0 - p[0]) +
                Math.abs(w1 - p[1]) +
                Math.abs(w2 - p[2]) +
                Math.abs(w3 - p[3]) +
                Math.abs(e01 - (p[0] + p[1])) * 1.4 +
                Math.abs(e12 - (p[1] + p[2])) * 1.4;
            if (!best || err < best.err) {
                best = { digit: d, parity, err };
            }
        }
    };

    tryTable(EAN13_L_CODES, "L");
    if (allowG) {
        tryTable(EAN13_G_CODES, "G");
    }
    return best && best.err < 2.55 ? best : null;
}

function isValidEan13CheckDigit(digits) {
    let sum = 0;
    for (let i = 0; i < 12; i++) {
        sum += digits[i] * (i % 2 === 0 ? 1 : 3);
    }
    return (10 - (sum % 10)) % 10 === digits[12];
}

function sharpenBarcodeScanline(line, amount = 1.15) {
    const n = line.length;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const l2 = line[i >= 2 ? i - 2 : 0];
        const l1 = line[i >= 1 ? i - 1 : 0];
        const r1 = line[i + 1 < n ? i + 1 : n - 1];
        const r2 = line[i + 2 < n ? i + 2 : n - 1];
        const blur = (l2 + l1 + line[i] + r1 + r2) * 0.2;
        out[i] = line[i] + amount * (line[i] - blur);
    }
    return out;
}

function slidingMinMaxMid(line, radius) {
    const n = line.length;
    const mid = new Float64Array(n);
    const minQ = new Int32Array(n);
    const maxQ = new Int32Array(n);
    let minH = 0;
    let minT = 0;
    let maxH = 0;
    let maxT = 0;

    for (let i = 0; i < n + radius; i++) {
        if (i < n) {
            const v = line[i];
            while (minT > minH && line[minQ[minT - 1]] >= v) minT--;
            minQ[minT++] = i;
            while (maxT > maxH && line[maxQ[maxT - 1]] <= v) maxT--;
            maxQ[maxT++] = i;
        }
        const outIdx = i - radius;
        if (outIdx >= 0) {
            const lo = outIdx - radius;
            while (minQ[minH] < lo) minH++;
            while (maxQ[maxH] < lo) maxH++;
            mid[outIdx] = (line[minQ[minH]] + line[maxQ[maxH]]) * 0.5;
        }
    }
    return mid;
}

function extractBarcodeSubpixelRuns(line, windowRadius, bias) {
    const n = line.length;
    if (n < 110) return [];
    const mid = slidingMinMaxMid(line, windowRadius);

    const rawRuns = [];
    let curBar = null;
    let startPos = 0;
    let prevDiff = 0;

    for (let i = 0; i < n; i++) {
        const diff = line[i] - (mid[i] - bias);
        const isBar = diff < 0;

        if (curBar === null) {
            curBar = isBar;
            startPos = i;
        } else if (isBar !== curBar) {
            const denom = prevDiff - diff;
            const edge = Math.abs(denom) > 1e-3 ? (i - 1) + prevDiff / denom : i;
            const len = edge - startPos;
            rawRuns.push({ isBar: curBar, len });
            curBar = isBar;
            startPos = edge;
        }
        prevDiff = diff;
    }

    if (curBar !== null) {
        rawRuns.push({ isBar: curBar, len: n - startPos });
    }

    // Merge micro noise glitches (< 0.65px) while preserving strict alternating Bar/Space runs
    const runs = [];
    for (let i = 0; i < rawRuns.length; i++) {
        const r = rawRuns[i];
        if (r.len < 0.65 && runs.length > 0 && i + 1 < rawRuns.length) {
            runs[runs.length - 1].len += r.len + rawRuns[i + 1].len;
            i += 1;
        } else if (runs.length > 0 && runs[runs.length - 1].isBar === r.isBar) {
            runs[runs.length - 1].len += r.len;
        } else {
            runs.push({ isBar: r.isBar, len: r.len });
        }
    }
    return runs;
}

function tryDecodeEan13Runs(runs) {
    if (runs.length < 59) return null;
    for (let i = 0; i <= runs.length - 59; i++) {
        if (!runs[i].isBar) continue;
        const lg0 = runs[i].len;
        const lg1 = runs[i + 1].len;
        const lg2 = runs[i + 2].len;
        const lgMax = Math.max(lg0, lg1, lg2);
        const lgMin = Math.min(lg0, lg1, lg2);
        if (lgMin < 0.40 || lgMax > lgMin * 3.8) continue;

        let totalW = 0;
        for (let k = 0; k < 59; k++) totalW += runs[i + k].len;
        const mod = totalW / 95;
        if (mod < 0.62) continue;

        const leftGuardW = lg0 + lg1 + lg2;
        if (leftGuardW < 1.3 * mod || leftGuardW > 5.0 * mod) continue;

        const cgStart = i + 27;
        const cgW =
            runs[cgStart].len +
            runs[cgStart + 1].len +
            runs[cgStart + 2].len +
            runs[cgStart + 3].len +
            runs[cgStart + 4].len;
        if (cgW < 3.0 * mod || cgW > 7.2 * mod) continue;

        const rgStart = i + 56;
        const rgW = runs[rgStart].len + runs[rgStart + 1].len + runs[rgStart + 2].len;
        if (rgW < 1.3 * mod || rgW > 5.0 * mod) continue;

        let parityStr = "";
        const leftDigits = [];
        let bad = false;
        let errSum = 0;

        for (let d = 0; d < 6; d++) {
            const base = i + 3 + d * 4;
            const res = decodeEan13DigitRuns(
                runs[base].len,
                runs[base + 1].len,
                runs[base + 2].len,
                runs[base + 3].len,
                true
            );
            if (!res) {
                bad = true;
                break;
            }
            leftDigits.push(res.digit);
            parityStr += res.parity;
            errSum += res.err;
        }
        if (bad) continue;

        const firstDigit = EAN13_FIRST_PARITIES[parityStr];
        if (firstDigit === undefined) continue;

        const rightDigits = [];
        for (let d = 0; d < 6; d++) {
            const base = i + 32 + d * 4;
            const res = decodeEan13DigitRuns(
                runs[base].len,
                runs[base + 1].len,
                runs[base + 2].len,
                runs[base + 3].len,
                false
            );
            if (!res) {
                bad = true;
                break;
            }
            rightDigits.push(res.digit);
            errSum += res.err;
        }
        if (bad) continue;

        const allDigits = [firstDigit, ...leftDigits, ...rightDigits];
        if (!isValidEan13CheckDigit(allDigits)) continue;

        return { code: allDigits.join(""), err: errSum };
    }
    return null;
}

function decodeEan13ScanlineVariants(line) {
    const sharp = sharpenBarcodeScanline(line, 1.15);
    const revLine = new Float64Array(line.length);
    const revSharp = new Float64Array(line.length);
    for (let k = 0; k < line.length; k++) {
        revLine[k] = line[line.length - 1 - k];
        revSharp[k] = sharp[line.length - 1 - k];
    }

    const radii = line.length > 700 ? [28, 52] : [20, 40];
    for (const src of [
        [sharp, revSharp],
        [line, revLine]
    ]) {
        for (const r of radii) {
            for (const bias of [0, 6, -6]) {
                const fwd = tryDecodeEan13Runs(extractBarcodeSubpixelRuns(src[0], r, bias));
                if (fwd) return fwd;
                const rev = tryDecodeEan13Runs(extractBarcodeSubpixelRuns(src[1], r, bias));
                if (rev) return rev;
            }
        }
    }
    return null;
}

function decodeEan13FromCanvas(ctx, width, height, options = {}) {
    if (!ctx || width < 120 || height < 40) return null;
    const fastMode = Boolean(options.fastMode);
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const gray = new Uint8Array(width * height);
    for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
        gray[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    }

    const votes = new Map();
    const recordHit = (hit) => {
        if (!hit) return null;
        const count = (votes.get(hit.code) || 0) + 1;
        votes.set(hit.code, count);
        if (count >= 2 || hit.err < 6.5) return hit.code;
        return null;
    };

    const hSteps = fastMode
        ? [0.50, 0.42, 0.58, 0.34, 0.66]
        : [0.50, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.25, 0.75, 0.18, 0.82, 0.12, 0.88];
    const tilts = fastMode
        ? [0, -0.08, 0.08]
        : [0, -0.07, 0.07, -0.16, 0.16, -0.28, 0.28];
    const hLine = new Float64Array(width);
    for (const frac of hSteps) {
        const y0 = Math.floor(height * frac);
        for (const dy of tilts) {
            for (let x = 0; x < width; x++) {
                const yc = Math.max(1, Math.min(height - 2, Math.round(y0 + (x - width / 2) * dy)));
                // Average 3 adjacent rows along the bar height to reduce sensor grain/glare
                hLine[x] = (gray[(yc - 1) * width + x] + gray[yc * width + x] + gray[(yc + 1) * width + x]) / 3;
            }
            const winner = recordHit(decodeEan13ScanlineVariants(hLine));
            if (winner) return winner;
        }
    }

    if (!fastMode) {
        const vSteps = [0.50, 0.42, 0.58, 0.34, 0.66, 0.25, 0.75, 0.17, 0.83];
        const vLine = new Float64Array(height);
        for (const frac of vSteps) {
            const x0 = Math.floor(width * frac);
            for (const dx of tilts) {
                for (let y = 0; y < height; y++) {
                    const xc = Math.max(1, Math.min(width - 2, Math.round(x0 + (y - height / 2) * dx)));
                    vLine[y] = (gray[y * width + (xc - 1)] + gray[y * width + xc] + gray[y * width + (xc + 1)]) / 3;
                }
                const winner = recordHit(decodeEan13ScanlineVariants(vLine));
                if (winner) return winner;
            }
        }
    }

    let bestCode = null;
    let bestVotes = 0;
    for (const [code, cnt] of votes.entries()) {
        if (cnt > bestVotes) {
            bestVotes = cnt;
            bestCode = code;
        }
    }
    return bestVotes >= 2 ? bestCode : null;
}

function enhanceContrastForBarcode(ctx, width, height) {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    let minLum = 255;
    let maxLum = 0;

    // Sample pixel luminance to find dynamic range
    for (let i = 0; i < data.length; i += 16) {
        const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
    }

    const span = Math.max(24, maxLum - minLum);
    // Stretch dark bars toward 0 and light spaces toward 255 for 1D bar clarity
    for (let i = 0; i < data.length; i += 4) {
        const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
        let stretched = ((lum - minLum) * 255) / span;
        if (stretched < 75) stretched *= 0.45;
        else if (stretched > 175) stretched = 255;
        const v = Math.max(0, Math.min(255, Math.round(stretched)));
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
}

function binarizeLocallyForBarcode(ctx, width, height, radius = 12) {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const total = width * height;
    const gray = new Uint8Array(total);
    const integral = new Int32Array((width + 1) * (height + 1));
    const stride = width + 1;

    for (let y = 0; y < height; y++) {
        let rowSum = 0;
        const yOff = y * width;
        const intRow = (y + 1) * stride;
        const prevIntRow = y * stride;
        for (let x = 0; x < width; x++) {
            const p = yOff + x;
            const i = p * 4;
            const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
            gray[p] = lum;
            rowSum += lum;
            integral[intRow + x + 1] = integral[prevIntRow + x + 1] + rowSum;
        }
    }

    for (let y = 0; y < height; y++) {
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(height - 1, y + radius);
        const r0 = y0 * stride;
        const r1 = (y1 + 1) * stride;
        const yOff = y * width;
        for (let x = 0; x < width; x++) {
            const x0 = Math.max(0, x - radius);
            const x1 = Math.min(width - 1, x + radius);
            const count = (x1 - x0 + 1) * (y1 - y0 + 1);
            const sum = integral[r1 + x1 + 1] - integral[r0 + x1 + 1] - integral[r1 + x0] + integral[r0 + x0];
            const mean = sum / count;
            const p = yOff + x;
            const v = gray[p] < mean - 6 ? 0 : 255;
            const i = p * 4;
            data[i] = v;
            data[i + 1] = v;
            data[i + 2] = v;
            data[i + 3] = 255;
        }
    }

    ctx.putImageData(imgData, 0, 0);
}

function drawRotatedVideoRegion(ctx, canvas, video, sx, sy, sw, sh, angleDeg, uniformScale, pad) {
    const drawW = Math.max(120, Math.round(sw * uniformScale));
    const drawH = Math.max(80, Math.round(sh * uniformScale));
    const swapAxes = angleDeg === 90 || angleDeg === 270;
    const targetW = (swapAxes ? drawH : drawW) + pad * 2;
    const targetH = (swapAxes ? drawW : drawH) + pad * 2;

    if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
    }

    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = uniformScale > 1.01;
    if (ctx.imageSmoothingEnabled && "imageSmoothingQuality" in ctx) {
        ctx.imageSmoothingQuality = "high";
    }
    ctx.translate(targetW / 2, targetH / 2);
    if (angleDeg !== 0) {
        ctx.rotate((angleDeg * Math.PI) / 180);
    }
    ctx.drawImage(video, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    return { targetW, targetH, drawW, drawH };
}

function startHiResVideoDecodePass(onScanSuccess) {
    stopHiResVideoDecodePass();

    const hiResCanvas = document.createElement("canvas");
    const hiResCtx = hiResCanvas.getContext("2d", { willReadFrequently: true });
    if (!hiResCtx) return;

    // Tiny 16x16 luma canvas used to skip identical/stationary webcam frames cleanly
    const sigCanvas = document.createElement("canvas");
    sigCanvas.width = 16;
    sigCanvas.height = 16;
    const sigCtx = sigCanvas.getContext("2d", { willReadFrequently: true });
    let prevSig = null;
    let lastProcessedVideoTime = -1;
    let unchangedFrameStreak = 0;
    let lastStaticProbeAt = 0;
    let lastTickAt = 0;
    let decodingFrame = false;

    const passConfigs = [
        { name: "center-roi-0deg", cropWFrac: 0.86, cropHFrac: 0.68, angle: 0, maxDrawW: 780, filter: "raw", fast: true },
        { name: "center-zoom-0deg", cropWFrac: 0.68, cropHFrac: 0.56, angle: 0, maxDrawW: 780, filter: "raw", fast: true },
        { name: "center-contrast-0deg", cropWFrac: 0.84, cropHFrac: 0.68, angle: 0, maxDrawW: 780, filter: "contrast", fast: true },
        { name: "center-90deg-deep", cropWFrac: 0.88, cropHFrac: 0.88, angle: 90, maxDrawW: 760, filter: "raw", fast: false },
        { name: "full-frame-0deg", cropWFrac: 1.0, cropHFrac: 1.0, angle: 0, maxDrawW: 900, filter: "raw", fast: true },
        { name: "center-270deg-deep", cropWFrac: 0.88, cropHFrac: 0.88, angle: 270, maxDrawW: 760, filter: "raw", fast: false },
        { name: "center-binarize-0deg", cropWFrac: 0.86, cropHFrac: 0.68, angle: 0, maxDrawW: 760, filter: "binarize", fast: false },
        { name: "full-frame-180deg", cropWFrac: 1.0, cropHFrac: 1.0, angle: 180, maxDrawW: 760, filter: "raw", fast: true }
    ];

    const stepLoop = async () => {
        if (!cameraRunning || cameraPaused) {
            hiResDecodeRaf = null;
            return;
        }
        hiResDecodeRaf = requestAnimationFrame(stepLoop);

        const nowPerf = performance.now();
        if (nowPerf - lastTickAt < FAST_DECODE_INTERVAL_MS) {
            return;
        }
        if (!html5QrCode || scanInProgress || decodingFrame) {
            return;
        }
        if (typeof html5QrCode.getState === "function" && html5QrCode.getState() !== 2) {
            return;
        }

        const video = document.querySelector("#reader video");
        if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
            return;
        }

        // 1) Avoid re-processing exact same media timestamp frame
        if (video.currentTime > 0 && video.currentTime === lastProcessedVideoTime) {
            scanPerfMetrics.skippedIdenticalFrames += 1;
            return;
        }

        lastTickAt = nowPerf;

        // 2) Tiny 16x16 luma diff skips heavy decoding when camera points at stationary empty scene
        if (sigCtx) {
            sigCtx.drawImage(video, 0, 0, 16, 16);
            const sigData = sigCtx.getImageData(0, 0, 16, 16).data;
            const curSig = new Uint8Array(256);
            let diffSum = 0;
            for (let p = 0, i = 0; p < 256; p++, i += 4) {
                const lum = (sigData[i] * 77 + sigData[i + 1] * 150 + sigData[i + 2] * 29) >> 8;
                curSig[p] = lum;
                if (prevSig) diffSum += Math.abs(lum - prevSig[p]);
            }
            const meanDiff = prevSig ? diffSum / 256 : 99;
            prevSig = curSig;
            if (meanDiff < 1.4) {
                unchangedFrameStreak += 1;
                if (unchangedFrameStreak >= 4 && (nowPerf - lastStaticProbeAt) < 420) {
                    lastProcessedVideoTime = video.currentTime;
                    scanPerfMetrics.skippedStaticFrames += 1;
                    return;
                }
                lastStaticProbeAt = nowPerf;
            } else {
                unchangedFrameStreak = 0;
            }
        }

        lastProcessedVideoTime = video.currentTime;

        const decoder = html5QrCode.qrcode;
        if (!decoder || typeof decoder.decodeRobustlyAsync !== "function") {
            return;
        }

        decodingFrame = true;
        const attemptStart = performance.now();
        try {
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            const pad = 24;
            const pass = passConfigs[decodeAttemptCount % passConfigs.length];

            const sw = pass.cropWFrac >= 0.999 ? vw : Math.max(280, Math.floor(vw * pass.cropWFrac));
            const sh = pass.cropHFrac >= 0.999 ? vh : Math.max(180, Math.floor(vh * pass.cropHFrac));
            const sx = Math.floor((vw - sw) / 2);
            const sy = Math.floor((vh - sh) / 2);
            // Cap canvas width so 720p/1080p frames stay lightweight while preserving crisp bar edges
            const uniformScale = Math.min(1.0, (pass.maxDrawW || 780) / sw);

            const { targetW, targetH, drawW, drawH } = drawRotatedVideoRegion(
                hiResCtx, hiResCanvas, video,
                sx, sy, sw, sh,
                pass.angle, uniformScale, pad
            );

            decodeAttemptCount += 1;
            const now = Date.now();
            if (now - lastDecodeErrorLogAt >= 2500) {
                lastDecodeErrorLogAt = now;
                console.log(
                    `[SmartBazaar Scanner] Attempt #${decodeAttemptCount} | pass=${pass.name} | src=${vw}x${vh} | draw=${drawW}x${drawH} | skippedIdent=${scanPerfMetrics.skippedIdenticalFrames} | skippedStatic=${scanPerfMetrics.skippedStaticFrames}`
                );
                if (decodeAttemptCount === 40 && !scanInProgress) {
                    const statusEl = document.getElementById("cameraStatusText");
                    if (statusEl && cameraRunning) {
                        statusEl.textContent = "Still scanning — hold barcode 15–25 cm away in good light, avoid glare, or upload a photo below.";
                    }
                }
            }

            // A) Hardware-accelerated native BarcodeDetector first when supported
            if (nativeBarcodeDetectorInstance) {
                try {
                    const nativeHits = await nativeBarcodeDetectorInstance.detect(hiResCanvas);
                    if (Array.isArray(nativeHits) && nativeHits.length > 0 && nativeHits[0].rawValue) {
                        lastDecodeSuccessAtPerf = performance.now() - attemptStart;
                        await onScanSuccess(nativeHits[0].rawValue, {
                            format: { formatName: String(nativeHits[0].format || "EAN_13").toUpperCase() },
                            source: `native-detector:${pass.name}`,
                            angle: pass.angle,
                            canvasSize: `${targetW}x${targetH}`
                        });
                        return;
                    }
                } catch (_) {
                    // Fall through to fast subpixel ROI + ZXing
                }
            }

            // B) Optional enhancement filter for contrast/binarize passes
            if (pass.filter === "contrast") {
                enhanceContrastForBarcode(hiResCtx, targetW, targetH);
            } else if (pass.filter === "binarize") {
                binarizeLocallyForBarcode(hiResCtx, targetW, targetH);
            }

            // C) Fast sub-pixel EAN-13 ROI scanline pass
            const adaptiveEan13 = decodeEan13FromCanvas(hiResCtx, targetW, targetH, { fastMode: pass.fast });
            if (adaptiveEan13) {
                lastDecodeSuccessAtPerf = performance.now() - attemptStart;
                await onScanSuccess(adaptiveEan13, {
                    format: { formatName: "EAN_13" },
                    source: `adaptive-scanline:${pass.name}`,
                    angle: pass.angle,
                    canvasSize: `${targetW}x${targetH}`
                });
                return;
            }

            // D) Multi-format ZXing pass on compact canvas
            const result = await decoder.decodeRobustlyAsync(hiResCanvas);
            if (result && result.text) {
                lastDecodeSuccessAtPerf = performance.now() - attemptStart;
                result.source = `zxing-fast:${pass.name}`;
                result.angle = pass.angle;
                result.canvasSize = `${targetW}x${targetH}`;
                await onScanSuccess(result.text, result);
            }
        } catch (err) {
            // Expected NotFoundException when no barcode is readable in the frame
        } finally {
            decodingFrame = false;
        }
    };

    hiResDecodeRaf = requestAnimationFrame(stepLoop);
}

function stopHiResVideoDecodePass() {
    if (hiResScanTimer) {
        clearInterval(hiResScanTimer);
        hiResScanTimer = null;
    }
    if (hiResDecodeRaf) {
        cancelAnimationFrame(hiResDecodeRaf);
        hiResDecodeRaf = null;
    }
}

function enqueueCameraOperation(task) {
    const run = cameraOperationQueue.then(task, task);
    cameraOperationQueue = run.catch(() => {});
    return run;
}

function setOpenCameraButtonBusy(isBusy) {
    const btn = document.querySelector('button[onclick="openCamera()"]');
    if (btn) {
        btn.disabled = Boolean(isBusy);
    }
}

function captureActiveReaderTracks() {
    const tracks = [];
    const videos = document.querySelectorAll("#reader video");
    videos.forEach((video) => {
        if (video.srcObject && typeof video.srcObject.getTracks === "function") {
            video.srcObject.getTracks().forEach((track) => {
                if (!tracks.includes(track)) {
                    tracks.push(track);
                }
                if (typeof track.applyConstraints === "function") {
                    track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
                }
            });
        }
    });
    activeMediaStreamTracks = tracks;
}

function releaseRemainingMediaTracks() {
    let stoppedCount = 0;
    const stopTrack = (track) => {
        if (!track) return;
        try {
            if (track.readyState !== "ended") {
                stoppedCount += 1;
            }
            track.enabled = false;
            track.stop();
        } catch (_) {
            // Ignore track already stopped
        }
    };

    activeMediaStreamTracks.forEach(stopTrack);
    activeMediaStreamTracks = [];

    const readerEl = document.getElementById("reader");
    if (readerEl) {
        readerEl.querySelectorAll("video").forEach((video) => {
            if (video.srcObject && typeof video.srcObject.getTracks === "function") {
                video.srcObject.getTracks().forEach(stopTrack);
            }
            try {
                video.pause();
            } catch (_) {}
            video.srcObject = null;
        });
    }
    return stoppedCount;
}

async function stopAndReleaseCamera(reason = "cleanup") {
    stopHiResVideoDecodePass();

    const instance = html5QrCode;
    let hadActiveSession = cameraRunning;

    if (instance) {
        try {
            const state = typeof instance.getState === "function" ? instance.getState() : 0;
            // 2 = SCANNING, 3 = PAUSED
            if (state === 2 || state === 3) {
                hadActiveSession = true;
                await instance.stop();
            }
        } catch (err) {
            console.warn(`[SmartBazaar Scanner] Stop error during ${reason}:`, err);
        }

        try {
            await instance.clear();
        } catch (err) {
            console.warn(`[SmartBazaar Scanner] Clear error during ${reason}:`, err);
        }
    }

    const stoppedTracks = releaseRemainingMediaTracks();
    const readerEl = document.getElementById("reader");
    if (readerEl) {
        readerEl.innerHTML = "";
    }

    html5QrCode = null;
    cameraRunning = false;
    cameraPaused = false;
    activeCameraOnScanSuccess = null;

    if (hadActiveSession || stoppedTracks > 0) {
        console.log(
            `[SmartBazaar Scanner] Camera resources released (${reason}, tracksStopped=${stoppedTracks}).`
        );
        // Allow OS/browser webcam driver a brief settle window before re-acquiring
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
}

let activeCameraOnScanSuccess = null;

function hasReusablePausedCamera() {
    if (!html5QrCode || !cameraPaused) {
        return false;
    }
    const video = document.querySelector("#reader video");
    const tracks = video && video.srcObject && typeof video.srcObject.getTracks === "function"
        ? video.srcObject.getTracks()
        : activeMediaStreamTracks;
    return Array.isArray(tracks) && tracks.some((t) => t && t.readyState === "live");
}

async function pauseCameraSession(reason = "modal-closed") {
    stopHiResVideoDecodePass();
    cameraRunning = false;

    if (!html5QrCode) {
        cameraPaused = false;
        return;
    }

    if (cameraPaused) {
        return;
    }

    try {
        const state = typeof html5QrCode.getState === "function" ? html5QrCode.getState() : 0;
        if (state === 2) {
            await html5QrCode.pause(true);
        }
        const readerEl = document.getElementById("reader");
        if (readerEl) {
            readerEl.querySelectorAll("video").forEach((video) => {
                try {
                    video.pause();
                } catch (_) {}
            });
        }
        cameraPaused = true;
        console.log(`[SmartBazaar Scanner] Camera paused cleanly (${reason}) — stream kept warm for instant reuse.`);
    } catch (err) {
        console.warn(`[SmartBazaar Scanner] Pause failed (${reason}), falling back to release:`, err);
        await stopAndReleaseCamera("pause-fallback");
    }
}

async function resumeCameraSession() {
    const tResumeStart = performance.now();
    const statusEl = document.getElementById("cameraStatusText");

    try {
        const readerEl = document.getElementById("reader");
        if (readerEl) {
            readerEl.querySelectorAll("video").forEach((video) => {
                video.play().catch(() => {});
            });
        }
        const state = typeof html5QrCode.getState === "function" ? html5QrCode.getState() : 0;
        if (state === 3) {
            await html5QrCode.resume();
        }
        cameraPaused = false;
        cameraRunning = true;
        scanInProgress = false;
        decodeAttemptCount = 0;

        if (activeCameraOnScanSuccess) {
            startHiResVideoDecodePass(activeCameraOnScanSuccess);
        }

        const resumeMs = performance.now() - tResumeStart;
        scanPerfMetrics.cameraInitSamplesMs.push(resumeMs);
        console.log(`[SmartBazaar Perf] Reused existing camera session in ${resumeMs.toFixed(1)} ms.`);

        if (statusEl) {
            statusEl.textContent = "Scanner ready — hold barcode steady inside frame (continuous scan active).";
        }
        return true;
    } catch (err) {
        console.warn("[SmartBazaar Scanner] Resume failed, restarting camera once:", err);
        cameraPaused = false;
        return false;
    }
}

function describeCameraError(error) {
    const raw = String((error && (error.message || error.name)) || error || "");
    const lower = raw.toLowerCase();

    if (
        lower.includes("notreadableerror") ||
        lower.includes("device in use") ||
        lower.includes("could not start video source") ||
        lower.includes("trackstarterror")
    ) {
        return {
            retryable: true,
            status: "Camera is already in use by another app or browser tab. Close other camera apps/tabs and try again, or upload a barcode photo below.",
            toast: "Camera is busy in another app or tab (Device in use). Close it or upload a barcode photo."
        };
    }

    if (lower.includes("notallowederror") || lower.includes("permission denied")) {
        return {
            retryable: false,
            status: "Camera permission was denied. Allow camera access in your browser address bar, or upload a barcode photo below.",
            toast: "Camera permission denied. Allow camera access in your browser settings."
        };
    }

    if (lower.includes("notfounderror") || lower.includes("requested device not found")) {
        return {
            retryable: false,
            status: "No camera device found — upload a barcode photo below or type the barcode manually.",
            toast: "No camera found. Upload a barcode photo or enter the barcode manually."
        };
    }

    return {
        retryable: true,
        status: "Camera unavailable — upload a barcode photo below or type the barcode manually.",
        toast: "Unable to access camera. Check browser permission or use Upload Barcode Photo."
    };
}

async function listAvailableVideoDevicesWithoutOpeningStream() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
        return [];
    }
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        return devices
            .filter((d) => d.kind === "videoinput" && d.deviceId)
            .map((d) => ({ id: d.deviceId, label: d.label || "" }));
    } catch (err) {
        console.warn("[SmartBazaar Scanner] enumerateDevices failed:", err);
        return [];
    }
}

function buildScannerQrConfig(nativeEan13) {
    return typeof Html5QrcodeSupportedFormats !== "undefined"
        ? {
            formatsToSupport: [
                Html5QrcodeSupportedFormats.EAN_13,
                Html5QrcodeSupportedFormats.EAN_8,
                Html5QrcodeSupportedFormats.UPC_A,
                Html5QrcodeSupportedFormats.UPC_E,
                Html5QrcodeSupportedFormats.CODE_128
            ],
            useBarCodeDetectorIfSupported: nativeEan13
        }
        : {
            useBarCodeDetectorIfSupported: nativeEan13
        };
}

function onCameraModalShown() {
    awaitingModalShown = false;
    enqueueCameraOperation(async () => {
        if (hasReusablePausedCamera()) {
            const resumed = await resumeCameraSession();
            if (resumed) {
                setOpenCameraButtonBusy(false);
                return;
            }
        }
        await startScannerInternal();
    });
}

async function startScannerInternal() {
    const modalEl = document.getElementById("cameraModal");
    const statusEl = document.getElementById("cameraStatusText");

    if (cameraRunning || cameraInitializing) {
        console.log("[SmartBazaar Scanner] Scanner already active or starting — duplicate start skipped.");
        return;
    }

    if (hasReusablePausedCamera()) {
        const resumed = await resumeCameraSession();
        if (resumed) {
            setOpenCameraButtonBusy(false);
            return;
        }
    }

    if (cameraCancelRequested || (modalEl && !modalEl.classList.contains("show"))) {
        console.log("[SmartBazaar Scanner] Modal closed before scanner startup — aborting start.");
        setOpenCameraButtonBusy(false);
        return;
    }

    cameraInitializing = true;
    cameraOpenedAtPerf = performance.now();
    setOpenCameraButtonBusy(true);

    try {
        // Only clean up stale/broken instances if not reusing a live paused stream
        await stopAndReleaseCamera("before-start");

        if (cameraCancelRequested || (modalEl && !modalEl.classList.contains("show"))) {
            console.log("[SmartBazaar Scanner] Camera startup cancelled during cleanup.");
            return;
        }

        console.log("[SmartBazaar Scanner] Camera initialization started (one-time setup).");

        const nativeEan13 = await supportsNativeEan13Detector();
        const qrConfig = buildScannerQrConfig(nativeEan13);

        const qrboxFn = (viewfinderWidth, viewfinderHeight) => ({
            width: Math.max(260, Math.floor(viewfinderWidth * 0.92)),
            height: Math.max(200, Math.floor(viewfinderHeight * 0.78))
        });

        const primaryScanConfig = {
            fps: 12,
            disableFlip: false,
            qrbox: qrboxFn,
            videoConstraints: {
                facingMode: { ideal: "environment" },
                width: { min: 640, ideal: 1280 },
                height: { min: 480, ideal: 720 }
            }
        };

        const onScanSuccess = async (decodedText, decodedResult) => {
            const cleaned = String(decodedText || "").trim();
            const now = Date.now();

            if (!cleaned || scanInProgress) {
                return;
            }

            if (cleaned === lastCameraBarcode) {
                const timeSinceLastScan = now - lastCameraScanAt;
                const continuousPresence = (now - lastCameraContinuousSeenAt) < CONTINUOUS_PRESENCE_GAP_MS;
                lastCameraContinuousSeenAt = now;
                if (continuousPresence || timeSinceLastScan < DUPLICATE_SCAN_COOLDOWN_MS) {
                    scanPerfMetrics.duplicatesSuppressed += 1;
                    return;
                }
            }

            scanInProgress = true;
            lastCameraBarcode = cleaned;
            lastCameraScanAt = now;
            lastCameraContinuousSeenAt = now;

            const detectedFormat =
                (decodedResult && decodedResult.result && decodedResult.result.format && decodedResult.result.format.formatName) ||
                (decodedResult && decodedResult.format && decodedResult.format.formatName) ||
                "1D_BARCODE";
            const detectedSource = (decodedResult && decodedResult.source) || "html5-qrcode";
            const detectedAngle = decodedResult && decodedResult.angle !== undefined ? `${decodedResult.angle}deg` : "0deg";
            const canvasInfo = (decodedResult && decodedResult.canvasSize) || "viewfinder";

            console.log(
                `[SmartBazaar Scanner] Barcode detected | format=${detectedFormat} | value="${cleaned}" | source=${detectedSource} | rot=${detectedAngle} | dims=${canvasInfo}`,
                decodedResult || ""
            );

            if (statusEl) {
                statusEl.textContent = `Detected (${detectedFormat}): ${cleaned} — fetching details...`;
            }

            await addScannedProduct(cleaned, {
                fromCamera: true,
                decodeMs: lastDecodeSuccessAtPerf || 0,
                source: detectedSource
            });
        };
        activeCameraOnScanSuccess = onScanSuccess;

        const onScanFailure = (errorMessage) => {
            decodeAttemptCount += 1;
            const now = Date.now();
            if (now - lastDecodeErrorLogAt >= 2500) {
                lastDecodeErrorLogAt = now;
                const msgStr = String(errorMessage || "");
                const isNormalMiss = msgStr.includes("No MultiFormat Readers were able to detect the code");
                if (isNormalMiss) {
                    console.log(
                        `[SmartBazaar Scanner] Attempt #${decodeAttemptCount} | status=waiting for clear barcode (formats=[${activeScannerFormatSummary}])`
                    );
                } else {
                    console.log(
                        `[SmartBazaar Scanner] Attempt #${decodeAttemptCount} | detail=${msgStr}`
                    );
                }
            }
        };

        html5QrCode = new Html5Qrcode("reader", qrConfig);
        enableZxingTryHarder(html5QrCode);
        logConfiguredDecoderInfo(html5QrCode, qrConfig.formatsToSupport);

        try {
            await html5QrCode.start(
                { facingMode: "environment" },
                primaryScanConfig,
                onScanSuccess,
                onScanFailure
            );
            captureActiveReaderTracks();
            console.log("[SmartBazaar Scanner] Camera successfully opened.");
        } catch (primaryErr) {
            const errInfo = describeCameraError(primaryErr);
            await stopAndReleaseCamera("primary-start-failed");

            if (!errInfo.retryable || cameraCancelRequested || (modalEl && !modalEl.classList.contains("show"))) {
                throw primaryErr;
            }

            console.warn("[SmartBazaar Scanner] Primary camera constraints failed, enumerating fallback camera:", primaryErr);

            // Query devices via enumerateDevices first so we don't open an extra competing getUserMedia stream
            let cameras = await listAvailableVideoDevicesWithoutOpeningStream();
            if (!cameras || cameras.length === 0) {
                cameras = await Html5Qrcode.getCameras();
            }
            if (!cameras || cameras.length === 0) {
                throw primaryErr;
            }

            const orderedCameras = [...cameras].sort((a, b) => {
                const score = (c) => (/virtual|ir\b/i.test(c.label) ? 1 : /back|rear|usb|hd|webcam|integrated/i.test(c.label) ? -1 : 0);
                return score(a) - score(b);
            });

            // Wait briefly for Windows/Chrome camera lock to clear before fallback attempt
            await new Promise((resolve) => setTimeout(resolve, 250));

            let fallbackSucceeded = false;
            let lastFallbackErr = primaryErr;

            for (const cam of orderedCameras) {
                if (cameraCancelRequested || (modalEl && !modalEl.classList.contains("show"))) {
                    return;
                }

                html5QrCode = new Html5Qrcode("reader", qrConfig);
                enableZxingTryHarder(html5QrCode);
                logConfiguredDecoderInfo(html5QrCode, qrConfig.formatsToSupport);

                try {
                    await html5QrCode.start(
                        cam.id,
                        {
                            fps: primaryScanConfig.fps,
                            disableFlip: false,
                            qrbox: qrboxFn,
                            videoConstraints: {
                                deviceId: { exact: cam.id },
                                width: { min: 640, ideal: 1280 },
                                height: { min: 480, ideal: 720 }
                            }
                        },
                        onScanSuccess,
                        onScanFailure
                    );
                    captureActiveReaderTracks();
                    console.log(`[SmartBazaar Scanner] Camera successfully opened (fallback camera: ${cam.label || cam.id}).`);
                    fallbackSucceeded = true;
                    break;
                } catch (camErr) {
                    lastFallbackErr = camErr;
                    await stopAndReleaseCamera("fallback-attempt-failed");
                }
            }

            if (!fallbackSucceeded) {
                throw lastFallbackErr;
            }
        }

        if (cameraCancelRequested || (modalEl && !modalEl.classList.contains("show"))) {
            await stopAndReleaseCamera("cancelled-after-start");
            return;
        }

        cameraRunning = true;
        cameraPaused = false;
        const initMs = performance.now() - cameraOpenedAtPerf;
        scanPerfMetrics.cameraInitSamplesMs.push(initMs);
        console.log(`[SmartBazaar Perf] Camera started in ${initMs.toFixed(1)} ms.`);
        console.log(`[SmartBazaar Scanner] Scanner state: ${getReadableScannerState(html5QrCode)}`);
        startHiResVideoDecodePass(onScanSuccess);

        if (statusEl) {
            statusEl.textContent = "Scanner active (continuous mode) — point camera at barcode or upload a photo below.";
        }
    } catch (error) {
        console.error("[SmartBazaar Scanner] Camera initialization/start error:", error);
        await stopAndReleaseCamera("error-cleanup");
        const errInfo = describeCameraError(error);
        if (statusEl) {
            statusEl.textContent = errInfo.status;
        }
        showToast(errInfo.toast, "error");
    } finally {
        cameraInitializing = false;
        setOpenCameraButtonBusy(false);
    }
}

async function openCamera() {
    const modalEl = document.getElementById("cameraModal");
    if (!modalEl) return;

    if (!cameraModal) {
        cameraModal = new bootstrap.Modal(modalEl);
    }

    if (cameraInitializing || cameraRunning || awaitingModalShown) {
        console.log("[SmartBazaar Scanner] Open camera ignored — camera already active or starting.");
        if (!modalEl.classList.contains("show")) {
            cameraModal.show();
        }
        return;
    }

    cameraCancelRequested = false;

    const statusEl = document.getElementById("cameraStatusText");
    if (statusEl) {
        statusEl.textContent = hasReusablePausedCamera()
            ? "Resuming barcode scanner..."
            : "Starting barcode scanner (one-time camera init)...";
    }

    lastCameraContinuousSeenAt = 0;
    scanInProgress = false;
    decodeAttemptCount = 0;
    lastDecodeErrorLogAt = 0;

    if (modalEl.classList.contains("show")) {
        await enqueueCameraOperation(async () => {
            if (hasReusablePausedCamera() && await resumeCameraSession()) {
                return;
            }
            await startScannerInternal();
        });
    } else {
        awaitingModalShown = true;
        setOpenCameraButtonBusy(true);
        modalEl.removeEventListener("shown.bs.modal", onCameraModalShown);
        modalEl.addEventListener("shown.bs.modal", onCameraModalShown, { once: true });
        cameraModal.show();
    }
}

async function decodeImageFileWithMultiPass(file, fileScanner) {
    try {
        return await fileScanner.scanFile(file, true);
    } catch (primaryErr) {
        const decoder = fileScanner && fileScanner.qrcode;
        if (!decoder || typeof decoder.decodeRobustlyAsync !== "function") {
            throw primaryErr;
        }

        const bitmap = await createImageBitmap(file);
        try {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            const pad = 36;

            // Fast adaptive EAN-13 scanline pass on full image before ZXing transforms
            const scale0 = Math.min(1, 1000 / bitmap.width);
            canvas.width = Math.max(120, Math.round(bitmap.width * scale0)) + pad * 2;
            canvas.height = Math.max(60, Math.round(bitmap.height * scale0)) + pad * 2;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height, pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);
            const adaptiveHit = decodeEan13FromCanvas(ctx, canvas.width, canvas.height);
            if (adaptiveHit) {
                return adaptiveHit;
            }

            const passes = [
                { maxW: 900, cropTop: 0.0, cropH: 1.0, angle: 0, contrast: false },
                { maxW: 900, cropTop: 0.0, cropH: 1.0, angle: 90, contrast: false },
                { maxW: 900, cropTop: 0.0, cropH: 1.0, angle: 180, contrast: false },
                { maxW: 900, cropTop: 0.0, cropH: 1.0, angle: 270, contrast: false },
                { maxW: 900, cropTop: 0.0, cropH: 1.0, angle: 0, contrast: true },
                { maxW: 720, cropTop: 0.0, cropH: 1.0, angle: 90, contrast: true },
                { maxW: 680, cropTop: 0.08, cropH: 0.72, angle: 0, contrast: true },
                { maxW: 560, cropTop: 0.05, cropH: 0.72, angle: -2, contrast: true },
                { maxW: 560, cropTop: 0.05, cropH: 0.72, angle: 2, contrast: true }
            ];

            for (const pass of passes) {
                const srcY = Math.floor(bitmap.height * pass.cropTop);
                const srcH = Math.max(40, Math.floor(bitmap.height * pass.cropH));
                const scale = Math.min(1, pass.maxW / bitmap.width);
                const drawW = Math.max(120, Math.round(bitmap.width * scale));
                const drawH = Math.max(60, Math.round(srcH * scale));
                const swapAxes = pass.angle === 90 || pass.angle === 270;

                canvas.width = (swapAxes ? drawH : drawW) + pad * 2;
                canvas.height = (swapAxes ? drawW : drawH) + pad * 2;

                ctx.save();
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.translate(canvas.width / 2, canvas.height / 2);
                if (pass.angle !== 0) {
                    ctx.rotate((pass.angle * Math.PI) / 180);
                }
                ctx.drawImage(
                    bitmap,
                    0, srcY, bitmap.width, srcH,
                    -drawW / 2, -drawH / 2, drawW, drawH
                );
                ctx.restore();

                if (pass.contrast) {
                    enhanceContrastForBarcode(ctx, canvas.width, canvas.height);
                }

                const adaptiveRotatedHit = decodeEan13FromCanvas(ctx, canvas.width, canvas.height);
                if (adaptiveRotatedHit) {
                    return adaptiveRotatedHit;
                }

                try {
                    const res = await decoder.decodeRobustlyAsync(canvas);
                    if (res && res.text) {
                        return res.text;
                    }
                } catch (_) {
                    // Try next enhancement/rotation pass
                }
            }
        } finally {
            if (typeof bitmap.close === "function") {
                bitmap.close();
            }
        }

        throw primaryErr;
    }
}

async function scanBarcodeFromFile(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;

    const statusEl = document.getElementById("cameraStatusText");
    if (statusEl) {
        statusEl.textContent = "Reading barcode from uploaded photo...";
    }

    let fileScanner = null;

    try {
        await closeCamera(true);

        const decodedText = await enqueueCameraOperation(async () => {
            const nativeEan13 = await supportsNativeEan13Detector();
            fileScanner = new Html5Qrcode("reader", buildScannerQrConfig(nativeEan13));
            enableZxingTryHarder(fileScanner);
            return await decodeImageFileWithMultiPass(file, fileScanner);
        });

        const cleaned = String(decodedText || "").trim();

        console.log("[SmartBazaar Scanner] Barcode successfully detected (photo file).");
        console.log(`[SmartBazaar Scanner] Decoded barcode value: "${cleaned}"`);

        if (statusEl) {
            statusEl.textContent = `Detected barcode: ${cleaned}`;
        }
        await addScannedProduct(cleaned, { fromFile: true });
    } catch (error) {
        console.error("[SmartBazaar Scanner] File barcode scan error:", error);
        if (statusEl) {
            statusEl.textContent = "Could not detect a clear barcode in that image. Try a closer, well-lit photo.";
        }
        showToast("Could not detect barcode in photo. Try a sharper/closer image.", "warning");
    } finally {
        if (fileScanner) {
            try {
                await fileScanner.clear();
            } catch (_) {}
        }
        event.target.value = "";
    }
}

// ---------------------------
// Close Camera
// ---------------------------

async function closeCamera(releaseHardware = false) {
    cameraCancelRequested = true;
    awaitingModalShown = false;

    const modalEl = document.getElementById("cameraModal");
    if (modalEl) {
        modalEl.removeEventListener("shown.bs.modal", onCameraModalShown);
    }

    return enqueueCameraOperation(async () => {
        if (releaseHardware) {
            await stopAndReleaseCamera("release-camera");
        } else {
            await pauseCameraSession("close-camera");
        }
        setOpenCameraButtonBusy(false);
    });
}

// ---------------------------
// Add Scanned Product
// ---------------------------

async function addScannedProduct(barcode, meta = {}) {
    const check = validateBarcodeString(barcode);
    console.log("[SmartBazaar Scanner] Barcode validation result:", check);

    if (!check.valid) {
        showToast(check.message, "warning");
        scanInProgress = false;
        return;
    }

    const cleanBarcode = check.barcode;
    const statusEl = document.getElementById("cameraStatusText");
    const tTotalStart = performance.now();
    let optimisticShown = false;

    try {
        // Immediate 0ms UI feedback when product is already in preloaded catalog cache
        const cached = barcodeCatalogCache.get(cleanBarcode);
        if (cached) {
            optimisticShown = true;
            lastScannedBarcode = cached.barcode;
            playBeep();
            displayScannedProduct(cached);
            const cachedPack = cached.packSize || cached.unit || "Standard pack";
            if (statusEl && cameraRunning) {
                statusEl.textContent = `✓ Scanned: ${cached.name} — ${formatProductPrice(cached)} (${cachedPack}). Ready for next product!`;
            }
            showToast(`Scanned: ${cached.name} (${formatProductPrice(cached)})`, "success");
        }

        const tApiStart = performance.now();
        console.log(`[SmartBazaar Scanner] Backend lookup started: /api/scan/${encodeURIComponent(cleanBarcode)}`);
        const response = await fetch(`/api/scan/${encodeURIComponent(cleanBarcode)}`);
        const apiMs = performance.now() - tApiStart;
        console.log(`[SmartBazaar Scanner] Backend lookup response: status=${response.status}, ok=${response.ok}, ms=${apiMs.toFixed(1)}`);

        if (!response.ok) {
            const msg = await response.text();
            console.warn(`[SmartBazaar Scanner] Product not found for barcode "${cleanBarcode}": ${msg}`);
            if (statusEl && cameraRunning) {
                statusEl.textContent = `Product not found for barcode ${cleanBarcode}. Hold next registered item steady.`;
            }
            showToast(msg || `Product not found for barcode ${cleanBarcode}.`, "error");
            return;
        }

        const product = await response.json();
        if (product && product.barcode) {
            barcodeCatalogCache.set(String(product.barcode).trim(), product);
        }
        console.log("[SmartBazaar Scanner] Product successfully retrieved:", product);
        lastScannedBarcode = product.barcode;

        if (!optimisticShown) {
            playBeep();
            showToast(`Scanned: ${product.name} (${formatProductPrice(product)}) — click Add to Cart.`, "success");
        }
        displayScannedProduct(product);

        const resolvedPack = product.packSize || product.unit || "Standard pack";
        if (statusEl && cameraRunning) {
            statusEl.textContent = `✓ Scanned: ${product.name} — ${formatProductPrice(product)} (${resolvedPack}) | Keep scanning next item or close when done.`;
        }

        const decodeMs = Number(meta.decodeMs || 0);
        const totalMs = performance.now() - tTotalStart + decodeMs;
        if (decodeMs > 0) {
            scanPerfMetrics.decodeLatencySamplesMs.push(decodeMs);
        }
        scanPerfMetrics.apiLookupSamplesMs.push(apiMs);
        scanPerfMetrics.totalScanSamplesMs.push(totalMs);
        scanPerfMetrics.lastMeasurement = {
            source: meta.source || (meta.fromFile ? "photo-file" : "camera"),
            barcode: product.barcode,
            optimisticCacheHit: optimisticShown,
            decodeMs: Number(decodeMs.toFixed(2)),
            apiMs: Number(apiMs.toFixed(2)),
            totalMs: Number(totalMs.toFixed(2))
        };
        console.log("[SmartBazaar Perf] Scan timing:", scanPerfMetrics.lastMeasurement);

        // Non-blocking recommendations update so continuous scanner is unblocked immediately
        void showRecommendations(product.barcode);

        // Only hide modal after static photo upload; keep live webcam active for continuous scanning
        if (meta.fromFile && cameraModal) {
            cameraModal.hide();
        }

    } catch (error) {
        console.error("[SmartBazaar Scanner] Backend lookup error:", error);
        showToast("Scanning failed.", "error");
    } finally {
        scanInProgress = false;
    }
}

// ---------------------------
// Frequently Bought Together
// ---------------------------

async function showRecommendations(barcode) {
    const section = document.getElementById("recommendationsCard");
    const body = document.getElementById("recommendationsBody");

    try {
        let recommendations = recommendationsCache.get(barcode);
        if (!recommendations) {
            const response = await fetch(`/api/products/recommendations/${encodeURIComponent(barcode)}`);
            if (!response.ok) {
                section.style.display = "none";
                return;
            }
            recommendations = await response.json();
            recommendationsCache.set(barcode, recommendations);
        }

        if (!recommendations || recommendations.length === 0) {
            section.style.display = "none";
            body.innerHTML = "";
            return;
        }

        body.innerHTML = "";

        recommendations.forEach(product => {
            const imagePath = getProductImageUrl(product);

            body.innerHTML += `
                <div class="col-md-4">
                    <div class="recommend-item p-3 text-center">

                        <img
                            src="${imagePath}"
                            alt="${product.name}"
                            style="width:100%; height:120px; object-fit:contain; border-radius:10px; background:#fff; padding:6px; margin-bottom:12px;"
                            onerror="this.onerror=null;this.src='${DEFAULT_PRODUCT_IMAGE_URL}';">

                        <div class="fw-bold mb-1">${product.name}</div>
                        <div class="text-success mb-2">${formatProductPrice(product)}</div>

                        <button
                            class="btn btn-primary btn-sm w-100"
                            ${isProductPricePending(product) ? "disabled" : ""}
                            onclick="addRecommendedProduct(${product.id}, '${barcode}')">
                            ${isProductPricePending(product) ? "MRP Pending" : "+ Add"}
                        </button>
                    </div>
                </div>
            `;
        });

        section.style.display = "block";

    } catch (error) {
        console.error(error);
        section.style.display = "none";
    }
}

async function addRecommendedProduct(productId, barcode) {
    try {
        const response = await fetch(`/api/cart/add/${productId}`, {
            method: "POST"
        });

        if (!response.ok) {
            throw new Error("Unable to add product.");
        }

        playBeep();
        showToast("Item added to cart.", "success");

        await refreshCart(productId);
        await showRecommendations(barcode);

    } catch (error) {
        console.error(error);
        showToast("Unable to add product.", "error");
    }
}

// ---------------------------
// Recommended Products
// ---------------------------

async function showRecommendedProducts() {
    const section = document.getElementById("recommendedProductsCard");

    try {
        const params = lastScannedBarcode
            ? `?lastScannedBarcode=${encodeURIComponent(lastScannedBarcode)}`
            : "";

        const response = await fetch(`/api/products/recommended${params}`);

        if (!response.ok) {
            section.style.display = "none";
            return;
        }

        const data = await response.json();

        renderRecommendationGroup("popularGroup", "popularBody", data.popular);
        renderRecommendationGroup("basedOnCartGroup", "basedOnCartBody", data.basedOnCart);
        renderRecommendationGroup("sameCategoryGroup", "sameCategoryBody", data.sameCategory);
        renderRecommendationGroup("dailyPicksGroup", "dailyPicksBody", data.dailyPicks);

        const hasAny =
            (data.popular && data.popular.length) ||
            (data.basedOnCart && data.basedOnCart.length) ||
            (data.sameCategory && data.sameCategory.length) ||
            (data.dailyPicks && data.dailyPicks.length);

        section.style.display = hasAny ? "block" : "none";

    } catch (error) {
        console.error(error);
        section.style.display = "none";
    }
}

// ---------------------------
// Render Recommendation Group
// ---------------------------

function renderRecommendationGroup(groupId, bodyId, products) {
    const group = document.getElementById(groupId);
    const body = document.getElementById(bodyId);

    if (!group || !body) {
        return;
    }

    if (!products || products.length === 0) {
        group.style.display = "none";
        return;
    }

    body.innerHTML = "";

    products.forEach(product => {
        voiceQuantities[product.id] = 1;

        const imagePath = getProductImageUrl(product);

        body.innerHTML += `
            <div class="col-md-3 col-sm-6">
                <div class="recommend-item p-3 text-center">

                    <img
                        src="${imagePath}"
                        alt="${product.name}"
                        style="width:100%; height:120px; object-fit:contain; border-radius:10px; background:#fff; padding:6px; margin-bottom:12px;"
                        onerror="this.onerror=null;this.src='${DEFAULT_PRODUCT_IMAGE_URL}';">

                    <div class="fw-bold mb-1">${product.name}</div>

                    <div class="text-success mb-2">${formatProductPrice(product)}</div>

                    <button
                        class="btn btn-primary btn-sm w-100"
                        ${isProductPricePending(product) ? "disabled" : ""}
                        onclick="addRecommendedToCart(${product.id})">
                        ${isProductPricePending(product) ? "MRP Pending" : "+ Add"}
                    </button>

                </div>
            </div>
        `;
    });

    group.style.display = "block";
}

// ---------------------------
// Add Recommended Product to Cart
// ---------------------------

async function addRecommendedToCart(productId) {
    try {
        const response = await fetch(`/api/cart/add/${productId}`, {
            method: "POST"
        });

        if (!response.ok) {
            throw new Error("Unable to add product.");
        }

        playBeep();
        showToast("Item added to cart.", "success");

        await refreshCart(productId);

    } catch (error) {
        console.error(error);
        showToast("Unable to add product.", "error");
    }
}

// ---------------------------
// Increase Quantity
// ---------------------------

async function increaseQuantity(productId) {
    const response = await fetch(`/api/cart/increase/${productId}`, {
        method: "PUT"
    });

    if (!response.ok) {
        const message = await response.text();
        showToast(message || "Cannot increase quantity.", "warning");
        return;
    }

    await refreshCart(productId);
}

// ---------------------------
// Decrease Quantity
// ---------------------------

async function decreaseQuantity(productId) {
    await fetch(`/api/cart/decrease/${productId}`, {
        method: "PUT"
    });

    await refreshCart(productId);
}

// ---------------------------
// Remove Product
// ---------------------------

async function removeItem(productId) {
    await fetch(`/api/cart/remove/${productId}`, {
        method: "DELETE"
    });

    showToast("Item removed from cart.", "info");
    await refreshCart();
}

// ---------------------------
// Camera Modal Close Event
// ---------------------------

document.addEventListener("DOMContentLoaded", () => {
    const cameraModalElement = document.getElementById("cameraModal");

    if (cameraModalElement) {
        cameraModalElement.addEventListener("hide.bs.modal", function () {
            cameraCancelRequested = true;
            closeCamera();
        });
        cameraModalElement.addEventListener("hidden.bs.modal", function () {
            closeCamera();
        });
    }
});

window.addEventListener("pagehide", () => {
    stopHiResVideoDecodePass();
    releaseRemainingMediaTracks();
});

// ---------------------------
// Checkout
// ---------------------------

async function checkout() {
    if (checkoutInProgress) {
        return;
    }

    const paymentMethod = document.getElementById("paymentMethod").value;

    if (!currentCartItems || currentCartItems.length === 0) {
        await refreshCart();
    }

    if (!currentCartItems || currentCartItems.length === 0) {
        showToast("Your cart is empty. Scan or add at least one product before checkout.", "warning");
        return;
    }

    if (paymentMethod === "UPI") {
        const upiModalEl = document.getElementById("upiDemoModal");
        const amountEl = document.getElementById("upiDemoAmount");
        if (amountEl) {
            const totalText = document.getElementById("total")?.innerText || "0.00";
            amountEl.innerText = "₹" + totalText;
        }
        if (upiModalEl && typeof bootstrap !== "undefined") {
            if (!upiDemoModal) {
                upiDemoModal = new bootstrap.Modal(upiModalEl);
            }
            upiDemoModal.show();
            return;
        }
    }

    await submitCheckoutPayment(paymentMethod);
}

async function confirmUpiDemoPayment() {
    const vpaInput = document.getElementById("upiDemoVpa");
    const vpa = vpaInput ? vpaInput.value.trim() : "customer@upi";
    if (!vpa || !vpa.includes("@")) {
        showToast("Enter a valid demo UPI ID (for example, customer@upi).", "warning");
        if (vpaInput) vpaInput.focus();
        return;
    }

    if (upiDemoModal) {
        upiDemoModal.hide();
    }

    await submitCheckoutPayment("UPI");
}

async function submitCheckoutPayment(paymentMethod) {
    if (checkoutInProgress) {
        return;
    }
    checkoutInProgress = true;

    try {
        showSpinner();

        const response = await fetch(
            `/api/payment/checkout?paymentMethod=${encodeURIComponent(paymentMethod)}`,
            {
                method: "POST",
                credentials: "same-origin"
            }
        );

        if (!response.ok) {
            hideSpinner();
            const message = await extractApiErrorMessage(response, "Unable to complete checkout.");
            showToast(message, "error");
            if (message.toLowerCase().includes("cart is empty")) {
                await refreshCart();
            }
            return;
        }

        const transactionId = await response.text();

        hideSpinner();
        updateSuccessPopup();
        playSuccessSound();
        showSuccessPopup();

        showToast(`${paymentMethod} payment successful!`, "success");

        setTimeout(() => {
            hideSuccessPopup();
            window.location.href = `/receipt/${transactionId}`;
        }, 2000);

    } catch (error) {
        hideSpinner();
        console.error(error);
        showToast("Checkout failed. Please try again.", "error");
    } finally {
        checkoutInProgress = false;
    }
}

// ---------------------------
// Cancel Transaction
// ---------------------------

function cancelTransaction() {
    if (confirm("Cancel current transaction?")) {
        location.reload();
    }
}

// ---------------------------
// Utility
// ---------------------------

function formatCurrency(value) {
    return "₹" + Number(value).toFixed(2);
}

// ==========================================
// Voice Search - Local Whisper + Product Lookup
// ==========================================

let voiceSearchProducts = [];
let voiceMediaRecorder = null;
let voiceMediaStream = null;
let voiceAudioChunks = [];
let voiceAutoStopTimer = null;
let voiceSessionState = "idle"; // idle | recording | transcribing

const MAX_VOICE_RECORDING_MS = 4500;
const MIN_VOICE_BLOB_BYTES = 128;

function setVoiceButtonState(state) {
    voiceSessionState = state;
    const button = document.getElementById("voiceButton");
    if (!button) {
        return;
    }

    if (state === "recording") {
        button.innerHTML = "⏹ Stop Mic";
        button.disabled = false;
    } else if (state === "transcribing") {
        button.innerHTML = "⏳ Listening...";
        button.disabled = true;
    } else {
        button.innerHTML = "🎤 Voice";
        button.disabled = false;
    }
}

function cleanupVoiceCaptureResources() {
    if (voiceAutoStopTimer) {
        clearTimeout(voiceAutoStopTimer);
        voiceAutoStopTimer = null;
    }

    if (voiceMediaStream) {
        voiceMediaStream.getTracks().forEach(track => track.stop());
        voiceMediaStream = null;
    }

    voiceMediaRecorder = null;
}

function showVoiceUiMessage(toastText, level, headingText, detailText) {
    showToast(toastText, level);

    const card = document.getElementById("voiceResultsCard");
    const query = document.getElementById("voiceSearchQuery");
    const body = document.getElementById("voiceResultsBody");
    if (!card || !query || !body || !headingText) {
        return;
    }

    card.style.display = "block";
    query.textContent = headingText;

    const msg = document.createElement("p");
    msg.className = level === "warning" ? "text-warning mb-0" : "text-danger mb-0";
    msg.textContent = detailText || toastText;
    body.innerHTML = "";
    body.appendChild(msg);
}

function showMicrophoneAccessError(error) {
    const errName = (error && error.name) || "";
    console.error("Microphone access error:", errName, error);

    if (errName === "NotAllowedError" || errName === "PermissionDeniedError" || errName === "SecurityError") {
        showVoiceUiMessage(
            "Microphone permission denied. Allow mic access in browser settings and click Voice again.",
            "error",
            "Microphone permission denied",
            "Please allow microphone permission for this site in your browser settings, then click the Voice button again."
        );
        return;
    }

    if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        showVoiceUiMessage(
            "No microphone found on this device.",
            "error",
            "No microphone detected",
            "Connect or enable a working microphone, then click Voice to search by speech."
        );
        return;
    }

    if (errName === "NotReadableError" || errName === "AbortError") {
        showVoiceUiMessage(
            "Microphone is busy in another app. Close other mic apps and retry.",
            "error",
            "Microphone unavailable",
            "Your microphone could not be opened because another application or tab is currently using it."
        );
        return;
    }

    showVoiceUiMessage(
        "Could not access microphone for voice search.",
        "error",
        "Microphone error",
        (error && error.message) || "Unable to initialize browser microphone recording."
    );
}

function selectPreferredRecordingMimeType() {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
        return "";
    }

    const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/ogg",
        "audio/mp4"
    ];

    return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
}

function extensionForMimeType(mimeType) {
    const lower = String(mimeType || "").toLowerCase();
    if (lower.includes("ogg")) return ".ogg";
    if (lower.includes("mp4") || lower.includes("m4a")) return ".mp4";
    if (lower.includes("wav")) return ".wav";
    return ".webm";
}

function normalizeVoiceQuery(rawText) {
    let cleaned = String(rawText || "")
        .replace(/[.,!?;:'"()[\]{}…]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    cleaned = cleaned
        .replace(/^(?:please\s+)?(?:search\s+for|search|find|add|buy|get\s+me|show\s+me|i\s+want|give\s+me)\s+/i, "")
        .replace(/\s+please$/i, "")
        .trim();

    return cleaned;
}

function showVoiceLoadingState(headingText, detailText) {
    const card = document.getElementById("voiceResultsCard");
    const query = document.getElementById("voiceSearchQuery");
    const body = document.getElementById("voiceResultsBody");
    if (!card || !query || !body) {
        return;
    }

    card.style.display = "block";
    query.textContent = headingText;

    const msg = document.createElement("p");
    msg.className = "text-primary fw-semibold mb-0";
    msg.textContent = detailText || "Processing audio...";
    body.innerHTML = "";
    body.appendChild(msg);
}

function stopActiveVoiceRecording() {
    if (voiceAutoStopTimer) {
        clearTimeout(voiceAutoStopTimer);
        voiceAutoStopTimer = null;
    }

    if (voiceMediaRecorder && voiceMediaRecorder.state === "recording") {
        setVoiceButtonState("transcribing");
        showToast("Transcribing speech with local Whisper...", "info");
        showVoiceLoadingState(
            "Transcribing speech...",
            "Sending audio clip to local Whisper server on port 8081..."
        );
        voiceMediaRecorder.stop();
    }
}

async function transcribeRecordedAudioWithWhisper(audioBlob, mimeType) {
    if (!audioBlob || audioBlob.size < MIN_VOICE_BLOB_BYTES) {
        showVoiceUiMessage(
            "Recorded audio was empty. Click Voice and speak a product name clearly.",
            "warning",
            "Empty voice recording",
            "No audio data was captured from the microphone. Click Voice, speak clearly (for example, Milk or Bread), and stop recording."
        );
        setVoiceButtonState("idle");
        return;
    }

    const formData = new FormData();
    formData.append("audio", audioBlob, "voice-query" + extensionForMimeType(mimeType));

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutHandle = controller ? setTimeout(() => controller.abort(), 25000) : null;

    try {
        const response = await fetch("/api/voice/transcribe", {
            method: "POST",
            credentials: "same-origin",
            body: formData,
            signal: controller ? controller.signal : undefined
        });

        let payload = null;
        try {
            payload = await response.json();
        } catch (parseErr) {
            payload = null;
        }

        if (!response.ok) {
            const errCode = (payload && payload.code) || "TRANSCRIPTION_FAILED";
            const errMessage = (payload && payload.error) || `Transcription failed (HTTP ${response.status}).`;

            if (errCode === "WHISPER_UNAVAILABLE") {
                showVoiceUiMessage(
                    "Local Whisper server is offline on port 8081. Run start-whisper-server.bat and retry.",
                    "error",
                    "Local Whisper server offline",
                    `${errMessage} Start it via start-whisper-server.bat in the project folder.`
                );
            } else if (errCode === "WHISPER_TIMEOUT") {
                showVoiceUiMessage(
                    "Local Whisper server timed out. Please try a shorter phrase.",
                    "warning",
                    "Whisper transcription timed out",
                    errMessage
                );
            } else if (errCode === "FFMPEG_UNAVAILABLE") {
                showVoiceUiMessage(
                    "FFmpeg is required on the server to convert microphone audio.",
                    "error",
                    "Audio converter unavailable",
                    errMessage
                );
            } else if (errCode === "EMPTY_AUDIO" || errCode === "NO_SPEECH" || errCode === "INVALID_AUDIO") {
                showVoiceUiMessage(
                    errMessage,
                    "warning",
                    "No product speech detected",
                    errMessage
                );
            } else {
                showVoiceUiMessage(
                    errMessage,
                    "error",
                    "Local transcription failed",
                    errMessage
                );
            }
            return;
        }

        const rawTranscript = payload && payload.text ? String(payload.text).trim() : "";
        const cleanedSpoken = normalizeVoiceQuery(rawTranscript);

        console.log("Local Whisper heard:", rawTranscript, "-> normalized query:", cleanedSpoken);
        await searchVoiceProduct(cleanedSpoken);
    } catch (error) {
        console.error("Local Whisper request error:", error);
        if (error && error.name === "AbortError") {
            showVoiceUiMessage(
                "Voice transcription timed out after 25s. Please try again.",
                "warning",
                "Voice search timed out",
                "Local Whisper took too long to respond. Click Voice and speak a clear 1–3 word product name."
            );
        } else {
            showVoiceUiMessage(
                "Unable to reach Smart Bazaar voice transcription endpoint.",
                "error",
                "Transcription request failed",
                "Could not reach /api/voice/transcribe on the Smart Bazaar backend. Ensure Spring Boot (:8080) and whisper-server.exe (:8081) are running."
            );
        }
    } finally {
        if (timeoutHandle) {
            clearTimeout(timeoutHandle);
        }
        setVoiceButtonState("idle");
    }
}

// ---------------------------
// Start / Stop Voice Search
// ---------------------------

async function startVoiceSearch(triggerEvent) {
    const activeEvent = triggerEvent || window.event;
    if (activeEvent && activeEvent.type !== "click") {
        console.warn("Ignoring non-click voice search trigger:", activeEvent.type);
        return;
    }

    if (voiceSessionState === "recording") {
        stopActiveVoiceRecording();
        return;
    }

    if (voiceSessionState === "transcribing") {
        showToast("Still transcribing your previous recording. Please wait.", "warning");
        return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function" || typeof MediaRecorder === "undefined") {
        showVoiceUiMessage(
            "Audio recording (MediaRecorder) is not supported in this browser.",
            "error",
            "Microphone recording unsupported",
            "Use a modern Chromium/Edge/Chrome browser that supports navigator.mediaDevices.getUserMedia and MediaRecorder."
        );
        return;
    }

    try {
        voiceMediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (micError) {
        cleanupVoiceCaptureResources();
        setVoiceButtonState("idle");
        showMicrophoneAccessError(micError);
        return;
    }

    try {
        voiceAudioChunks = [];
        const preferredMime = selectPreferredRecordingMimeType();
        voiceMediaRecorder = preferredMime
            ? new MediaRecorder(voiceMediaStream, { mimeType: preferredMime })
            : new MediaRecorder(voiceMediaStream);

        const activeMimeType = voiceMediaRecorder.mimeType || preferredMime || "audio/webm";

        voiceMediaRecorder.ondataavailable = function(event) {
            if (event.data && event.data.size > 0) {
                voiceAudioChunks.push(event.data);
            }
        };

        voiceMediaRecorder.onerror = function(event) {
            console.error("MediaRecorder error:", event && event.error);
            cleanupVoiceCaptureResources();
            setVoiceButtonState("idle");
            showVoiceUiMessage(
                "Microphone recording interrupted. Please try again.",
                "error",
                "Recording failed",
                "An error occurred while capturing audio from your microphone."
            );
        };

        voiceMediaRecorder.onstop = function() {
            const chunks = voiceAudioChunks.slice();
            voiceAudioChunks = [];
            cleanupVoiceCaptureResources();

            const audioBlob = new Blob(chunks, { type: activeMimeType });
            setVoiceButtonState("transcribing");
            transcribeRecordedAudioWithWhisper(audioBlob, activeMimeType);
        };

        setVoiceButtonState("recording");
        showToast("Recording... Speak a product name (click Stop Mic when done).", "info");
        showVoiceLoadingState(
            "Listening...",
            "Speak a product name clearly (for example, Milk, Bread, or Rice), then click Stop Mic."
        );
        voiceMediaRecorder.start(250);

        voiceAutoStopTimer = setTimeout(() => {
            stopActiveVoiceRecording();
        }, MAX_VOICE_RECORDING_MS);
    } catch (recorderError) {
        console.error("Failed to start MediaRecorder:", recorderError);
        cleanupVoiceCaptureResources();
        setVoiceButtonState("idle");
        showVoiceUiMessage(
            "Unable to start microphone recording.",
            "error",
            "Recording startup error",
            recorderError.message || "Could not start MediaRecorder for local voice search."
        );
    }
}

// ---------------------------
// Search and Display Products
// ---------------------------

async function searchVoiceProduct(productName) {
    const card = document.getElementById("voiceResultsCard");
    const query = document.getElementById("voiceSearchQuery");
    const body = document.getElementById("voiceResultsBody");

    const cleanName = normalizeVoiceQuery(productName);
    if (!cleanName) {
        card.style.display = "block";
        query.textContent = "Could not hear a product name cleanly.";
        body.innerHTML = '<p class="text-warning mb-0">Please speak a product name such as "Milk", "Apple", or "Rice".</p>';
        return;
    }

    try {
        body.innerHTML = "<p>Searching products...</p>";
        card.style.display = "block";

        query.textContent = `You searched for: "${cleanName}"`;

        const response = await fetch(
            `/api/products/search?name=${encodeURIComponent(cleanName)}`
        );

        if (!response.ok) {
            throw new Error(`Product catalog API returned HTTP ${response.status}`);
        }

        const products = await response.json();

        if (!products || products.length === 0) {
            const emptyMsg = document.createElement("p");
            emptyMsg.className = "text-danger mb-0";
            emptyMsg.textContent = `No matching products found for "${cleanName}". Try saying another item name like Milk, Bread, or Apple.`;
            body.innerHTML = "";
            body.appendChild(emptyMsg);
            return;
        }

        voiceSearchProducts = products;
        showToast(`Found ${products.length} product${products.length === 1 ? "" : "s"} for "${cleanName}".`, "success");
        body.innerHTML = "";

        products.forEach(product => {
            voiceQuantities[product.id] = 1;

            const imagePath = getProductImageUrl(product);

            body.innerHTML += `
                <div class="col-md-4 col-sm-6">
                    <div class="card h-100 p-3 shadow-sm">

                        <img
                            src="${imagePath}"
                            alt="${product.name}"
                            style="width:100%; height:120px; object-fit:contain; border-radius:10px; background:#fff; padding:6px; margin-bottom:12px;"
                            onerror="this.onerror=null;this.src='${DEFAULT_PRODUCT_IMAGE_URL}';">

                        <h5 class="fw-bold">${product.name}</h5>

                        <p class="text-success fw-bold">
                            ${formatProductPrice(product)}
                        </p>

                        <div class="d-flex align-items-center justify-content-center mb-3">
                            <button
                                class="btn btn-outline-secondary"
                                ${isProductPricePending(product) ? "disabled" : ""}
                                onclick="changeVoiceQuantity(${product.id}, -1)">
                                −
                            </button>

                            <span
                                id="voiceQty-${product.id}"
                                class="mx-3 fw-bold">
                                1
                            </span>

                            <button
                                class="btn btn-outline-secondary"
                                ${isProductPricePending(product) ? "disabled" : ""}
                                onclick="changeVoiceQuantity(${product.id}, 1)">
                                +
                            </button>
                        </div>

                        <button
                            id="voiceAdd-${product.id}"
                            class="btn btn-primary w-100"
                            ${isProductUnavailableForCart(product) ? "disabled" : ""}
                            onclick="addVoiceProductToCart(${product.id})">
                            ${isProductPricePending(product) ? "MRP Pending" : (isProductStockPending(product) ? "Stock Pending" : (product.stockQty <= 0 ? "Out of Stock" : "Add to Cart"))}
                        </button>
                    </div>
                </div>
            `;
        });

    } catch (error) {
        console.error("Product catalog search API error:", error);

        query.textContent = `Product catalog search failed for "${cleanName}"`;
        body.innerHTML =
            '<p class="text-danger mb-0">Unable to reach the Smart Bazaar product catalog API right now. Speech was recognized, but product lookup failed.</p>';

        showToast("Product catalog search API failed. Please try again.", "error");
    }
}

// ---------------------------
// Voice Search Quantities
// ---------------------------

const voiceQuantities = {};

function changeVoiceQuantity(productId, change) {
    if (!voiceQuantities[productId]) {
        voiceQuantities[productId] = 1;
    }

    voiceQuantities[productId] = Math.max(
        1,
        voiceQuantities[productId] + change
    );

    document.getElementById(`voiceQty-${productId}`).innerText =
        voiceQuantities[productId];
}

// ---------------------------
// Add Voice Search Product to Cart
// ---------------------------

async function addVoiceProductToCart(productId) {
    const button = document.getElementById(`voiceAdd-${productId}`);
    const quantity = voiceQuantities[productId] || 1;

    try {
        button.disabled = true;
        button.innerText = "Adding...";

        const addResponse = await fetch(`/api/cart/add/${productId}`, {
            method: "POST",
            credentials: "same-origin"
        });

        if (!addResponse.ok) {
            const msg = await extractApiErrorMessage(addResponse, "Could not add product.");
            throw new Error(msg);
        }

        for (let i = 1; i < quantity; i++) {
            const increaseResponse = await fetch(
                `/api/cart/increase/${productId}`,
                {
                    method: "PUT",
                    credentials: "same-origin"
                }
            );

            if (!increaseResponse.ok) {
                const msg = await extractApiErrorMessage(increaseResponse, "Could not update quantity.");
                throw new Error(msg);
            }
        }

        const product = voiceSearchProducts.find(
            item => item.id === productId
        );

        playBeep();

        showToast(`${product ? product.name : "Product"} added to cart.`, "success");

        await refreshCart(productId);

        if (product && product.barcode) {
            lastScannedBarcode = product.barcode;

            void showRecommendations(product.barcode);
        }

        const resultCard = button.closest(".col-md-4, .col-sm-6");

        if (resultCard) {
            resultCard.remove();
        }

        delete voiceQuantities[productId];

    } catch (error) {
        console.error(error);
        showToast((error && error.message) || "Unable to add product to cart.", "error");

    } finally {
        button.disabled = false;
        button.innerText = "Add to Cart";
    }
}

window.addEventListener("pagehide", cleanupVoiceCaptureResources);

// ---------------------------
// End of Voice Search
// ---------------------------
