/* =========================================================
   SMART BAZAAR - COMPLETE 13-STEP 3D SUPERMARKET EXPERIENCE
   Entrance & Trolley Select -> Aisles & Search -> Pick-Up
   Animation -> 3D Self-Checkout Scanner & Bag -> Real Receipt
   ========================================================= */

(function () {
    "use strict";

    const PALETTE = {
        cream: 0xf5f0e6,
        forest: 0x064e3b,
        sage: 0xdce8df,
        orange: 0xe87532,
        darkGreen: 0x173d32,
        shelfWhite: 0xfafbfc,
        shelfBack: 0xf1f5f9,
        shelfBlue: 0x1d5ad8,
        kickplate: 0xdbe2ea,
        steel: 0xcbd5e1,
        warmWood: 0x9b6b3e,
        lightWood: 0xc99c68
    };

    // Store Data
    let allProducts = [];
    let productsByName = new Map();
    let productsById = new Map();
    let productLocationMap = new Map(); // productId -> { group, x, z, normalX, zoneKey, kind }
    let cartState = { items: [], subtotal: 0, tax: 0, total: 0, itemCount: 0 };

    const productImageCache = new Map();
    const textureCache = new Map();
    const materialCache = new Map();
    let GEO = null;

    // Three.js Core
    let scene, camera, renderer, raycaster;
    let interactiveGroups = [];
    let colliders = [];
    let hoveredGroup = null;
    let highlightedTargetGroup = null;
    let highlightUntil = 0;

    // Product Modal & Trolley State
    let selectedModalProduct = null;
    let selectedSourceGroup = null;
    let selectedSourceKind = "boxMed";
    let modalQty = 1;

    let trolleySelected = false;
    let entranceTrolleys = [];
    let fpTrolley = null;
    let fpTrolleyItems = null;
    const pickupAnimations = [];

    // 3D Self-Checkout Station State
    let inCheckoutMode = false;
    let scannerLaserMesh = null;
    let scannerGlowMat = null;
    let posScreenMat = null;
    let checkoutBagItems = null;
    let scannedItemIds = new Set(); // tracks cart item productIds scanned on the 3D counter
    let scanQueueRunning = false;
    const scanAnimations = [];

    // Player Camera State (Starts in Smart Bazaar Entrance Lobby)
    const player = {
        x: -0.6,
        y: 1.62,
        z: 21.8,
        yaw: -0.18,
        pitch: -0.07,
        radius: 0.45,
        moveSpeed: 5.2,
        turnSpeed: 1.9,
        walkPhase: 0
    };

    const keysDown = new Set();
    const touchMoveState = { forward: false, backward: false, left: false, right: false };
    const touchLookState = { up: false, down: false, left: false, right: false };

    let isDraggingLook = false;
    let lastPointerPos = { x: 0, y: 0 };
    let pointerMovedDistance = 0;
    let isPointerLocked = false;
    let lastMouseNdc = new THREE.Vector2(0, 0);
    let teleportAnim = null;
    let lastFrameTime = performance.now();
    let lastRaycastTime = 0;
    let searchDebounceTimer = null;

    // Presets
    const ZONES = {
        entrance: { label: "Entrance Lobby", x: -0.6, z: 21.8, yaw: -0.18, pitch: -0.07 },
        aisle1: { label: "Aisle 1 • Groceries", x: -14.8, z: 13.6, yaw: 0, pitch: -0.08 },
        aisle2: { label: "Aisle 2 • Snacks & Biscuits", x: -10.2, z: 13.6, yaw: 0, pitch: -0.08 },
        aisle3: { label: "Aisle 3 • Oil & Spices", x: -5.6, z: 13.6, yaw: 0, pitch: -0.08 },
        aisle4: { label: "Aisle 4 • Personal Care", x: -1.0, z: 13.6, yaw: 0, pitch: -0.08 },
        aisle5: { label: "Aisle 5 • Beverages", x: 3.6, z: 13.6, yaw: 0, pitch: -0.08 },
        aisle6: { label: "Aisle 6 • Fruits & Vegetables", x: 8.5, z: 13.6, yaw: 0, pitch: -0.10 },
        aisle7: { label: "Aisle 7 • Dairy Products", x: 13.8, z: 13.6, yaw: 0, pitch: -0.08 }
    };

    // ---------------------------
    // Initialization
    // ---------------------------
    document.addEventListener("DOMContentLoaded", initStore);

    async function initStore() {
        setLoadingProgress(15, "Loading Smart Bazaar catalog from MySQL...");

        try {
            await Promise.all([loadProductsFromApi(), refreshCartState()]);
        } catch (err) {
            console.error("Failed loading store data:", err);
            showToast("Failed to load store data. Please refresh.", "error");
        }

        setLoadingProgress(35, "Checking 3D WebGL graphics...");
        if (!isWebGLAvailable()) {
            activateWebGLFallback();
            return;
        }

        try {
            setLoadingProgress(52, "Building Smart Bazaar shelves & packaging...");
            initThreeScene();
            initSharedGeometries();

            setLoadingProgress(70, "Stocking 7 parallel supermarket aisles...");
            buildSupermarketShell();
            buildEntranceTrolleyBay();
            buildFirstPersonTrolley();
            buildAllParallelAisles();
            buildSelfCheckoutStation();

            setLoadingProgress(92, "Connecting search, trolley & POS scanner...");
            bindControls();
            bindSearchBar();

            // If user already has items in session cart, keep trolley active automatically
            if ((cartState.items || []).length > 0) {
                trolleySelected = true;
                if (fpTrolley) fpTrolley.visible = true;
                hideTrolleyBanner();
            }

            setLoadingProgress(100, "Welcome to Smart Bazaar!");
            setTimeout(() => {
                const overlay = document.getElementById("storeLoadingOverlay");
                if (overlay) overlay.classList.add("hidden");
            }, 250);

            animate();
        } catch (err) {
            console.error("3D initialization error:", err);
            activateWebGLFallback();
        }
    }

    function setLoadingProgress(pct, text) {
        const bar = document.getElementById("loadingProgressBar");
        const status = document.getElementById("loadingStatusText");
        if (bar) bar.style.width = `${pct}%`;
        if (status) status.textContent = text;
    }

    function isWebGLAvailable() {
        try {
            if (typeof THREE === "undefined") return false;
            const canvas = document.createElement("canvas");
            return !!(window.WebGLRenderingContext &&
                (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")));
        } catch (e) {
            return false;
        }
    }

    // ---------------------------
    // Backend API Calls
    // ---------------------------
    async function loadProductsFromApi() {
        const res = await fetch("/api/products");
        if (!res.ok) throw new Error("Unable to fetch products");
        allProducts = await res.json();

        productsByName.clear();
        productsById.clear();
        allProducts.forEach(p => {
            productsById.set(p.id, p);
            if (p.name) productsByName.set(p.name.trim().toLowerCase(), p);
        });
    }

    async function refreshCartState() {
        try {
            const res = await fetch("/api/cart");
            if (!res.ok) return;
            cartState = await res.json();
            // Prune scanned IDs if items were removed
            const activeIds = new Set((cartState.items || []).map(i => i.product.id));
            for (const sid of Array.from(scannedItemIds)) {
                if (!activeIds.has(sid)) scannedItemIds.delete(sid);
            }
            updateCartUI();
            updateFirstPersonTrolleyContents();
            updateCheckoutStationUI();
            updatePosScreenTexture();
        } catch (err) {
            console.error("Cart refresh failed:", err);
        }
    }

    function findProduct(exactOrPartialName) {
        if (!exactOrPartialName) return null;
        const key = exactOrPartialName.trim().toLowerCase();
        if (productsByName.has(key)) return productsByName.get(key);
        for (const p of allProducts) {
            if (p.name && p.name.toLowerCase().includes(key)) return p;
        }
        return null;
    }

    // ---------------------------
    // Shared Geometries & Materials
    // ---------------------------
    function initSharedGeometries() {
        GEO = {
            boxTall: new THREE.BoxGeometry(0.24, 0.30, 0.095),
            boxMed: new THREE.BoxGeometry(0.22, 0.24, 0.10),
            boxFlat: new THREE.BoxGeometry(0.22, 0.13, 0.13),
            boxSoap: new THREE.BoxGeometry(0.15, 0.09, 0.065),
            sackBody: new THREE.CylinderGeometry(0.125, 0.135, 0.31, 10),
            sackSeam: new THREE.BoxGeometry(0.24, 0.025, 0.06),
            sackFront: new THREE.PlaneGeometry(0.19, 0.24),
            pouchBody: new THREE.CylinderGeometry(0.10, 0.10, 0.25, 10),
            pouchCrimp: new THREE.BoxGeometry(0.19, 0.022, 0.025),
            pouchFront: new THREE.PlaneGeometry(0.17, 0.20),
            oilBody: new THREE.CylinderGeometry(0.072, 0.078, 0.24, 12),
            oilShoulder: new THREE.CylinderGeometry(0.028, 0.072, 0.06, 12),
            oilCap: new THREE.CylinderGeometry(0.025, 0.025, 0.036, 10),
            oilHandle: new THREE.TorusGeometry(0.048, 0.012, 6, 10, Math.PI),
            oilLabel: new THREE.CylinderGeometry(0.076, 0.076, 0.14, 12, 1, true),
            shampooBody: new THREE.CylinderGeometry(0.058, 0.046, 0.24, 12),
            shampooCap: new THREE.CylinderGeometry(0.022, 0.026, 0.042, 10),
            shampooPump: new THREE.BoxGeometry(0.048, 0.016, 0.018),
            shampooLabel: new THREE.PlaneGeometry(0.095, 0.15),
            petBody: new THREE.CylinderGeometry(0.056, 0.056, 0.20, 12),
            petShoulder: new THREE.ConeGeometry(0.056, 0.08, 12),
            petCap: new THREE.CylinderGeometry(0.02, 0.02, 0.03, 10),
            petLabel: new THREE.CylinderGeometry(0.058, 0.058, 0.10, 12, 1, true),
            canBody: new THREE.CylinderGeometry(0.046, 0.046, 0.16, 12),
            canRim: new THREE.CylinderGeometry(0.047, 0.047, 0.012, 12),
            canLabel: new THREE.CylinderGeometry(0.047, 0.047, 0.13, 12, 1, true),
            cartonBody: new THREE.BoxGeometry(0.125, 0.25, 0.125),
            cartonRoof: new THREE.ConeGeometry(0.088, 0.07, 4),
            cartonCap: new THREE.CylinderGeometry(0.016, 0.016, 0.024, 8),
            jarBody: new THREE.CylinderGeometry(0.062, 0.062, 0.18, 12),
            jarLid: new THREE.CylinderGeometry(0.058, 0.058, 0.03, 12),
            jarLabel: new THREE.PlaneGeometry(0.105, 0.115),
            tubBody: new THREE.CylinderGeometry(0.092, 0.074, 0.15, 14),
            tubLid: new THREE.CylinderGeometry(0.096, 0.096, 0.022, 14),
            tubLabel: new THREE.PlaneGeometry(0.14, 0.10),
            breadBase: new THREE.BoxGeometry(0.25, 0.10, 0.15),
            breadTop: new THREE.CylinderGeometry(0.076, 0.076, 0.25, 10),
            eggBase: new THREE.BoxGeometry(0.29, 0.075, 0.18),
            eggDome: new THREE.SphereGeometry(0.028, 8, 6),
            sphereProd: new THREE.SphereGeometry(0.075, 12, 9),
            melonProd: new THREE.SphereGeometry(0.145, 14, 10),
            stemCyl: new THREE.CylinderGeometry(0.008, 0.012, 0.04, 6),
            carrotCone: new THREE.ConeGeometry(0.038, 0.21, 8),
            carrotTop: new THREE.ConeGeometry(0.03, 0.06, 6),
            bananaTorus: new THREE.TorusGeometry(0.095, 0.022, 6, 12, Math.PI * 0.8),
            vegCyl: new THREE.CylinderGeometry(0.028, 0.04, 0.28, 7),
            grapeBerry: new THREE.SphereGeometry(0.036, 8, 6),
            cabbageHead: new THREE.SphereGeometry(0.11, 12, 8),
            crateBase: new THREE.BoxGeometry(0.84, 0.04, 0.64),
            crateLong: new THREE.BoxGeometry(0.84, 0.13, 0.035),
            crateSide: new THREE.BoxGeometry(0.035, 0.13, 0.62)
        };
    }

    function getCachedMaterial(key, factory) {
        if (!materialCache.has(key)) materialCache.set(key, factory());
        return materialCache.get(key);
    }

    // ---------------------------
    // Retail Packaging Generator
    // ---------------------------
    function getPackagingPalette(product) {
        const n = (product.name || "").toLowerCase();
        const c = (product.category || "").toLowerCase();

        if (n.includes("green tea")) return { top: "#15803D", body: "#86EFAC", band: "#064E3B", ink: "#052E16", motif: "tea" };
        if (n.includes("tea")) return { top: "#1E3A8A", body: "#DBEAFE", band: "#B45309", ink: "#1E293B", motif: "tea" };
        if (n.includes("coffee") || n.includes("chocolate") || n.includes("bournvita")) {
            return { top: "#451A03", body: "#FDE68A", band: "#92400E", ink: "#3B1706", motif: "coffee" };
        }
        if (n.includes("biscuit") || n.includes("corn flakes") || n.includes("oats")) {
            return { top: "#D97706", body: "#FEF3C7", band: "#B91C1C", ink: "#451A03", motif: "biscuit" };
        }
        if (n.includes("chips") || n.includes("namkeen") || n.includes("noodles") || n.includes("pasta")) {
            return { top: "#DC2626", body: "#FED7AA", band: "#EA580C", ink: "#431407", motif: "snack" };
        }
        if (n.includes("oil") || n.includes("ghee")) {
            return { top: "#CA8A04", body: "#FEF9C3", band: "#15803D", ink: "#422006", motif: "oil" };
        }
        if (n.includes("rice") || n.includes("wheat") || n.includes("dal") || n.includes("rajma") || n.includes("chickpeas")) {
            return { top: "#064E3B", body: "#F5F0E6", band: "#E87532", ink: "#173D32", motif: "grain" };
        }
        if (n.includes("milk") || n.includes("curd") || n.includes("paneer") || n.includes("butter") || n.includes("cheese")) {
            return { top: "#0284C7", body: "#F0F9FF", band: "#0369A1", ink: "#0C4A6E", motif: "dairy" };
        }
        if (n.includes("juice") || n.includes("soft drink") || n.includes("water") || n.includes("energy")) {
            return { top: "#EA580C", body: "#FFEDD5", band: "#15803D", ink: "#431407", motif: "drink" };
        }
        if (c.includes("spice")) return { top: "#9A3412", body: "#FFEDD5", band: "#CA8A04", ink: "#431407", motif: "spice" };
        if (c.includes("personal") || c.includes("house")) return { top: "#1D4ED8", body: "#E0F2FE", band: "#0F766E", ink: "#0F172A", motif: "care" };
        if (c.includes("fruit")) return { top: "#EA580C", body: "#FFF7ED", band: "#15803D", ink: "#431407", motif: "fruit" };
        if (c.includes("veg")) return { top: "#15803D", body: "#F0FDF4", band: "#E87532", ink: "#052E16", motif: "veg" };
        return { top: "#064E3B", body: "#DCE8DF", band: "#E87532", ink: "#173D32", motif: "box" };
    }

    function drawMotifIllustration(ctx, motif, cx, cy, r) {
        ctx.save();
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();

        if (motif === "tea") {
            ctx.fillStyle = "#166534";
            ctx.beginPath();
            ctx.arc(cx, cy + 4, r * 0.45, 0, Math.PI);
            ctx.fill();
        } else if (motif === "coffee") {
            ctx.fillStyle = "#5C2D16";
            ctx.beginPath();
            ctx.ellipse(cx - 8, cy, 10, 14, -0.3, 0, Math.PI * 2);
            ctx.ellipse(cx + 9, cy + 2, 9, 13, 0.3, 0, Math.PI * 2);
            ctx.fill();
        } else if (motif === "biscuit") {
            ctx.fillStyle = "#D97706";
            ctx.beginPath();
            ctx.arc(cx - 6, cy + 4, r * 0.34, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#F59E0B";
            ctx.beginPath();
            ctx.arc(cx + 7, cy - 3, r * 0.34, 0, Math.PI * 2);
            ctx.fill();
        } else if (motif === "dairy" || motif === "oil") {
            ctx.fillStyle = motif === "dairy" ? "#38BDF8" : "#EAB308";
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.55);
            ctx.quadraticCurveTo(cx + r * 0.48, cy + r * 0.15, cx, cy + r * 0.52);
            ctx.quadraticCurveTo(cx - r * 0.48, cy + r * 0.15, cx, cy - r * 0.55);
            ctx.fill();
        } else if (motif === "grain") {
            ctx.fillStyle = "#B45309";
            for (let i = -1; i <= 1; i++) {
                ctx.beginPath();
                ctx.ellipse(cx + i * 9, cy - Math.abs(i) * 4, 5, 13, i * 0.25, 0, Math.PI * 2);
                ctx.fill();
            }
        } else {
            ctx.fillStyle = "#E87532";
            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    function createRealisticPackageCanvas(product, width = 192, height = 192, forModal = false) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        const pal = getPackagingPalette(product);

        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, pal.body);
        grad.addColorStop(1, "#FFFFFF");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        ctx.fillStyle = pal.top;
        ctx.fillRect(0, 0, width, height * 0.24);
        ctx.fillStyle = pal.band;
        ctx.fillRect(0, height * 0.24, width, height * 0.045);

        ctx.fillStyle = "#FFFFFF";
        ctx.font = `bold ${Math.round(height * 0.068)}px "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("SMART BAZAAR", width / 2, height * 0.145);

        drawMotifIllustration(ctx, pal.motif, width / 2, height * 0.47, height * 0.165);

        ctx.fillStyle = pal.ink;
        ctx.font = `800 ${Math.round(height * 0.09)}px "Segoe UI", sans-serif`;
        const words = (product.name || "Product").split(" ");
        let lines = [];
        let line = "";
        for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (ctx.measureText(test).width > width * 0.86) {
                lines.push(line);
                line = w;
            } else {
                line = test;
            }
        }
        if (line) lines.push(line);
        lines.slice(0, 2).forEach((ln, idx) => {
            ctx.fillText(ln, width / 2, height * 0.74 + idx * (height * 0.095));
        });

        ctx.fillStyle = pal.top;
        ctx.fillRect(0, height * 0.87, width, height * 0.13);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `bold ${Math.round(height * 0.065)}px "Segoe UI", sans-serif`;
        ctx.fillText(
            forModal ? (product.category || "Grocery").toUpperCase() : `₹${Number(product.price).toFixed(0)}`,
            width / 2,
            height * 0.955
        );

        return canvas;
    }

    function getProductDisplayUnit(product) {
        if (product.packSize && product.packSize.trim() !== "") return product.packSize.trim();
        if (product.unit && product.unit.trim() !== "") return product.unit.trim();
        const match = product.name && product.name.match(/\(([^)]+)\)/);
        if (match && match[1]) return match[1];
        const cat = (product.category || "").toLowerCase();
        if (cat === "fruits" || cat === "vegetables") return "Per kg / pack";
        return "Standard pack";
    }

    const DEFAULT_PRODUCT_IMAGE_URL = "/images/products/default_product.jpg";

    function getProductImageSrc(product) {
        if (product && product.imagePath && product.imagePath.trim() !== "") {
            return `/images/products/${encodeURIComponent(product.imagePath.trim())}`;
        }
        return DEFAULT_PRODUCT_IMAGE_URL;
    }

    function getGeneratedProductDataUrl(product) {
        if (productImageCache.has(product.id)) return productImageCache.get(product.id);
        const canvas = createRealisticPackageCanvas(product, 256, 256, true);
        const url = canvas.toDataURL("image/png");
        productImageCache.set(product.id, url);
        return url;
    }

    function getProductTexture(product) {
        const key = `prod-${product.id}`;
        if (textureCache.has(key)) return textureCache.get(key);

        const canvas = createRealisticPackageCanvas(product, 192, 192, false);
        const tex = new THREE.CanvasTexture(canvas);
        tex.encoding = THREE.sRGBEncoding;

        if (product.imagePath && product.imagePath.trim() !== "") {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
                const ctx = canvas.getContext("2d");
                const pal = getPackagingPalette(product);
                ctx.fillStyle = "#FFFFFF";
                ctx.fillRect(0, 0, 192, 192);
                ctx.fillStyle = pal.top;
                ctx.fillRect(0, 0, 192, 32);
                ctx.fillStyle = "#FFFFFF";
                ctx.font = 'bold 13px "Segoe UI", sans-serif';
                ctx.textAlign = "center";
                ctx.fillText(product.name.slice(0, 18), 96, 21);

                const pad = 10;
                const availW = 192 - pad * 2;
                const availH = 192 - 42 - pad;
                const ratio = Math.min(availW / img.width, availH / img.height);
                const dw = img.width * ratio;
                const dh = img.height * ratio;
                ctx.drawImage(img, (192 - dw) / 2, 36 + (availH - dh) / 2, dw, dh);
                tex.needsUpdate = true;
            };
            img.src = `/images/products/${encodeURIComponent(product.imagePath.trim())}`;
        }

        textureCache.set(key, tex);
        return tex;
    }

    function createPriceTagTexture(product) {
        const key = `tag-${product.id}`;
        if (textureCache.has(key)) return textureCache.get(key);

        const canvas = document.createElement("canvas");
        canvas.width = 200;
        canvas.height = 68;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, 200, 68);
        ctx.strokeStyle = "#1D5AD8";
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, 196, 64);

        ctx.fillStyle = "#0F172A";
        ctx.font = 'bold 14px "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText((product.name || "").slice(0, 21), 100, 22);

        ctx.fillStyle = "#1D5AD8";
        ctx.fillRect(10, 30, 108, 30);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = 'bold 18px "Segoe UI", sans-serif';
        ctx.fillText(`₹${Number(product.price).toFixed(2)}`, 64, 51);

        ctx.fillStyle = product.stockQty > 0 ? "#064E3B" : "#B91C1C";
        ctx.font = 'bold 12px "Segoe UI", sans-serif';
        ctx.fillText(product.stockQty > 0 ? "IN STOCK" : "OUT", 156, 50);

        const tex = new THREE.CanvasTexture(canvas);
        tex.encoding = THREE.sRGBEncoding;
        textureCache.set(key, tex);
        return tex;
    }

    function createSignboardTexture(aisleNo, title, subtitle, accentColor = "#E87532") {
        const canvas = document.createElement("canvas");
        canvas.width = 768;
        canvas.height = 240;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#064E3B";
        ctx.fillRect(0, 0, 768, 240);
        ctx.strokeStyle = "#DCE8DF";
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, 748, 220);

        if (aisleNo) {
            ctx.fillStyle = accentColor;
            ctx.fillRect(24, 24, 174, 192);
            ctx.fillStyle = "#FFFFFF";
            ctx.font = 'bold 26px "Segoe UI", sans-serif';
            ctx.textAlign = "center";
            ctx.fillText("AISLE", 111, 76);
            ctx.font = 'bold 90px "Segoe UI", sans-serif';
            ctx.fillText(aisleNo, 111, 172);

            ctx.fillStyle = "#F5F0E6";
            ctx.font = 'bold 46px "Segoe UI", sans-serif';
            ctx.fillText(title, 480, 104);

            ctx.fillStyle = "#DCE8DF";
            ctx.font = '600 25px "Segoe UI", sans-serif';
            ctx.fillText(subtitle, 480, 162);
        } else {
            ctx.fillStyle = accentColor;
            ctx.fillRect(10, 10, 24, 220);
            ctx.fillRect(734, 10, 24, 220);

            ctx.fillStyle = "#F5F0E6";
            ctx.font = 'bold 52px "Segoe UI", sans-serif';
            ctx.textAlign = "center";
            ctx.fillText(title, 384, 108);

            ctx.fillStyle = "#DCE8DF";
            ctx.font = '600 26px "Segoe UI", sans-serif';
            ctx.fillText(subtitle, 384, 170);
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.encoding = THREE.sRGBEncoding;
        return tex;
    }

    function createFloorTexture() {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#F6F3EC";
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = "#E6E1D6";
        ctx.lineWidth = 3;
        for (let p = 0; p <= 512; p += 128) {
            ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(22, 24);
        tex.encoding = THREE.sRGBEncoding;
        return tex;
    }

    // ---------------------------
    // Three.js Scene Setup
    // ---------------------------
    function initThreeScene() {
        const container = document.getElementById("threeContainer");
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf1f3f5);
        scene.fog = new THREE.Fog(0xf1f3f5, 48, 105);

        camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.08, 85);
        camera.position.set(player.x, player.y, player.z);
        camera.rotation.order = "YXZ";
        scene.add(camera);

        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;

        container.innerHTML = "";
        container.appendChild(renderer.domElement);

        raycaster = new THREE.Raycaster();
        raycaster.far = 9.0;

        const hemi = new THREE.HemisphereLight(0xffffff, 0xd8dee4, 1.08);
        scene.add(hemi);

        const dirLight = new THREE.DirectionalLight(0xfffdf8, 0.62);
        dirLight.position.set(8, 18, 14);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 1024;
        dirLight.shadow.mapSize.height = 1024;
        dirLight.shadow.camera.near = 2;
        dirLight.shadow.camera.far = 52;
        dirLight.shadow.camera.left = -24;
        dirLight.shadow.camera.right = 24;
        dirLight.shadow.camera.top = 24;
        dirLight.shadow.camera.bottom = -24;
        scene.add(dirLight);

        [-14.8, -5.6, 3.6, 13.8].forEach(lx => {
            [-8, 6, 19].forEach(lz => {
                const pt = new THREE.PointLight(0xfffdf8, 0.34, 22, 1.4);
                pt.position.set(lx, 4.9, lz);
                scene.add(pt);
            });
        });

        window.addEventListener("resize", onWindowResize);
    }

    function onWindowResize() {
        if (!camera || !renderer) return;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    // ---------------------------
    // Supermarket Shell
    // ---------------------------
    function buildSupermarketShell() {
        const floorMat = new THREE.MeshStandardMaterial({
            map: createFloorTexture(),
            roughness: 0.28,
            metalness: 0.05
        });
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 52), floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(-0.5, 0, 4);
        floor.receiveShadow = true;
        scene.add(floor);

        const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(46, 52), ceilingMat);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.set(-0.5, 5.4, 4);
        scene.add(ceiling);

        const ledMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.0 });
        const trimLineMat = new THREE.MeshStandardMaterial({ color: PALETTE.orange, emissive: 0xe87532, emissiveIntensity: 0.25 });

        [-14.8, -10.2, -5.6, -1.0, 3.6, 8.5, 13.8].forEach(lx => {
            [-9, 1, 11, 20].forEach(lz => {
                const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 7.2), ledMat);
                bulb.rotation.x = Math.PI / 2;
                bulb.position.set(lx, 5.38, lz);
                scene.add(bulb);
            });
            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 42), trimLineMat);
            rib.position.set(lx + 1.4, 5.37, 3);
            scene.add(rib);
        });

        const wallMat = new THREE.MeshStandardMaterial({ color: 0xf6f7f8, roughness: 0.85 });
        const accentMat = new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 0.5 });

        function addWall(w, d, x, z, rotY = 0) {
            const grp = new THREE.Group();
            const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 5.4, d), wallMat);
            wall.position.y = 2.7;
            wall.receiveShadow = true;
            grp.add(wall);

            const header = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.9, d + 0.02), accentMat);
            header.position.y = 4.95;
            grp.add(header);

            grp.position.set(x, 0, z);
            grp.rotation.y = rotY;
            scene.add(grp);
        }

        addWall(46, 0.4, -0.5, -18.5);
        addWall(46, 0.4, -0.5, 25.8);
        addWall(52, 0.4, -19.2, 3.5, Math.PI / 2);
        addWall(52, 0.4, 18.2, 3.5, Math.PI / 2);

        const heroTex = createSignboardTexture(null, "SMART BAZAAR", "GROCERIES  •  SNACKS  •  BEVERAGES  •  FRESH PRODUCE  •  DAIRY", "#E87532");
        const heroBoard = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 2.8), new THREE.MeshStandardMaterial({ map: heroTex }));
        heroBoard.position.set(-1.0, 3.8, -18.25);
        scene.add(heroBoard);

        const entranceTex = createSignboardTexture(null, "WELCOME TO SMART BAZAAR", "TAKE A SHOPPING TROLLEY TO BEGIN", "#E87532");
        const entranceSign = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.3), new THREE.MeshStandardMaterial({ map: entranceTex }));
        entranceSign.position.set(0.5, 4.1, 16.5);
        scene.add(entranceSign);

        colliders.push({ minX: -19.2, maxX: -18.2, minZ: -18.8, maxZ: 26.0 });
        colliders.push({ minX: 17.2, maxX: 18.4, minZ: -18.8, maxZ: 26.0 });
        colliders.push({ minX: -19.4, maxX: 18.4, minZ: -18.8, maxZ: -17.6 });
        colliders.push({ minX: -19.4, maxX: 18.4, minZ: 24.8, maxZ: 26.0 });
    }

    function addHangingSign(x, y, z, rotY, aisleNo, title, subtitle, width = 3.5, height = 1.05) {
        const grp = new THREE.Group();
        const tex = createSignboardTexture(aisleNo, title, subtitle);
        const boardMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 });
        const sideMat = new THREE.MeshStandardMaterial({ color: PALETTE.darkGreen, roughness: 0.5 });

        const box = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.12), [
            sideMat, sideMat, sideMat, sideMat, boardMat, boardMat
        ]);
        grp.add(box);

        const rodMat = getCachedMaterial("rodSteel", () =>
            new THREE.MeshStandardMaterial({ color: PALETTE.steel, metalness: 0.8, roughness: 0.25 })
        );
        const rodHeight = Math.max(0.2, 5.4 - (y + height / 2));
        [-width * 0.36, width * 0.36].forEach(rx => {
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, rodHeight, 8), rodMat);
            rod.position.set(rx, height / 2 + rodHeight / 2, 0);
            grp.add(rod);
        });

        grp.position.set(x, y, z);
        grp.rotation.y = rotY;
        scene.add(grp);
    }

    // ---------------------------
    // Stage 1: Entrance Selectable Shopping Trolleys + First-Person Trolley
    // ---------------------------
    function buildTrolleyMesh(wireColor = 0xd0d7de) {
        const grp = new THREE.Group();
        const chromeMat = getCachedMaterial(`trolleyChrome-${wireColor}`, () =>
            new THREE.MeshStandardMaterial({ color: wireColor, metalness: 0.78, roughness: 0.24 })
        );
        const handleMat = getCachedMaterial("trolleyForest", () =>
            new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 0.45 })
        );
        const orangeMat = getCachedMaterial("trolleyOrange", () =>
            new THREE.MeshStandardMaterial({ color: PALETTE.orange, roughness: 0.45 })
        );

        const w = 0.62, h = 0.36, d = 0.72;
        const topBarF = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, w, 8), chromeMat);
        topBarF.rotation.z = Math.PI / 2;
        topBarF.position.set(0, h, -d / 2);
        grp.add(topBarF);

        [-w / 2, w / 2].forEach(sx => {
            const sideTop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, d, 8), chromeMat);
            sideTop.rotation.x = Math.PI / 2;
            sideTop.position.set(sx, h, 0);
            grp.add(sideTop);
        });

        for (let i = -3; i <= 3; i++) {
            const ribF = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, h, 6), chromeMat);
            ribF.position.set(i * 0.088, h / 2, -d / 2);
            grp.add(ribF);

            [-w / 2, w / 2].forEach(sx => {
                const ribS = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, h, 6), chromeMat);
                ribS.position.set(sx, h / 2, i * 0.095);
                grp.add(ribS);
            });
        }

        [0.12, 0.24].forEach(ry => {
            const hBarF = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, w, 6), chromeMat);
            hBarF.rotation.z = Math.PI / 2;
            hBarF.position.set(0, ry, -d / 2);
            grp.add(hBarF);
            [-w / 2, w / 2].forEach(sx => {
                const hBarS = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, d, 6), chromeMat);
                hBarS.rotation.x = Math.PI / 2;
                hBarS.position.set(sx, ry, 0);
                grp.add(hBarS);
            });
        });

        const baseGrid = new THREE.Mesh(
            new THREE.BoxGeometry(w - 0.02, 0.015, d - 0.02),
            new THREE.MeshStandardMaterial({ color: 0x94a3b8, wireframe: true })
        );
        baseGrid.position.set(0, 0.02, 0);
        grp.add(baseGrid);

        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, w + 0.06, 10), handleMat);
        handle.rotation.z = Math.PI / 2;
        handle.position.set(0, h + 0.06, d / 2 - 0.04);
        grp.add(handle);

        const seatFlap = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.016, 0.14), orangeMat);
        seatFlap.position.set(0, h - 0.03, d / 2 - 0.12);
        grp.add(seatFlap);

        return grp;
    }

    function buildEntranceTrolleyBay() {
        const wheelMat = getCachedMaterial("wheelMat", () =>
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
        );
        const ringMat = new THREE.MeshBasicMaterial({ color: PALETTE.orange, side: THREE.DoubleSide });

        [0.8, 2.0, 3.2].forEach((tx, idx) => {
            const trolley = new THREE.Group();
            trolley.userData.isTrolleySelector = true;

            const basket = buildTrolleyMesh();
            basket.position.y = 0.52;
            trolley.add(basket);

            // Invisible easy-click hitbox around trolley
            const hitBox = new THREE.Mesh(
                new THREE.BoxGeometry(0.75, 1.0, 0.85),
                new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 })
            );
            hitBox.position.y = 0.5;
            trolley.add(hitBox);

            // Legs + Wheels
            [[-0.26, -0.32], [0.26, -0.32], [-0.26, 0.32], [0.26, 0.32]].forEach(([wx, wz]) => {
                const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 8),
                    getCachedMaterial("trolleyChrome-13686750", () => new THREE.MeshStandardMaterial({ color: 0xd0d7de, metalness: 0.8 }))
                );
                leg.position.set(wx, 0.28, wz);
                trolley.add(leg);

                const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), wheelMat);
                wheel.rotation.z = Math.PI / 2;
                wheel.position.set(wx, 0.055, wz);
                trolley.add(wheel);
            });

            // Glowing floor selector ring
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.50, 24), ringMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.01;
            trolley.add(ring);

            trolley.position.set(tx, 0, 18.8 + idx * 0.15);
            trolley.rotation.y = -0.35;
            scene.add(trolley);
            interactiveGroups.push(trolley);
            entranceTrolleys.push(trolley);
        });

        colliders.push({ minX: 0.2, maxX: 3.9, minZ: 18.1, maxZ: 19.9 });
    }

    function buildFirstPersonTrolley() {
        fpTrolley = buildTrolleyMesh();
        fpTrolleyItems = new THREE.Group();
        fpTrolleyItems.position.set(0, 0.05, -0.05);
        fpTrolley.add(fpTrolleyItems);

        fpTrolley.position.set(0, -0.78, -1.04);
        fpTrolley.rotation.x = 0.14;
        fpTrolley.visible = false; // Appears once customer selects a trolley
        camera.add(fpTrolley);
    }

    function hideTrolleyBanner() {
        const banner = document.getElementById("trolleySelectBanner");
        if (banner) banner.style.display = "none";
    }

    window.selectShoppingTrolley = function (autoNavigateToAisle = true) {
        if (!trolleySelected) {
            trolleySelected = true;
            if (fpTrolley) fpTrolley.visible = true;
            hideTrolleyBanner();
            playBeep();
            showToast("Shopping trolley ready! Explore the aisles.", "success");
        }
        if (autoNavigateToAisle) {
            teleportToZone("aisle1");
        }
    };

    function updateFirstPersonTrolleyContents() {
        if (!fpTrolleyItems) return;
        while (fpTrolleyItems.children.length > 0) {
            fpTrolleyItems.remove(fpTrolleyItems.children[0]);
        }

        const items = cartState.items || [];
        let placed = 0;
        items.forEach(item => {
            if (placed >= 9) return;
            const col = placed % 3;
            const row = Math.floor(placed / 3);
            const box = new THREE.Mesh(
                new THREE.BoxGeometry(0.14, 0.15, 0.12),
                getCachedMaterial(`lbl-${item.product.id}`, () =>
                    new THREE.MeshStandardMaterial({ map: getProductTexture(item.product), roughness: 0.4 })
                )
            );
            box.position.set(-0.16 + col * 0.16, 0.075, -0.18 + row * 0.14);
            box.rotation.y = (col - 1) * 0.15;
            fpTrolleyItems.add(box);
            placed++;
        });
    }

    // ---------------------------
    // Stage 2: Pick-Up & Drop-Into-Trolley Animation
    // ---------------------------
    function animatePickupToTrolley(product, sourceGroup, kind) {
        if (!scene || !camera || !fpTrolleyItems) return;

        const startPos = new THREE.Vector3();
        if (sourceGroup) {
            sourceGroup.getWorldPosition(startPos);
        } else {
            const forward = new THREE.Vector3(0, 0, -1.8).applyQuaternion(camera.quaternion);
            startPos.copy(camera.position).add(forward);
        }

        const clone = createSculptedProduct(product, kind || "boxMed");
        clone.position.copy(startPos);
        scene.add(clone);

        pickupAnimations.push({
            mesh: clone,
            startPos,
            t: 0,
            duration: 0.55
        });
    }

    function updatePickupAnimations(dt) {
        if (!pickupAnimations.length || !fpTrolleyItems) return;
        const targetPos = new THREE.Vector3();
        fpTrolleyItems.getWorldPosition(targetPos);

        for (let i = pickupAnimations.length - 1; i >= 0; i--) {
            const anim = pickupAnimations[i];
            anim.t += dt / anim.duration;
            if (anim.t >= 1) {
                scene.remove(anim.mesh);
                pickupAnimations.splice(i, 1);
                updateFirstPersonTrolleyContents();
                continue;
            }
            const u = anim.t;
            anim.mesh.position.lerpVectors(anim.startPos, targetPos, u);
            anim.mesh.position.y += Math.sin(u * Math.PI) * 0.34;
            anim.mesh.rotation.y += dt * 4.5;
            const s = 1 - u * 0.35;
            anim.mesh.scale.set(s, s, s);
        }
    }

    // ---------------------------
    // 7 Parallel Supermarket Aisles
    // ---------------------------
    function buildAllParallelAisles() {
        const aisleSigns = [
            { x: -14.8, no: "1", title: "GROCERIES", sub: "Rice • Flour • Pulses • Tea • Coffee" },
            { x: -10.2, no: "2", title: "SNACKS & BISCUITS", sub: "Biscuits • Cereal • Chips • Noodles" },
            { x: -5.6, no: "3", title: "OIL & SPICES", sub: "Cooking Oil • Salt • Masala • Spices" },
            { x: -1.0, no: "4", title: "PERSONAL CARE", sub: "Shampoo • Soap • Detergent • Cleaners" },
            { x: 3.6, no: "5", title: "BEVERAGES", sub: "Juices • Soft Drinks • Water • Coffee" },
            { x: 8.5, no: "6", title: "FRUITS & VEGETABLES", sub: "Orchard Fruits & Farm Fresh Veg" },
            { x: 13.8, no: "7", title: "DAIRY PRODUCTS", sub: "Milk • Butter • Cheese • Paneer • Curd" }
        ];

        aisleSigns.forEach(s => {
            addHangingSign(s.x, 4.15, 11.2, 0, s.no, s.title, s.sub, 3.6, 1.05);
            addHangingSign(s.x, 4.15, -4.5, 0, s.no, s.title, s.sub, 3.6, 1.05);
        });

        const SEGMENTS = [
            { zMin: 2.0, zMax: 14.8 },
            { zMin: -14.2, zMax: -1.4 }
        ];

        const groceriesList = [
            { name: "Rice (1 kg)", kind: "sack" },
            { name: "Wheat Flour (5 kg)", kind: "sack" },
            { name: "Sugar (1 kg)", kind: "sack" },
            { name: "Toor Dal", kind: "sack" },
            { name: "Moong Dal", kind: "sack" },
            { name: "Urad Dal", kind: "sack" },
            { name: "Chana Dal", kind: "sack" },
            { name: "Rajma", kind: "sack" },
            { name: "Chickpeas", kind: "sack" },
            { name: "Tea Powder", kind: "boxMed" },
            { name: "Green Tea", kind: "boxMed" },
            { name: "Black Tea", kind: "boxMed" },
            { name: "Coffee Powder", kind: "jar" },
            { name: "Boost", kind: "jar" },
            { name: "Horlicks", kind: "jar" },
            { name: "Bournvita", kind: "jar" }
        ];

        const snacksBiscuitsList = [
            { name: "Biscuits", kind: "boxMed" },
            { name: "Corn Flakes", kind: "boxTall" },
            { name: "Oats", kind: "boxTall" },
            { name: "Chocolate", kind: "boxMed" },
            { name: "Potato Chips", kind: "pouch" },
            { name: "Namkeen", kind: "pouch" },
            { name: "Popcorn", kind: "pouch" },
            { name: "Instant Noodles", kind: "pouch" },
            { name: "Pasta", kind: "boxTall" },
            { name: "Macaroni", kind: "boxMed" },
            { name: "Bread", kind: "bread" },
            { name: "Jam", kind: "jar" },
            { name: "Honey", kind: "jar" },
            { name: "Peanut Butter", kind: "jar" }
        ];

        const oilSpicesList = [
            { name: "Cooking Oil (1 L)", kind: "oilBottle" },
            { name: "Sunflower Oil (1 L)", kind: "oilBottle" },
            { name: "Salt (1 kg)", kind: "sack" },
            { name: "Turmeric Powder", kind: "pouch" },
            { name: "Red Chilli Powder", kind: "pouch" },
            { name: "Coriander Powder", kind: "pouch" },
            { name: "Garam Masala", kind: "pouch" },
            { name: "Black Pepper", kind: "jar" },
            { name: "Cumin Seeds", kind: "jar" },
            { name: "Mustard Seeds", kind: "jar" },
            { name: "Cardamom", kind: "jar" },
            { name: "Cloves", kind: "jar" },
            { name: "Cinnamon", kind: "jar" },
            { name: "Tomato Ketchup", kind: "petBottle" },
            { name: "Mayonnaise", kind: "jar" }
        ];

        const personalHouseholdList = [
            { name: "Shampoo", kind: "pumpBottle" },
            { name: "Soap", kind: "soap" },
            { name: "Toothpaste", kind: "boxMed" },
            { name: "Toothbrush", kind: "boxTall" },
            { name: "Hair Oil", kind: "pumpBottle" },
            { name: "Face Wash", kind: "pumpBottle" },
            { name: "Body Lotion", kind: "pumpBottle" },
            { name: "Hand Wash", kind: "pumpBottle" },
            { name: "Hand Sanitizer", kind: "pumpBottle" },
            { name: "Shaving Cream", kind: "can" },
            { name: "Detergent Powder", kind: "sack" },
            { name: "Dishwash Liquid", kind: "pumpBottle" },
            { name: "Floor Cleaner", kind: "pumpBottle" },
            { name: "Glass Cleaner", kind: "pumpBottle" },
            { name: "Toilet Cleaner", kind: "pumpBottle" },
            { name: "Tissue Paper", kind: "boxMed" },
            { name: "Paper Towels", kind: "boxTall" }
        ];

        const beveragesList = [
            { name: "Orange Juice", kind: "carton" },
            { name: "Apple Juice", kind: "carton" },
            { name: "Lemon Juice", kind: "petBottle" },
            { name: "Coconut Water", kind: "petBottle" },
            { name: "Soft Drink", kind: "petBottle" },
            { name: "Mineral Water", kind: "petBottle" },
            { name: "Energy Drink", kind: "can" },
            { name: "Cold Coffee", kind: "can" },
            { name: "Green Tea", kind: "boxMed" },
            { name: "Black Tea", kind: "boxMed" },
            { name: "Coffee Powder", kind: "jar" }
        ];

        const dairyList = [
            { name: "Milk", kind: "carton" },
            { name: "Milk", kind: "milkBottle" },
            { name: "Butter", kind: "boxFlat" },
            { name: "Cheese", kind: "boxFlat" },
            { name: "Paneer", kind: "boxFlat" },
            { name: "Curd", kind: "tub" },
            { name: "Eggs (12 pcs)", kind: "eggCarton" },
            { name: "Ghee (500 ml)", kind: "jar" },
            { name: "Vanilla Ice Cream", kind: "tub" },
            { name: "Chocolate Ice Cream", kind: "tub" },
            { name: "Mango Ice Cream", kind: "tub" }
        ];

        buildWhiteBlueGondolaRow(-17.1, SEGMENTS, 0.85, null, groceriesList, null, "aisle1");
        buildWhiteBlueGondolaRow(-12.5, SEGMENTS, 1.15, groceriesList.slice().reverse(), snacksBiscuitsList, "aisle1", "aisle2");
        buildWhiteBlueGondolaRow(-7.9, SEGMENTS, 1.15, snacksBiscuitsList.slice().reverse(), oilSpicesList, "aisle2", "aisle3");
        buildWhiteBlueGondolaRow(-3.3, SEGMENTS, 1.15, oilSpicesList.slice().reverse(), personalHouseholdList, "aisle3", "aisle4");
        buildWhiteBlueGondolaRow(1.3, SEGMENTS, 1.15, personalHouseholdList.slice().reverse(), beveragesList, "aisle4", "aisle5");
        buildWhiteBlueGondolaRow(5.9, SEGMENTS, 1.15, beveragesList.slice().reverse(), null, "aisle5", null);

        buildProduceStrip(6.75, SEGMENTS, ["Apple", "Banana", "Orange", "Grapes", "Mango", "Watermelon", "Papaya", "Pomegranate", "Pineapple", "Guava"], 1, "fruit", "aisle6");
        buildProduceStrip(10.25, SEGMENTS, ["Tomato", "Potato", "Onion", "Carrot", "Cabbage", "Cauliflower", "Spinach", "Beans", "Brinjal", "Green Chilli"], -1, "veg", "aisle6");

        buildDairyChillerStrip(11.35, SEGMENTS, 1, dairyList, "aisle7");
        buildDairyChillerStrip(16.25, SEGMENTS, -1, dairyList, "aisle7");
    }

    function buildWhiteBlueGondolaRow(cx, segments, width, westConfigs, eastConfigs, westZone, eastZone) {
        const whiteShelfMat = getCachedMaterial("whiteShelf", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfWhite, roughness: 0.35 }));
        const backMat = getCachedMaterial("whiteBack", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfBack, roughness: 0.55 }));
        const blueStripMat = getCachedMaterial("blueStrip", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfBlue, roughness: 0.32 }));
        const kickMat = getCachedMaterial("kickMat", () => new THREE.MeshStandardMaterial({ color: PALETTE.kickplate, roughness: 0.5 }));

        const shelfLevels = [0.28, 0.78, 1.28, 1.78, 2.28];

        segments.forEach(seg => {
            const len = seg.zMax - seg.zMin;
            const cz = (seg.zMin + seg.zMax) / 2;
            const grp = new THREE.Group();

            const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, len), kickMat);
            base.position.y = 0.11;
            base.castShadow = true;
            base.receiveShadow = true;
            grp.add(base);

            const spine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.55, len - 0.04), backMat);
            spine.position.y = 1.45;
            grp.add(spine);

            [-len / 2 + 0.03, len / 2 - 0.03].forEach(ez => {
                const end = new THREE.Mesh(new THREE.BoxGeometry(width, 2.72, 0.06), whiteShelfMat);
                end.position.set(0, 1.36, ez);
                grp.add(end);
            });

            const topCap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.08, len + 0.04), whiteShelfMat);
            topCap.position.y = 2.74;
            grp.add(topCap);

            shelfLevels.forEach(sy => {
                const deck = new THREE.Mesh(new THREE.BoxGeometry(width - 0.02, 0.036, len - 0.08), whiteShelfMat);
                deck.position.y = sy;
                deck.receiveShadow = true;
                grp.add(deck);

                if (westConfigs) {
                    const blueW = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.046, len - 0.06), blueStripMat);
                    blueW.position.set(-width / 2 + 0.005, sy - 0.002, 0);
                    grp.add(blueW);
                }
                if (eastConfigs) {
                    const blueE = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.046, len - 0.06), blueStripMat);
                    blueE.position.set(width / 2 - 0.005, sy - 0.002, 0);
                    grp.add(blueE);
                }
            });

            grp.position.set(cx, 0, cz);
            scene.add(grp);

            colliders.push({
                minX: cx - width / 2 - 0.08,
                maxX: cx + width / 2 + 0.08,
                minZ: seg.zMin - 0.1,
                maxZ: seg.zMax + 0.1
            });

            if (westConfigs && westConfigs.length) {
                populateFiveTierShelf(cx - width / 2 + 0.18, -1, seg.zMin + 0.55, seg.zMax - 0.55, westConfigs, shelfLevels, westZone);
            }
            if (eastConfigs && eastConfigs.length) {
                populateFiveTierShelf(cx + width / 2 - 0.18, 1, seg.zMin + 0.55, seg.zMax - 0.55, eastConfigs, shelfLevels, eastZone);
            }
        });
    }

    function populateFiveTierShelf(faceX, normalDir, zStart, zEnd, configs, shelfLevels, zoneKey) {
        const bayCount = 9;
        const stepZ = (zEnd - zStart) / Math.max(1, bayCount - 1);

        for (let b = 0; b < bayCount; b++) {
            const bayZ = zStart + b * stepZ;

            shelfLevels.forEach((sy, tierIdx) => {
                const cfg = configs[(b + tierIdx * 2) % configs.length];
                const product = findProduct(cfg.name);
                if (!product) return;

                [-0.36, 0, 0.36].forEach((oz, ozIdx) => {
                    const itemGroup = createSculptedProduct(product, cfg.kind);
                    itemGroup.userData.productKind = cfg.kind;
                    itemGroup.position.set(faceX + normalDir * 0.03, sy + 0.02, bayZ + oz);
                    itemGroup.rotation.y = normalDir > 0 ? Math.PI / 2 : -Math.PI / 2;
                    scene.add(itemGroup);
                    interactiveGroups.push(itemGroup);

                    // Record center item on eye-level shelf for search-and-locate
                    if (ozIdx === 1 && (!productLocationMap.has(product.id) || tierIdx === 2)) {
                        productLocationMap.set(product.id, {
                            group: itemGroup,
                            x: faceX + normalDir * 0.03,
                            z: bayZ,
                            normalX: normalDir,
                            zoneKey: zoneKey || "aisle1",
                            kind: cfg.kind
                        });
                    }
                });

                if (tierIdx >= 1 && tierIdx <= 3) {
                    const tag = new THREE.Mesh(
                        new THREE.PlaneGeometry(0.32, 0.105),
                        getCachedMaterial(`tagMat-${product.id}`, () =>
                            new THREE.MeshBasicMaterial({ map: createPriceTagTexture(product) })
                        )
                    );
                    tag.position.set(faceX + normalDir * 0.195, sy - 0.015, bayZ);
                    tag.rotation.y = normalDir > 0 ? Math.PI / 2 : -Math.PI / 2;
                    scene.add(tag);
                }
            });
        }
    }

    function buildProduceStrip(faceX, segments, productNames, normalDir, zoneType, zoneKey) {
        const whiteShelfMat = getCachedMaterial("whiteShelf", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfWhite, roughness: 0.35 }));
        const woodMat = getCachedMaterial("produceWood", () => new THREE.MeshStandardMaterial({ color: PALETTE.warmWood, roughness: 0.72 }));
        const blueStripMat = getCachedMaterial("blueStrip", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfBlue, roughness: 0.32 }));

        segments.forEach(seg => {
            const len = seg.zMax - seg.zMin;
            const cz = (seg.zMin + seg.zMax) / 2;

            const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.74, len), whiteShelfMat);
            base.position.set(faceX, 0.37, cz);
            base.castShadow = true;
            scene.add(base);

            const deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, len + 0.06), woodMat);
            deck.position.set(faceX, 0.77, cz);
            scene.add(deck);

            const blueRim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, len + 0.06), blueStripMat);
            blueRim.position.set(faceX + normalDir * 0.59, 0.77, cz);
            scene.add(blueRim);

            colliders.push({ minX: faceX - 0.65, maxX: faceX + 0.65, minZ: seg.zMin - 0.1, maxZ: seg.zMax + 0.1 });

            const count = 10;
            const stepZ = (len - 1.1) / (count - 1);
            for (let i = 0; i < count; i++) {
                const p = findProduct(productNames[i % productNames.length]);
                if (!p) continue;
                const zPos = seg.zMin + 0.55 + i * stepZ;

                const crate = createProduceCrateGroup(p, zoneType);
                crate.userData.productKind = "boxFlat";
                crate.position.set(faceX + normalDir * 0.08, 0.81, zPos);
                crate.rotation.y = normalDir > 0 ? Math.PI / 2 : -Math.PI / 2;
                scene.add(crate);
                interactiveGroups.push(crate);

                if (!productLocationMap.has(p.id)) {
                    productLocationMap.set(p.id, {
                        group: crate,
                        x: faceX + normalDir * 0.08,
                        z: zPos,
                        normalX: normalDir,
                        zoneKey: zoneKey || "aisle6",
                        kind: "boxFlat"
                    });
                }

                const tag = new THREE.Mesh(
                    new THREE.PlaneGeometry(0.46, 0.16),
                    getCachedMaterial(`tagMat-${p.id}`, () => new THREE.MeshBasicMaterial({ map: createPriceTagTexture(p) }))
                );
                tag.position.set(faceX + normalDir * 0.605, 0.84, zPos);
                tag.rotation.y = normalDir > 0 ? Math.PI / 2 : -Math.PI / 2;
                scene.add(tag);
            }
        });
    }

    function buildDairyChillerStrip(faceX, segments, normalDir, dairyItems, zoneKey) {
        const whiteMat = getCachedMaterial("whiteShelf", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfWhite, roughness: 0.35 }));
        const blueMat = getCachedMaterial("blueStrip", () => new THREE.MeshStandardMaterial({ color: PALETTE.shelfBlue, roughness: 0.32 }));
        const glassMat = getCachedMaterial("chillerGlass", () => new THREE.MeshStandardMaterial({ color: 0xdff5fc, transparent: true, opacity: 0.14, roughness: 0.08 }));
        const coolLed = getCachedMaterial("coolLed", () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdcf4ff, emissiveIntensity: 0.85 }));

        const tiers = [0.34, 0.82, 1.30, 1.78, 2.26];

        segments.forEach(seg => {
            const len = seg.zMax - seg.zMin;
            const cz = (seg.zMin + seg.zMax) / 2;

            const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, len), whiteMat);
            base.position.set(faceX - normalDir * 0.15, 0.14, cz);
            scene.add(base);

            const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.24, len), blueMat);
            canopy.position.set(faceX - normalDir * 0.15, 2.74, cz);
            scene.add(canopy);

            const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, len - 0.2), coolLed);
            led.position.set(faceX + normalDir * 0.06, 2.58, cz);
            scene.add(led);

            tiers.forEach(sy => {
                const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.036, len - 0.1), whiteMat);
                shelf.position.set(faceX - normalDir * 0.12, sy, cz);
                scene.add(shelf);

                const blueRim = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.044, len - 0.1), blueMat);
                blueRim.position.set(faceX + normalDir * 0.19, sy - 0.002, cz);
                scene.add(blueRim);
            });

            const glass = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.16, 2.25), glassMat);
            glass.position.set(faceX + normalDir * 0.24, 1.52, cz);
            glass.rotation.y = normalDir > 0 ? Math.PI / 2 : -Math.PI / 2;
            scene.add(glass);

            colliders.push({ minX: faceX - 0.55, maxX: faceX + 0.55, minZ: seg.zMin - 0.1, maxZ: seg.zMax + 0.1 });

            populateFiveTierShelf(faceX - normalDir * 0.05, normalDir, seg.zMin + 0.55, seg.zMax - 0.55, dairyItems, tiers, zoneKey);
        });
    }

    // ---------------------------
    // Sculpted 3D Product Models
    // ---------------------------
    function createSculptedProduct(product, kind) {
        const grp = new THREE.Group();
        grp.userData.product = product;
        grp.userData.productKind = kind;

        const tex = getProductTexture(product);
        const labelMat = getCachedMaterial(`lbl-${product.id}`, () =>
            new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 })
        );

        if (kind === "oilBottle") {
            const oilMat = getCachedMaterial("oilFluid", () => new THREE.MeshStandardMaterial({ color: 0xf4b942, roughness: 0.18, transparent: true, opacity: 0.9 }));
            const capMat = getCachedMaterial("orangeCap", () => new THREE.MeshStandardMaterial({ color: PALETTE.orange, roughness: 0.4 }));
            const body = new THREE.Mesh(GEO.oilBody, oilMat); body.position.y = 0.12; grp.add(body);
            const sh = new THREE.Mesh(GEO.oilShoulder, oilMat); sh.position.y = 0.27; grp.add(sh);
            const cap = new THREE.Mesh(GEO.oilCap, capMat); cap.position.y = 0.315; grp.add(cap);
            const handle = new THREE.Mesh(GEO.oilHandle, oilMat); handle.position.set(0.062, 0.18, 0); handle.rotation.z = -Math.PI / 2; grp.add(handle);
            const wrap = new THREE.Mesh(GEO.oilLabel, labelMat); wrap.position.y = 0.12; wrap.rotation.y = Math.PI; grp.add(wrap);
            return grp;
        }
        if (kind === "sack") {
            const c = [0xdce8df, 0xf3ead6, 0xf2dfc2][product.id % 3];
            const bagMat = getCachedMaterial(`bagMat-${c}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }));
            const body = new THREE.Mesh(GEO.sackBody, bagMat); body.scale.set(1, 1, 0.56); body.position.y = 0.16; grp.add(body);
            const seam = new THREE.Mesh(GEO.sackSeam, bagMat); seam.position.y = 0.32; grp.add(seam);
            const front = new THREE.Mesh(GEO.sackFront, labelMat); front.position.set(0, 0.16, 0.078); grp.add(front);
            return grp;
        }
        if (kind === "pouch") {
            const col = getSpiceOrSnackColor(product.name);
            const pMat = getCachedMaterial(`pouch-${col}`, () => new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 }));
            const body = new THREE.Mesh(GEO.pouchBody, pMat); body.scale.set(1, 1, 0.38); body.position.y = 0.135; grp.add(body);
            const crimp = new THREE.Mesh(GEO.pouchCrimp, pMat); crimp.position.y = 0.26; grp.add(crimp);
            const front = new THREE.Mesh(GEO.pouchFront, labelMat); front.position.set(0, 0.135, 0.04); grp.add(front);
            return grp;
        }
        if (kind === "pumpBottle") {
            const col = getBottleColor(product.name);
            const bMat = getCachedMaterial(`bCol-${col}`, () => new THREE.MeshStandardMaterial({ color: col, roughness: 0.26 }));
            const capMat = getCachedMaterial("whiteCap", () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
            const body = new THREE.Mesh(GEO.shampooBody, bMat); body.scale.set(1, 1, 0.72); body.position.y = 0.12; grp.add(body);
            const cap = new THREE.Mesh(GEO.shampooCap, capMat); cap.position.y = 0.26; grp.add(cap);
            const pump = new THREE.Mesh(GEO.shampooPump, capMat); pump.position.set(0, 0.285, 0.015); grp.add(pump);
            const lbl = new THREE.Mesh(GEO.shampooLabel, labelMat); lbl.position.set(0, 0.12, 0.044); grp.add(lbl);
            return grp;
        }
        if (kind === "petBottle" || kind === "milkBottle") {
            const isMilk = kind === "milkBottle";
            const tint = isMilk ? 0xf8fbff : (product.name.toLowerCase().includes("water") ? 0xd8f1ff : 0xc93b2b);
            const petMat = getCachedMaterial(`pet-${tint}`, () => new THREE.MeshStandardMaterial({ color: tint, roughness: 0.18, transparent: !isMilk, opacity: isMilk ? 1 : 0.88 }));
            const capMat = getCachedMaterial(isMilk ? "blueCap" : "orangeCap", () => new THREE.MeshStandardMaterial({ color: isMilk ? PALETTE.shelfBlue : PALETTE.orange, roughness: 0.4 }));
            const body = new THREE.Mesh(GEO.petBody, petMat); body.position.y = 0.10; grp.add(body);
            const sh = new THREE.Mesh(GEO.petShoulder, petMat); sh.position.y = 0.24; grp.add(sh);
            const cap = new THREE.Mesh(GEO.petCap, capMat); cap.position.y = 0.285; grp.add(cap);
            const wrap = new THREE.Mesh(GEO.petLabel, labelMat); wrap.position.y = 0.105; wrap.rotation.y = Math.PI; grp.add(wrap);
            return grp;
        }
        if (kind === "can") {
            const metalMat = getCachedMaterial("canSilver", () => new THREE.MeshStandardMaterial({ color: 0xd0d7d5, metalness: 0.75, roughness: 0.25 }));
            const body = new THREE.Mesh(GEO.canBody, metalMat); body.position.y = 0.08; grp.add(body);
            const rim = new THREE.Mesh(GEO.canRim, metalMat); rim.position.y = 0.165; grp.add(rim);
            const wrap = new THREE.Mesh(GEO.canLabel, labelMat); wrap.position.y = 0.08; wrap.rotation.y = Math.PI; grp.add(wrap);
            return grp;
        }
        if (kind === "carton") {
            const pal = getPackagingPalette(product);
            const topMat = getCachedMaterial(`roof-${pal.top}`, () => new THREE.MeshStandardMaterial({ color: pal.top, roughness: 0.35 }));
            const whiteMat = getCachedMaterial("dairyWhite", () => new THREE.MeshStandardMaterial({ color: 0xf9fcff, roughness: 0.3 }));
            const body = new THREE.Mesh(GEO.cartonBody, [whiteMat, whiteMat, whiteMat, whiteMat, labelMat, whiteMat]);
            body.position.y = 0.125; grp.add(body);
            const roof = new THREE.Mesh(GEO.cartonRoof, topMat); roof.rotation.y = Math.PI / 4; roof.position.y = 0.285; grp.add(roof);
            const cap = new THREE.Mesh(GEO.cartonCap, whiteMat); cap.position.set(0.02, 0.30, 0.02); grp.add(cap);
            return grp;
        }
        if (kind === "jar") {
            const col = getSpiceOrSnackColor(product.name);
            const jMat = getCachedMaterial(`jar-${col}`, () => new THREE.MeshStandardMaterial({ color: col, roughness: 0.28 }));
            const lidMat = getCachedMaterial("forestLid", () => new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 0.35 }));
            const body = new THREE.Mesh(GEO.jarBody, jMat); body.position.y = 0.09; grp.add(body);
            const lid = new THREE.Mesh(GEO.jarLid, lidMat); lid.position.y = 0.195; grp.add(lid);
            const lbl = new THREE.Mesh(GEO.jarLabel, labelMat); lbl.position.set(0, 0.09, 0.064); grp.add(lbl);
            return grp;
        }
        if (kind === "tub") {
            const whiteMat = getCachedMaterial("dairyWhite", () => new THREE.MeshStandardMaterial({ color: 0xf9fcff, roughness: 0.3 }));
            const lidMat = getCachedMaterial("forestLid", () => new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 0.35 }));
            const cup = new THREE.Mesh(GEO.tubBody, whiteMat); cup.position.y = 0.075; grp.add(cup);
            const lid = new THREE.Mesh(GEO.tubLid, lidMat); lid.position.y = 0.158; grp.add(lid);
            const lbl = new THREE.Mesh(GEO.tubLabel, labelMat); lbl.position.set(0, 0.08, 0.088); grp.add(lbl);
            return grp;
        }
        if (kind === "bread") {
            const crustMat = getCachedMaterial("breadCrust", () => new THREE.MeshStandardMaterial({ color: 0xc88a4b, roughness: 0.75 }));
            const base = new THREE.Mesh(GEO.breadBase, [crustMat, crustMat, crustMat, crustMat, labelMat, crustMat]);
            base.position.y = 0.05; grp.add(base);
            const top = new THREE.Mesh(GEO.breadTop, crustMat); top.rotation.z = Math.PI / 2; top.position.y = 0.10; grp.add(top);
            return grp;
        }
        if (kind === "eggCarton") {
            const pulpMat = getCachedMaterial("eggPulp", () => new THREE.MeshStandardMaterial({ color: 0xd9cbb8, roughness: 0.85 }));
            const eggMat = getCachedMaterial("eggShell", () => new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.4 }));
            const base = new THREE.Mesh(GEO.eggBase, [pulpMat, pulpMat, pulpMat, pulpMat, labelMat, pulpMat]);
            base.position.y = 0.038; grp.add(base);
            [-0.08, 0, 0.08].forEach(ex => {
                [-0.04, 0.04].forEach(ez => {
                    const egg = new THREE.Mesh(GEO.eggDome, eggMat);
                    egg.scale.set(1, 1.3, 1); egg.position.set(ex, 0.08, ez); grp.add(egg);
                });
            });
            return grp;
        }
        if (kind === "soap") {
            const sideMat = getCachedMaterial("soapSide", () => new THREE.MeshStandardMaterial({ color: PALETTE.sage, roughness: 0.45 }));
            const bar = new THREE.Mesh(GEO.boxSoap, [sideMat, sideMat, labelMat, sideMat, labelMat, sideMat]);
            bar.position.y = 0.045; grp.add(bar);
            return grp;
        }
        if (kind === "boxFlat") {
            const sideMat = getCachedMaterial("flatBoxSide", () => new THREE.MeshStandardMaterial({ color: 0xfff5d6, roughness: 0.35 }));
            const box = new THREE.Mesh(GEO.boxFlat, [sideMat, sideMat, labelMat, sideMat, labelMat, sideMat]);
            box.position.y = 0.065; grp.add(box);
            return grp;
        }

        const pal = getPackagingPalette(product);
        const sideMat = getCachedMaterial(`side-${pal.top}`, () => new THREE.MeshStandardMaterial({ color: pal.top, roughness: 0.45 }));
        const isTall = kind === "boxTall";
        const box = new THREE.Mesh(isTall ? GEO.boxTall : GEO.boxMed, [sideMat, sideMat, sideMat, sideMat, labelMat, sideMat]);
        box.position.y = isTall ? 0.15 : 0.12;
        grp.add(box);
        return grp;
    }

    function getBottleColor(name) {
        const n = (name || "").toLowerCase();
        if (n.includes("shampoo")) return 0x2563eb;
        if (n.includes("hair oil")) return 0x15803d;
        if (n.includes("face wash")) return 0x0ea5e9;
        if (n.includes("lotion")) return 0xf5ebe0;
        if (n.includes("hand wash")) return 0xe11d48;
        if (n.includes("sanitizer")) return 0x10b981;
        if (n.includes("dishwash")) return 0xf59e0b;
        if (n.includes("floor")) return 0x0d9488;
        if (n.includes("glass")) return 0x0284c7;
        return 0x1e40af;
    }

    function getSpiceOrSnackColor(name) {
        const n = (name || "").toLowerCase();
        if (n.includes("turmeric")) return 0xe09f1f;
        if (n.includes("chilli") || n.includes("ketchup") || n.includes("jam")) return 0xb8251e;
        if (n.includes("coriander")) return 0x8f7a3e;
        if (n.includes("garam") || n.includes("coffee") || n.includes("bournvita") || n.includes("chocolate")) return 0x6b3e26;
        if (n.includes("chips")) return 0xe87532;
        if (n.includes("noodles")) return 0xf4b942;
        if (n.includes("honey") || n.includes("peanut")) return 0xd99b32;
        return 0xd97706;
    }

    function createProduceCrateGroup(product, zoneType) {
        const grp = new THREE.Group();
        grp.userData.product = product;
        const crateMat = getCachedMaterial("crateWood", () => new THREE.MeshStandardMaterial({ color: PALETTE.lightWood, roughness: 0.78 }));

        const base = new THREE.Mesh(GEO.crateBase, crateMat); base.position.y = 0.02; grp.add(base);
        const front = new THREE.Mesh(GEO.crateLong, crateMat); front.position.set(0, 0.075, 0.305); grp.add(front);
        const back = new THREE.Mesh(GEO.crateLong, crateMat); back.position.set(0, 0.075, -0.305); grp.add(back);
        [-0.405, 0.405].forEach(wx => {
            const side = new THREE.Mesh(GEO.crateSide, crateMat); side.position.set(wx, 0.075, 0); grp.add(side);
        });

        addProduceItemsToCrate(grp, product.name, zoneType);
        return grp;
    }

    function addProduceItemsToCrate(grp, name, zoneType) {
        const n = (name || "").toLowerCase();
        const coords = [
            [-0.24, 0.11, -0.14], [-0.08, 0.11, -0.14], [0.08, 0.11, -0.14], [0.24, 0.11, -0.14],
            [-0.20, 0.11, 0.12], [0, 0.11, 0.12], [0.20, 0.11, 0.12],
            [-0.10, 0.19, 0], [0.10, 0.19, 0]
        ];

        if (n.includes("watermelon")) {
            const mat = getCachedMaterial("melonMat", () => new THREE.MeshStandardMaterial({ color: 0x1e6b34, roughness: 0.45 }));
            [-0.19, 0.19].forEach(mx => {
                const melon = new THREE.Mesh(GEO.melonProd, mat); melon.scale.set(1, 0.9, 1.32); melon.position.set(mx, 0.17, 0); grp.add(melon);
            });
            return;
        }
        if (n.includes("banana")) {
            const mat = getCachedMaterial("banMat", () => new THREE.MeshStandardMaterial({ color: 0xf4cf37, roughness: 0.4 }));
            [-0.20, 0.16].forEach(bx => {
                for (let b = 0; b < 3; b++) {
                    const finger = new THREE.Mesh(GEO.bananaTorus, mat);
                    finger.position.set(bx, 0.12 + b * 0.025, -0.05 + b * 0.05); finger.rotation.set(0.5, 0.4, 0.2); grp.add(finger);
                }
            });
            return;
        }
        if (n.includes("carrot")) {
            const carMat = getCachedMaterial("carMat", () => new THREE.MeshStandardMaterial({ color: 0xe6681c, roughness: 0.5 }));
            const leafMat = getCachedMaterial("leafMat", () => new THREE.MeshStandardMaterial({ color: 0x2e8540, roughness: 0.6 }));
            for (let i = 0; i < 6; i++) {
                const cx = -0.26 + i * 0.105;
                const cone = new THREE.Mesh(GEO.carrotCone, carMat); cone.rotation.x = Math.PI * 0.45; cone.position.set(cx, 0.11, (i % 2) * 0.05); grp.add(cone);
                const top = new THREE.Mesh(GEO.carrotTop, leafMat); top.rotation.x = -Math.PI * 0.55; top.position.set(cx, 0.12, -0.11 + (i % 2) * 0.05); grp.add(top);
            }
            return;
        }
        if (n.includes("spinach") || n.includes("beans") || n.includes("chilli")) {
            const col = n.includes("spinach") ? 0x166534 : n.includes("beans") ? 0x3b8c3b : 0x22a83a;
            const mat = getCachedMaterial(`greenVeg-${col}`, () => new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 }));
            for (let i = 0; i < 6; i++) {
                const item = new THREE.Mesh(GEO.vegCyl, mat); item.rotation.z = Math.PI / 2; item.rotation.y = (i % 3) * 0.15;
                item.position.set(0, 0.09 + Math.floor(i / 3) * 0.06, -0.15 + (i % 3) * 0.14); grp.add(item);
            }
            return;
        }
        if (n.includes("grapes")) {
            const gMat = getCachedMaterial("grapeMat", () => new THREE.MeshStandardMaterial({ color: 0x5d2e75, roughness: 0.35 }));
            [-0.18, 0.18].forEach(gx => {
                for (let r = 0; r < 7; r++) {
                    const berry = new THREE.Mesh(GEO.grapeBerry, gMat);
                    berry.position.set(gx + ((r % 3) - 1) * 0.055, 0.11 + (r > 3 ? 0.05 : 0), (Math.floor(r / 3) - 0.5) * 0.1); grp.add(berry);
                }
            });
            return;
        }
        if (n.includes("cabbage") || n.includes("cauliflower")) {
            const isCauli = n.includes("cauliflower");
            const mat = getCachedMaterial(isCauli ? "cauliMat" : "cabMat", () => new THREE.MeshStandardMaterial({ color: isCauli ? 0xf5f2e8 : 0x4b9e46, roughness: 0.65 }));
            [[-0.20, -0.07], [0.20, -0.07], [0, 0.13]].forEach(([cx, cz]) => {
                const head = new THREE.Mesh(GEO.cabbageHead, mat); head.scale.set(1.05, 0.88, 1.05); head.position.set(cx, 0.15, cz); grp.add(head);
            });
            return;
        }

        let color = zoneType === "fruit" ? 0xd93829 : 0xc94a38;
        let rough = 0.35;
        let scale = [1, 0.95, 1];
        let hasStem = false;

        if (n.includes("apple")) { color = 0xc92222; rough = 0.25; hasStem = true; }
        else if (n.includes("orange")) { color = 0xf27d16; rough = 0.45; }
        else if (n.includes("mango")) { color = 0xf5a623; rough = 0.3; scale = [1.2, 0.9, 0.85]; }
        else if (n.includes("pomegranate")) { color = 0xa61c34; rough = 0.35; }
        else if (n.includes("papaya")) { color = 0xe38b29; rough = 0.4; scale = [1.45, 0.85, 0.85]; }
        else if (n.includes("pineapple")) { color = 0xd69a28; rough = 0.7; scale = [0.95, 1.45, 0.95]; hasStem = true; }
        else if (n.includes("guava")) { color = 0x7cb342; rough = 0.4; }
        else if (n.includes("tomato")) { color = 0xd93025; rough = 0.22; hasStem = true; }
        else if (n.includes("potato")) { color = 0xb58958; rough = 0.85; scale = [1.2, 0.82, 0.9]; }
        else if (n.includes("onion")) { color = 0x993d5e; rough = 0.5; }
        else if (n.includes("brinjal")) { color = 0x451a5c; rough = 0.25; scale = [0.9, 1.45, 0.9]; hasStem = true; }

        const itemMat = getCachedMaterial(`prodCol-${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough }));
        const stemMat = getCachedMaterial("stemGreen", () => new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.6 }));

        coords.forEach(([px, py, pz]) => {
            const mesh = new THREE.Mesh(GEO.sphereProd, itemMat);
            mesh.scale.set(scale[0], scale[1], scale[2]);
            mesh.position.set(px, py, pz);
            grp.add(mesh);
            if (hasStem) {
                const stem = new THREE.Mesh(GEO.stemCyl, stemMat); stem.position.set(px, py + 0.08, pz); grp.add(stem);
            }
        });
    }

    // ---------------------------
    // Stage 3: 3D Self-Checkout Station (Scanner, Laser, POS Screen, Shopping Bag)
    // ---------------------------
    function buildSelfCheckoutStation() {
        const counterMat = new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 0.46 });
        const topMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
        const beltMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });

        // Primary Interactive Self-Checkout Counter at X = -5.6, Z = 21.4
        const station = new THREE.Group();
        station.userData.isCheckoutCounter = true;

        const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.88, 3.1), counterMat);
        base.position.y = 0.44;
        base.castShadow = true;
        station.add(base);

        const top = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 3.16), topMat);
        top.position.y = 0.91;
        station.add(top);

        // Conveyor Belt Track
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.03, 2.75), beltMat);
        belt.position.set(0, 0.945, -0.05);
        station.add(belt);

        // Flatbed Glass Barcode Scanner Plate (at local Z = 0)
        scannerGlowMat = new THREE.MeshStandardMaterial({
            color: 0xdbeafe,
            emissive: 0xef4444,
            emissiveIntensity: 0.28,
            roughness: 0.1
        });
        const scannerGlass = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.025, 0.46), scannerGlowMat);
        scannerGlass.position.set(0, 0.955, 0);
        station.add(scannerGlass);

        // Laser Scan Beam Plane (pulses bright red/green during item scan)
        scannerLaserMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.46, 0.24),
            new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide })
        );
        scannerLaserMesh.position.set(0, 1.09, 0);
        station.add(scannerLaserMesh);

        // Upright POS Touchscreen Monitor (facing the customer at +X)
        const posStand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.45, 8),
            new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6 }));
        posStand.position.set(-0.42, 1.15, 0.05);
        station.add(posStand);

        posScreenMat = new THREE.MeshBasicMaterial({ map: createPosScreenCanvas() });
        const posFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.62), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
        posFrame.position.set(-0.42, 1.42, 0.05);
        posFrame.rotation.y = 0.25;
        station.add(posFrame);

        const posFace = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.36), posScreenMat);
        posFace.position.set(-0.388, 1.42, 0.058);
        posFace.rotation.y = Math.PI / 2 + 0.25;
        station.add(posFace);

        // Open Smart Bazaar Shopping Bag at bagging end (local Z = +0.92)
        const bagGroup = new THREE.Group();
        const bagMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.72, side: THREE.DoubleSide });
        const bagBandMat = new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 0.55 });
        const bw = 0.46, bh = 0.40, bd = 0.36;

        const bagBottom = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.02, bd), bagMat);
        bagBottom.position.y = 0.01;
        bagGroup.add(bagBottom);

        const bagF = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.02), bagMat); bagF.position.set(0, bh / 2, bd / 2); bagGroup.add(bagF);
        const bagB = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.02), bagMat); bagB.position.set(0, bh / 2, -bd / 2); bagGroup.add(bagB);
        const bagL = new THREE.Mesh(new THREE.BoxGeometry(0.02, bh, bd), bagMat); bagL.position.set(-bw / 2, bh / 2, 0); bagGroup.add(bagL);
        const bagR = new THREE.Mesh(new THREE.BoxGeometry(0.02, bh, bd), bagMat); bagR.position.set(bw / 2, bh / 2, 0); bagGroup.add(bagR);

        // Forest green Smart Bazaar stripe on shopping bag
        const stripeR = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.11, bd + 0.01), bagBandMat);
        stripeR.position.set(bw / 2, bh * 0.65, 0);
        bagGroup.add(stripeR);

        checkoutBagItems = new THREE.Group();
        checkoutBagItems.position.set(0, 0.04, 0);
        bagGroup.add(checkoutBagItems);

        bagGroup.position.set(0, 0.96, 0.92);
        station.add(bagGroup);

        station.position.set(-5.6, 0, 21.4);
        scene.add(station);
        interactiveGroups.push(station);
        colliders.push({ minX: -6.35, maxX: -4.85, minZ: 19.7, maxZ: 23.1 });

        // Additional decorative checkout lanes alongside
        [-11.5, -1.5].forEach(lx => {
            const c = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 2.8), counterMat);
            c.position.set(lx, 0.45, 21.4);
            scene.add(c);
            const b = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 2.7), beltMat);
            b.position.set(lx, 0.92, 21.4);
            scene.add(b);
            colliders.push({ minX: lx - 0.68, maxX: lx + 0.68, minZ: 19.9, maxZ: 22.9 });
        });

        addHangingSign(-5.6, 4.0, 21.2, 0, null, "SELF-CHECKOUT", "Scan Items  •  Bag  •  Cash / Card / UPI", 7.2, 1.2);
    }

    function createPosScreenCanvas() {
        const canvas = document.createElement("canvas");
        canvas.width = 384;
        canvas.height = 256;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#064E3B";
        ctx.fillRect(0, 0, 384, 52);
        ctx.fillStyle = "#F5F0E6";
        ctx.font = 'bold 22px "Segoe UI", sans-serif';
        ctx.fillText("SMART BAZAAR POS", 18, 34);

        ctx.fillStyle = "#F8FAFC";
        ctx.fillRect(0, 52, 384, 204);

        const items = cartState.items || [];
        const scannedCount = items.filter(i => scannedItemIds.has(i.product.id)).length;
        ctx.fillStyle = "#173D32";
        ctx.font = 'bold 20px "Segoe UI", sans-serif';
        ctx.fillText(`Scanned: ${scannedCount} / ${items.length} products`, 20, 96);

        ctx.fillStyle = "#E87532";
        ctx.font = 'bold 34px "Segoe UI", sans-serif';
        ctx.fillText(`Total: ₹${Number(cartState.total || 0).toFixed(2)}`, 20, 154);

        ctx.fillStyle = "#475569";
        ctx.font = '600 17px "Segoe UI", sans-serif';
        ctx.fillText(items.length === 0 ? "Add items to scan" : (scannedCount >= items.length ? "Ready for Payment" : "Place items on scanner"), 20, 208);

        return canvas;
    }

    function updatePosScreenTexture() {
        if (!posScreenMat) return;
        const canvas = createPosScreenCanvas();
        if (posScreenMat.map) posScreenMat.map.dispose();
        posScreenMat.map = new THREE.CanvasTexture(canvas);
        posScreenMat.map.encoding = THREE.sRGBEncoding;
        posScreenMat.needsUpdate = true;
    }

    function updateBagContentsMesh() {
        if (!checkoutBagItems) return;
        while (checkoutBagItems.children.length > 0) {
            checkoutBagItems.remove(checkoutBagItems.children[0]);
        }
        const items = (cartState.items || []).filter(i => scannedItemIds.has(i.product.id));
        items.slice(0, 8).forEach((item, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2) % 2;
            const layer = Math.floor(idx / 4);
            const box = new THREE.Mesh(
                new THREE.BoxGeometry(0.14, 0.15, 0.12),
                getCachedMaterial(`lbl-${item.product.id}`, () =>
                    new THREE.MeshStandardMaterial({ map: getProductTexture(item.product), roughness: 0.4 })
                )
            );
            box.position.set(-0.09 + col * 0.18, 0.08 + layer * 0.15, -0.07 + row * 0.14);
            checkoutBagItems.add(box);
        });
    }

    window.enterSelfCheckoutMode = function () {
        if (isPointerLocked) document.exitPointerLock?.();
        toggleCartDrawer(false);
        selectShoppingTrolley(false);

        inCheckoutMode = true;
        // Position camera beside the self-checkout counter looking squarely at scanner, POS, and bag
        const camX = -3.45;
        const camZ = 20.5;
        const lookX = -5.6;
        const lookZ = 21.45;
        const yaw = Math.atan2(-(lookX - camX), -(lookZ - camZ));

        teleportAnim = {
            t: 0,
            sx: player.x,
            sz: player.z,
            syaw: player.yaw,
            spitch: player.pitch,
            tx: camX,
            tz: camZ,
            tyaw: yaw,
            tpitch: -0.24
        };

        document.getElementById("checkoutStationPanel").style.display = "flex";
        document.getElementById("kioskControls").classList.add("hidden-pad");
        updateCheckoutStationUI();
        updateBagContentsMesh();
        updatePosScreenTexture();
    };

    window.exitSelfCheckoutMode = function () {
        inCheckoutMode = false;
        document.getElementById("checkoutStationPanel").style.display = "none";
        document.getElementById("kioskControls").classList.remove("hidden-pad");
    };

    function updateCheckoutStationUI() {
        const panel = document.getElementById("checkoutStationPanel");
        if (!panel) return;

        const items = cartState.items || [];
        const listEl = document.getElementById("stationItemsList");
        const scanNextBtn = document.getElementById("scanNextBtn");
        const scanAllBtn = document.getElementById("scanAllBtn");
        const payBtn = document.getElementById("completePaymentBtn");
        const progressText = document.getElementById("stationProgressText");

        document.getElementById("stationSubtotal").textContent = `₹${Number(cartState.subtotal || 0).toFixed(2)}`;
        document.getElementById("stationTax").textContent = `₹${Number(cartState.tax || 0).toFixed(2)}`;
        document.getElementById("stationTotal").textContent = `₹${Number(cartState.total || 0).toFixed(2)}`;

        if (items.length === 0) {
            listEl.innerHTML = `<div class="empty-cart-state"><p>Your trolley is empty.</p><span>Pick up products from the aisles before scanning.</span></div>`;
            scanNextBtn.disabled = true;
            scanAllBtn.disabled = true;
            payBtn.disabled = true;
            progressText.textContent = "Add items to your trolley first";
            return;
        }

        const scannedCount = items.filter(i => scannedItemIds.has(i.product.id)).length;
        const allScanned = scannedCount >= items.length;

        progressText.textContent = allScanned
            ? `All ${items.length} products scanned & bagged! Ready to pay.`
            : `${scannedCount} of ${items.length} products scanned — place items on scanner`;

        scanNextBtn.disabled = allScanned || scanQueueRunning;
        scanAllBtn.disabled = allScanned || scanQueueRunning;
        payBtn.disabled = !allScanned || scanQueueRunning;
        payBtn.textContent = `💳 Pay ₹${Number(cartState.total || 0).toFixed(2)} & Get Receipt`;

        listEl.innerHTML = "";
        items.forEach(item => {
            const p = item.product;
            const isScanned = scannedItemIds.has(p.id);
            const row = document.createElement("div");
            row.className = `station-item-row ${isScanned ? "scanned" : ""}`;
            row.innerHTML = `
                <div class="station-item-main">
                    <img class="station-item-img"
                         src="${getProductImageSrc(p)}"
                         alt="${escapeHtml(p.name)}"
                         onerror="this.onerror=null;this.src='${DEFAULT_PRODUCT_IMAGE_URL}';">
                    <div>
                        <strong style="font-size:13px;color:#064E3B;">${escapeHtml(p.name)} × ${item.quantity}</strong>
                        <div style="font-size:11.5px;color:#5A7064;">₹${Number(item.lineTotal).toFixed(2)}</div>
                    </div>
                </div>
                <span class="station-item-pill">${isScanned ? "✓ Bagged" : "In Trolley"}</span>
            `;
            listEl.appendChild(row);
        });
    }

    function animateItemAcrossScanner(cartItem) {
        return new Promise(resolve => {
            const loc = productLocationMap.get(cartItem.product.id);
            const kind = loc ? loc.kind : "boxMed";
            const mesh = createSculptedProduct(cartItem.product, kind);

            // World coords of the self-checkout counter at (-5.6, 0.98, 21.4)
            const pStart = new THREE.Vector3(-5.6, 0.99, 20.35);
            const pScan = new THREE.Vector3(-5.6, 0.99, 21.40);
            const pBag = new THREE.Vector3(-5.6, 1.18, 22.32);

            mesh.position.copy(pStart);
            scene.add(mesh);

            scanAnimations.push({
                mesh,
                pStart,
                pScan,
                pBag,
                t: 0,
                duration: 0.85,
                beepPlayed: false,
                product: cartItem.product,
                resolve
            });
        });
    }

    function updateScanAnimations(dt) {
        let laserActive = false;

        for (let i = scanAnimations.length - 1; i >= 0; i--) {
            const anim = scanAnimations[i];
            anim.t += dt / anim.duration;

            if (anim.t < 0.42) {
                const u = anim.t / 0.42;
                anim.mesh.position.lerpVectors(anim.pStart, anim.pScan, u);
            } else if (anim.t < 0.62) {
                anim.mesh.position.copy(anim.pScan);
                laserActive = true;
                if (!anim.beepPlayed) {
                    anim.beepPlayed = true;
                    playBeep();
                }
            } else if (anim.t < 1.0) {
                const u = (anim.t - 0.62) / 0.38;
                anim.mesh.position.lerpVectors(anim.pScan, anim.pBag, u);
                anim.mesh.position.y += Math.sin(u * Math.PI) * 0.25;
                anim.mesh.scale.setScalar(1 - u * 0.35);
            } else {
                scene.remove(anim.mesh);
                scannedItemIds.add(anim.product.id);
                updateBagContentsMesh();
                updatePosScreenTexture();
                updateCheckoutStationUI();
                scanAnimations.splice(i, 1);
                anim.resolve();
            }
        }

        if (scannerLaserMesh && scannerGlowMat) {
            scannerLaserMesh.material.opacity = laserActive ? 0.72 : 0.0;
            scannerGlowMat.emissive.setHex(laserActive ? 0x22c55e : 0xef4444);
            scannerGlowMat.emissiveIntensity = laserActive ? 0.85 : 0.22;
        }
    }

    window.scanNextTrolleyItem = async function () {
        if (scanQueueRunning) return;
        const next = (cartState.items || []).find(i => !scannedItemIds.has(i.product.id));
        if (!next) return;

        scanQueueRunning = true;
        updateCheckoutStationUI();
        await animateItemAcrossScanner(next);
        scanQueueRunning = false;
        updateCheckoutStationUI();
    };

    window.scanAllTrolleyItems = async function () {
        if (scanQueueRunning) return;
        scanQueueRunning = true;
        updateCheckoutStationUI();

        const remaining = (cartState.items || []).filter(i => !scannedItemIds.has(i.product.id));
        for (const item of remaining) {
            await animateItemAcrossScanner(item);
        }

        scanQueueRunning = false;
        updateCheckoutStationUI();
        showToast("All items scanned and placed in your Smart Bazaar bag!", "success");
    };

    // ---------------------------
    // Stage 4: Real Payment Backend & Official Receipt
    // ---------------------------
    window.completeVirtualPayment = async function () {
        const paymentMethod = document.getElementById("stationPaymentMethod").value;
        const overlay = document.getElementById("paymentStatusOverlay");
        const spinner = document.getElementById("paymentSpinnerIcon");
        const title = document.getElementById("paymentStatusTitle");
        const sub = document.getElementById("paymentStatusSubtitle");

        overlay.style.display = "flex";
        spinner.className = "payment-spinner";
        title.textContent = "Processing Payment...";
        sub.textContent = `Completing ${paymentMethod} transaction with Smart Bazaar backend...`;

        try {
            const response = await fetch(`/api/payment/checkout?paymentMethod=${encodeURIComponent(paymentMethod)}`, {
                method: "POST"
            });

            if (!response.ok) {
                const msg = await response.text();
                overlay.style.display = "none";
                showToast(msg || "Payment failed.", "error");
                return;
            }

            const transactionId = await response.text();
            spinner.className = "payment-spinner done";
            title.textContent = "Payment Successful!";
            sub.textContent = `Transaction #${transactionId} confirmed. Opening receipt...`;

            const successAudio = document.getElementById("successSound");
            if (successAudio) {
                successAudio.currentTime = 0;
                successAudio.play().catch(() => {});
            }

            setTimeout(() => {
                window.location.href = `/receipt/${transactionId}`;
            }, 1300);
        } catch (err) {
            console.error(err);
            overlay.style.display = "none";
            showToast("Checkout failed. Please try again.", "error");
        }
    };

    // ---------------------------
    // Stage 2: Search & Locate Products in 3D
    // ---------------------------
    function bindSearchBar() {
        const input = document.getElementById("storeSearchInput");
        const clearBtn = document.getElementById("storeSearchClearBtn");
        const popover = document.getElementById("searchResultsPopover");
        if (!input || !popover) return;

        input.addEventListener("input", () => {
            const q = input.value.trim();
            clearBtn.style.display = q ? "block" : "none";
            clearTimeout(searchDebounceTimer);
            if (q.length < 2) {
                popover.style.display = "none";
                return;
            }
            searchDebounceTimer = setTimeout(() => runStoreSearch(q), 200);
        });

        document.addEventListener("click", (e) => {
            if (!e.target.closest(".topbar-search-wrap")) {
                popover.style.display = "none";
            }
        });
    }

    async function runStoreSearch(query) {
        const popover = document.getElementById("searchResultsPopover");
        try {
            const res = await fetch(`/api/products/search?name=${encodeURIComponent(query)}`);
            if (!res.ok) return;
            const results = await res.json();

            if (!results || results.length === 0) {
                popover.innerHTML = `<div style="padding:10px;font-size:12.5px;color:#5A7064;">No products found for "${escapeHtml(query)}"</div>`;
                popover.style.display = "block";
                return;
            }

            popover.innerHTML = "";
            results.slice(0, 8).forEach(prod => {
                const row = document.createElement("div");
                row.className = "search-result-item";
                const loc = productLocationMap.get(prod.id);
                const locLabel = loc && ZONES[loc.zoneKey] ? ZONES[loc.zoneKey].label : prod.category;

                row.innerHTML = `
                    <div class="search-result-left">
                        <img class="search-result-img"
                             src="${getProductImageSrc(prod)}"
                             alt="${escapeHtml(prod.name)}"
                             onerror="this.onerror=null;this.src='${DEFAULT_PRODUCT_IMAGE_URL}';">
                        <div class="search-result-info">
                            <strong>${escapeHtml(prod.name)}</strong>
                            <span>₹${Number(prod.price).toFixed(2)} • ${escapeHtml(locLabel)}</span>
                        </div>
                    </div>
                    <button type="button" class="search-locate-btn">${loc ? "Locate →" : "View →"}</button>
                `;
                row.onclick = () => {
                    popover.style.display = "none";
                    locateProductInStore(prod);
                };
                popover.appendChild(row);
            });
            popover.style.display = "block";
        } catch (err) {
            console.error("Search failed:", err);
        }
    }

    window.clearStoreSearch = function () {
        const input = document.getElementById("storeSearchInput");
        const clearBtn = document.getElementById("storeSearchClearBtn");
        const popover = document.getElementById("searchResultsPopover");
        if (input) input.value = "";
        if (clearBtn) clearBtn.style.display = "none";
        if (popover) popover.style.display = "none";
    };

    function locateProductInStore(product) {
        if (inCheckoutMode) exitSelfCheckoutMode();
        selectShoppingTrolley(false);

        const loc = productLocationMap.get(product.id);
        if (!loc) {
            openProductModal(product);
            return;
        }

        // Stand directly in front of that shelf facing the product
        const standX = loc.x + loc.normalX * 1.9;
        const standZ = loc.z;
        const yaw = loc.normalX > 0 ? Math.PI / 2 : -Math.PI / 2;

        teleportAnim = {
            t: 0,
            sx: player.x,
            sz: player.z,
            syaw: player.yaw,
            spitch: player.pitch,
            tx: standX,
            tz: standZ,
            tyaw: yaw,
            tpitch: -0.06
        };

        highlightedTargetGroup = loc.group;
        highlightUntil = performance.now() + 4000;
        const label = ZONES[loc.zoneKey] ? ZONES[loc.zoneKey].label : "aisle";
        showToast(`Located ${product.name} in ${label}. Click it to add to trolley!`, "success");
    }

    // ---------------------------
    // Navigation, Controls & Collision
    // ---------------------------
    function bindControls() {
        window.addEventListener("keydown", (e) => {
            if (document.activeElement && document.activeElement.tagName === "INPUT") return;
            if (e.key === "Escape") {
                closeProductModal();
                toggleCartDrawer(false);
                return;
            }
            if (isModalOpen()) return;
            keysDown.add(e.key.toLowerCase());
        });

        window.addEventListener("keyup", (e) => {
            keysDown.delete(e.key.toLowerCase());
        });

        const dom = renderer.domElement;

        dom.addEventListener("pointerdown", (e) => {
            if (isModalOpen()) return;
            isDraggingLook = true;
            pointerMovedDistance = 0;
            lastPointerPos = { x: e.clientX, y: e.clientY };
            updateMouseNdc(e.clientX, e.clientY);
        });

        window.addEventListener("pointermove", (e) => {
            if (isPointerLocked && document.pointerLockElement === dom) {
                player.yaw -= e.movementX * 0.0022;
                player.pitch = clamp(player.pitch - e.movementY * 0.0022, -0.85, 0.75);
                lastMouseNdc.set(0, 0);
                return;
            }

            updateMouseNdc(e.clientX, e.clientY);

            if (!isDraggingLook) return;
            const dx = e.clientX - lastPointerPos.x;
            const dy = e.clientY - lastPointerPos.y;
            pointerMovedDistance += Math.hypot(dx, dy);
            lastPointerPos = { x: e.clientX, y: e.clientY };

            if (pointerMovedDistance > 5) {
                player.yaw += dx * 0.0042;
                player.pitch = clamp(player.pitch + dy * 0.0036, -0.85, 0.75);
                teleportAnim = null;
            }
        });

        window.addEventListener("pointerup", (e) => {
            if (!isDraggingLook) return;
            isDraggingLook = false;

            if (pointerMovedDistance < 7 && !isModalOpen()) {
                if (isPointerLocked && document.pointerLockElement === dom) {
                    inspectCenterOrPointer(true);
                } else {
                    updateMouseNdc(e.clientX, e.clientY);
                    inspectCenterOrPointer(false);
                }
            }
        });

        document.addEventListener("pointerlockchange", () => {
            isPointerLocked = document.pointerLockElement === dom;
            const btn = document.getElementById("pointerLockBtn");
            if (btn) {
                btn.classList.toggle("active", isPointerLocked);
                btn.textContent = isPointerLocked ? "🔒 Unlock" : "🎯 FPS";
            }
        });

        document.querySelectorAll("[data-move]").forEach(btn => {
            const dir = btn.dataset.move;
            const setDir = (active) => {
                touchMoveState[dir] = active;
                btn.classList.toggle("pressed", active);
                if (active) teleportAnim = null;
            };
            btn.addEventListener("pointerdown", (e) => { e.preventDefault(); setDir(true); });
            btn.addEventListener("pointerup", () => setDir(false));
            btn.addEventListener("pointerleave", () => setDir(false));
            btn.addEventListener("pointercancel", () => setDir(false));
        });

        document.querySelectorAll("[data-look]").forEach(btn => {
            const dir = btn.dataset.look;
            const setDir = (active) => {
                touchLookState[dir] = active;
                btn.classList.toggle("pressed", active);
                if (active) teleportAnim = null;
            };
            btn.addEventListener("pointerdown", (e) => { e.preventDefault(); setDir(true); });
            btn.addEventListener("pointerup", () => setDir(false));
            btn.addEventListener("pointerleave", () => setDir(false));
            btn.addEventListener("pointercancel", () => setDir(false));
        });
    }

    function updateMouseNdc(clientX, clientY) {
        lastMouseNdc.x = (clientX / window.innerWidth) * 2 - 1;
        lastMouseNdc.y = -(clientY / window.innerHeight) * 2 + 1;
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function isBlocked(nx, nz) {
        for (const box of colliders) {
            if (
                nx + player.radius > box.minX &&
                nx - player.radius < box.maxX &&
                nz + player.radius > box.minZ &&
                nz - player.radius < box.maxZ
            ) {
                return true;
            }
        }
        return false;
    }

    function movePlayer(dx, dz) {
        let moved = false;
        if (!isBlocked(player.x + dx, player.z)) { player.x += dx; moved = true; }
        if (!isBlocked(player.x, player.z + dz)) { player.z += dz; moved = true; }
        return moved;
    }

    function updateNavigation(dt) {
        let walking = false;

        if (teleportAnim) {
            teleportAnim.t = Math.min(1, teleportAnim.t + dt * 2.5);
            const ease = 1 - Math.pow(1 - teleportAnim.t, 3);
            player.x = teleportAnim.sx + (teleportAnim.tx - teleportAnim.sx) * ease;
            player.z = teleportAnim.sz + (teleportAnim.tz - teleportAnim.sz) * ease;
            player.yaw = lerpAngle(teleportAnim.syaw, teleportAnim.tyaw, ease);
            player.pitch = teleportAnim.spitch + (teleportAnim.tpitch - teleportAnim.spitch) * ease;
            if (teleportAnim.t >= 1) teleportAnim = null;
        } else if (!isModalOpen() && !inCheckoutMode) {
            let forwardInput = 0;
            let strafeInput = 0;

            if (keysDown.has("w") || keysDown.has("arrowup") || touchMoveState.forward) forwardInput += 1;
            if (keysDown.has("s") || keysDown.has("arrowdown") || touchMoveState.backward) forwardInput -= 1;
            if (keysDown.has("a") || keysDown.has("arrowleft") || touchMoveState.left) strafeInput -= 1;
            if (keysDown.has("d") || keysDown.has("arrowright") || touchMoveState.right) strafeInput += 1;

            if (forwardInput !== 0 || strafeInput !== 0) {
                const len = Math.hypot(forwardInput, strafeInput);
                forwardInput /= len;
                strafeInput /= len;

                const sinY = Math.sin(player.yaw);
                const cosY = Math.cos(player.yaw);
                walking = movePlayer(
                    (-sinY * forwardInput + cosY * strafeInput) * player.moveSpeed * dt,
                    (-cosY * forwardInput - sinY * strafeInput) * player.moveSpeed * dt
                );
            }

            if (touchLookState.left || keysDown.has("q")) player.yaw += player.turnSpeed * dt;
            if (touchLookState.right || keysDown.has("e")) player.yaw -= player.turnSpeed * dt;
            if (touchLookState.up) player.pitch = clamp(player.pitch + 1.1 * dt, -0.85, 0.75);
            if (touchLookState.down) player.pitch = clamp(player.pitch - 1.1 * dt, -0.85, 0.75);
        }

        if (fpTrolley && fpTrolley.visible) {
            if (walking) {
                player.walkPhase += dt * 10;
                fpTrolley.position.y = -0.78 + Math.sin(player.walkPhase) * 0.008;
            } else {
                fpTrolley.position.y += (-0.78 - fpTrolley.position.y) * 0.15;
            }
        }

        camera.position.set(player.x, player.y, player.z);
        camera.rotation.y = player.yaw;
        camera.rotation.x = player.pitch;

        updateCurrentZoneHUD();
    }

    function lerpAngle(a, b, t) {
        let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        return a + diff * t;
    }

    function updateCurrentZoneHUD() {
        let zoneKey = "entrance";
        if (inCheckoutMode) zoneKey = "checkout";
        else if (player.z > 16.5) zoneKey = "entrance";
        else if (player.x < -12.5) zoneKey = "aisle1";
        else if (player.x < -7.9) zoneKey = "aisle2";
        else if (player.x < -3.3) zoneKey = "aisle3";
        else if (player.x < 1.3) zoneKey = "aisle4";
        else if (player.x < 5.9) zoneKey = "aisle5";
        else if (player.x < 10.8) zoneKey = "aisle6";
        else zoneKey = "aisle7";

        const labelEl = document.getElementById("currentZoneLabel");
        if (labelEl) {
            labelEl.textContent = inCheckoutMode ? "Self-Checkout Counter" : (ZONES[zoneKey]?.label || "Smart Bazaar");
        }
        document.querySelectorAll(".aisle-chip").forEach(chip => {
            chip.classList.toggle("active", chip.dataset.zone === zoneKey);
        });
    }

    window.teleportToZone = function (zoneKey) {
        if (inCheckoutMode) exitSelfCheckoutMode();
        if (zoneKey !== "entrance") selectShoppingTrolley(false);

        const z = ZONES[zoneKey];
        if (!z) return;
        teleportAnim = {
            t: 0,
            sx: player.x,
            sz: player.z,
            syaw: player.yaw,
            spitch: player.pitch,
            tx: z.x,
            tz: z.z,
            tyaw: z.yaw,
            tpitch: z.pitch
        };
    };

    window.togglePointerLock = function () {
        if (!renderer) return;
        if (isPointerLocked) document.exitPointerLock();
        else renderer.domElement.requestPointerLock?.();
    };

    window.toggleTouchControls = function () {
        const pad = document.getElementById("kioskControls");
        if (pad) pad.classList.toggle("hidden-pad");
    };

    // ---------------------------
    // Raycasting & Interactions
    // ---------------------------
    function getHitInteractiveObject(useCenter) {
        if (!raycaster || !camera) return null;
        const coords = useCenter ? new THREE.Vector2(0, 0) : lastMouseNdc;
        raycaster.setFromCamera(coords, camera);
        const hits = raycaster.intersectObjects(interactiveGroups, true);
        if (!hits || hits.length === 0) return null;

        let obj = hits[0].object;
        while (obj && !obj.userData.product && !obj.userData.isTrolleySelector && !obj.userData.isCheckoutCounter) {
            obj = obj.parent;
        }
        return obj || null;
    }

    function updateHoverHighlight(now) {
        if (highlightedTargetGroup && now < highlightUntil) {
            const pulse = 1.12 + Math.sin(now * 0.012) * 0.08;
            highlightedTargetGroup.scale.set(pulse, pulse, pulse);
        } else if (highlightedTargetGroup) {
            highlightedTargetGroup.scale.set(1, 1, 1);
            highlightedTargetGroup = null;
        }

        if (now - lastRaycastTime < 65) return;
        lastRaycastTime = now;

        if (isModalOpen() || inCheckoutMode) {
            setPeekTarget(null);
            return;
        }

        const hit = getHitInteractiveObject(isPointerLocked);
        if (hoveredGroup !== hit) {
            if (hoveredGroup && hoveredGroup !== highlightedTargetGroup) {
                hoveredGroup.scale.set(1, 1, 1);
            }
            hoveredGroup = hit;
            if (hoveredGroup && hoveredGroup.userData.product) {
                hoveredGroup.scale.set(1.08, 1.08, 1.08);
            }
        }

        if (hoveredGroup && hoveredGroup.userData.isTrolleySelector) {
            setPeekCustom("Shopping Trolley", "Click to Start");
        } else if (hoveredGroup && hoveredGroup.userData.isCheckoutCounter) {
            setPeekCustom("Self-Checkout Counter", "Click to Scan");
        } else {
            setPeekTarget(hoveredGroup ? hoveredGroup.userData.product : null);
        }
    }

    function setPeekCustom(title, actionText) {
        const pill = document.getElementById("targetPeekPill");
        const crosshair = document.getElementById("storeCrosshair");
        if (!pill || !crosshair) return;
        document.getElementById("targetPeekName").textContent = title;
        document.getElementById("targetPeekPrice").textContent = "";
        pill.querySelector(".peek-action").textContent = actionText;
        pill.style.display = "flex";
        crosshair.classList.add("targeting");
    }

    function setPeekTarget(product) {
        const pill = document.getElementById("targetPeekPill");
        const crosshair = document.getElementById("storeCrosshair");
        if (!pill || !crosshair) return;

        if (!product) {
            pill.style.display = "none";
            crosshair.classList.remove("targeting");
            return;
        }

        document.getElementById("targetPeekName").textContent = product.name;
        document.getElementById("targetPeekPrice").textContent = `₹${Number(product.price).toFixed(2)}`;
        pill.querySelector(".peek-action").textContent = "Click / Tap";
        pill.style.display = "flex";
        crosshair.classList.add("targeting");
    }

    function inspectCenterOrPointer(useCenter) {
        const hit = getHitInteractiveObject(useCenter);
        if (!hit) return;

        if (hit.userData.isTrolleySelector) {
            selectShoppingTrolley(true);
            return;
        }
        if (hit.userData.isCheckoutCounter) {
            enterSelfCheckoutMode();
            return;
        }
        if (hit.userData.product) {
            openProductModal(hit.userData.product, hit, hit.userData.productKind);
        }
    }

    window.inspectCurrentTarget = function () {
        const hit = getHitInteractiveObject(true) || hoveredGroup;
        if (hit) {
            if (hit.userData.isTrolleySelector) { selectShoppingTrolley(true); return; }
            if (hit.userData.isCheckoutCounter) { enterSelfCheckoutMode(); return; }
            if (hit.userData.product) { openProductModal(hit.userData.product, hit, hit.userData.productKind); return; }
        }
        showToast("Aim at or tap any product, trolley, or checkout counter.", "warning");
    };

    // ---------------------------
    // Animation Loop
    // ---------------------------
    function animate() {
        requestAnimationFrame(animate);
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
        lastFrameTime = now;

        updateNavigation(dt);
        updatePickupAnimations(dt);
        updateScanAnimations(dt);
        updateHoverHighlight(now);
        renderer.render(scene, camera);
    }

    // ---------------------------
    // Product Info Modal
    // ---------------------------
    function isModalOpen() {
        const backdrop = document.getElementById("productModalBackdrop");
        return backdrop && backdrop.style.display !== "none";
    }

    window.openProductModal = async function (product, sourceGroup = null, kind = "boxMed") {
        if (isPointerLocked) document.exitPointerLock?.();

        let liveProduct = product;
        try {
            const res = await fetch(`/api/products/${product.id}`);
            if (res.ok) {
                liveProduct = await res.json();
                productsById.set(liveProduct.id, liveProduct);
            }
        } catch (e) {}

        selectedModalProduct = liveProduct;
        selectedSourceGroup = sourceGroup || (productLocationMap.get(liveProduct.id)?.group || null);
        selectedSourceKind = kind || (productLocationMap.get(liveProduct.id)?.kind || "boxMed");
        modalQty = 1;

        const imgEl = document.getElementById("modalProductImg");
        imgEl.onerror = () => {
            imgEl.onerror = null;
            imgEl.src = getGeneratedProductDataUrl(liveProduct);
        };
        imgEl.src = getProductImageSrc(liveProduct);

        document.getElementById("modalProductCategory").textContent = liveProduct.category || "Grocery";
        document.getElementById("modalProductBarcode").textContent = liveProduct.barcode || liveProduct.id;
        document.getElementById("modalProductName").textContent = liveProduct.name;
        document.getElementById("modalProductPrice").textContent = `₹${Number(liveProduct.price).toFixed(2)}`;
        document.getElementById("modalProductUnit").textContent = getProductDisplayUnit(liveProduct);

        const inCartQty = getCartQtyForProduct(liveProduct.id);
        const remainingStock = Math.max(0, liveProduct.stockQty - inCartQty);

        const stockEl = document.getElementById("modalProductStock");
        const addBtn = document.getElementById("modalAddToCartBtn");
        const qtyValue = document.getElementById("modalQtyValue");
        const incBtn = document.getElementById("modalQtyInc");
        const decBtn = document.getElementById("modalQtyDec");

        if (liveProduct.stockQty <= 0) {
            stockEl.className = "stock-badge out-of-stock";
            stockEl.textContent = "Out of Stock";
            addBtn.disabled = true;
            addBtn.textContent = "Out of Stock";
            qtyValue.textContent = "0";
            incBtn.disabled = true;
            decBtn.disabled = true;
        } else if (remainingStock <= 0) {
            stockEl.className = "stock-badge low-stock";
            stockEl.textContent = `Max stock already in trolley (${liveProduct.stockQty} total)`;
            addBtn.disabled = true;
            addBtn.textContent = "Max Stock in Trolley";
            qtyValue.textContent = "0";
            incBtn.disabled = true;
            decBtn.disabled = true;
        } else {
            stockEl.className = liveProduct.stockQty <= 5 ? "stock-badge low-stock" : "stock-badge in-stock";
            stockEl.textContent = liveProduct.stockQty <= 5
                ? `Low Stock (${liveProduct.stockQty} left)`
                : `In Stock (${liveProduct.stockQty} available)`;
            addBtn.disabled = false;
            addBtn.textContent = "🛒 Pick Up & Add to Trolley";
            qtyValue.textContent = String(modalQty);
            incBtn.disabled = modalQty >= remainingStock;
            decBtn.disabled = modalQty <= 1;
        }

        document.getElementById("productModalBackdrop").style.display = "flex";
    };

    window.closeProductModal = function () {
        const backdrop = document.getElementById("productModalBackdrop");
        if (backdrop) backdrop.style.display = "none";
        selectedModalProduct = null;
    };

    window.handleModalBackdropClick = function (e) {
        if (e.target && e.target.id === "productModalBackdrop") closeProductModal();
    };

    window.changeModalQty = function (delta) {
        if (!selectedModalProduct) return;
        const remaining = Math.max(0, selectedModalProduct.stockQty - getCartQtyForProduct(selectedModalProduct.id));
        if (remaining <= 0) return;

        modalQty = clamp(modalQty + delta, 1, remaining);
        document.getElementById("modalQtyValue").textContent = String(modalQty);
        document.getElementById("modalQtyDec").disabled = modalQty <= 1;
        document.getElementById("modalQtyInc").disabled = modalQty >= remaining;
    };

    window.addSelectedProductToCart = async function () {
        if (!selectedModalProduct) return;
        selectShoppingTrolley(false);

        const productToPick = selectedModalProduct;
        const srcGroup = selectedSourceGroup;
        const srcKind = selectedSourceKind;

        const btn = document.getElementById("modalAddToCartBtn");
        btn.disabled = true;
        btn.textContent = "Adding...";

        try {
            const res = await fetch(`/api/cart/add/${productToPick.id}?qty=${modalQty}`, { method: "POST" });
            if (!res.ok) {
                const msg = await res.text();
                showToast(msg || "Could not add product to trolley.", "error");
                return;
            }

            playBeep();
            showToast(`${productToPick.name} (×${modalQty}) placed in trolley.`, "success");
            closeProductModal();
            animatePickupToTrolley(productToPick, srcGroup, srcKind);
            await refreshCartState();
        } catch (err) {
            console.error(err);
            showToast("Unable to add product to trolley.", "error");
        } finally {
            btn.disabled = false;
            btn.textContent = "🛒 Pick Up & Add to Trolley";
        }
    };

    function getCartQtyForProduct(productId) {
        const found = (cartState.items || []).find(i => i.product && i.product.id === productId);
        return found ? found.quantity : 0;
    }

    // ---------------------------
    // Floating Cart Drawer
    // ---------------------------
    window.toggleCartDrawer = function (forceOpen) {
        const drawer = document.getElementById("cartDrawer");
        if (!drawer) return;
        if (typeof forceOpen === "boolean") drawer.classList.toggle("open", forceOpen);
        else drawer.classList.toggle("open");
    };

    function updateCartUI() {
        const items = cartState.items || [];
        const totalCount = cartState.itemCount != null
            ? cartState.itemCount
            : items.reduce((sum, it) => sum + it.quantity, 0);

        const subtotal = Number(cartState.subtotal || 0).toFixed(2);
        const tax = Number(cartState.tax || 0).toFixed(2);
        const total = Number(cartState.total || 0).toFixed(2);

        const hudCount = document.getElementById("hudCartCount");
        const hudTotal = document.getElementById("hudCartTotal");
        const fbCount = document.getElementById("fallbackCartCount");
        if (hudCount) hudCount.textContent = String(totalCount);
        if (hudTotal) hudTotal.textContent = `₹${total}`;
        if (fbCount) fbCount.textContent = String(totalCount);

        document.getElementById("drawerItemSummary").textContent = `${totalCount} ${totalCount === 1 ? "item" : "items"} in trolley`;
        document.getElementById("drawerSubtotal").textContent = `₹${subtotal}`;
        document.getElementById("drawerTax").textContent = `₹${tax}`;
        document.getElementById("drawerTotal").textContent = `₹${total}`;

        const listEl = document.getElementById("drawerCartItems");
        if (!items.length) {
            listEl.innerHTML = `<div class="empty-cart-state"><div class="empty-cart-icon">🛒</div><p>Your trolley is empty.</p><span>Pick up products from the shelves to place them in your trolley.</span></div>`;
            return;
        }

        listEl.innerHTML = "";
        items.forEach(item => {
            const p = item.product;
            const row = document.createElement("div");
            row.className = "drawer-cart-item";

            const img = document.createElement("img");
            img.className = "drawer-item-img";
            img.alt = p.name;
            img.onerror = () => { img.onerror = null; img.src = getGeneratedProductDataUrl(p); };
            img.src = getProductImageSrc(p);

            const info = document.createElement("div");
            info.innerHTML = `
                <div class="drawer-item-top">
                    <span class="drawer-item-name">${escapeHtml(p.name)}</span>
                    <button class="drawer-item-remove" title="Remove" onclick="removeCartItem(${p.id})">🗑</button>
                </div>
                <div class="drawer-item-bottom">
                    <div>
                        <div class="drawer-item-unit-price">₹${Number(p.price).toFixed(2)} each</div>
                        <div class="drawer-item-subtotal">₹${Number(item.lineTotal).toFixed(2)}</div>
                    </div>
                    <div class="drawer-qty-controls">
                        <button onclick="decreaseCartItem(${p.id})">−</button>
                        <span>${item.quantity}</span>
                        <button onclick="increaseCartItem(${p.id})">+</button>
                    </div>
                </div>
            `;

            row.appendChild(img);
            row.appendChild(info);
            listEl.appendChild(row);
        });
    }

    window.increaseCartItem = async function (productId) {
        const res = await fetch(`/api/cart/increase/${productId}`, { method: "PUT" });
        if (!res.ok) {
            const msg = await res.text();
            showToast(msg || "Cannot add more of this item.", "warning");
            return;
        }
        await refreshCartState();
    };

    window.decreaseCartItem = async function (productId) {
        await fetch(`/api/cart/decrease/${productId}`, { method: "PUT" });
        await refreshCartState();
    };

    window.removeCartItem = async function (productId) {
        await fetch(`/api/cart/remove/${productId}`, { method: "DELETE" });
        showToast("Item removed from trolley.", "success");
        await refreshCartState();
    };

    // ---------------------------
    // WebGL Fallback
    // ---------------------------
    function activateWebGLFallback() {
        const overlay = document.getElementById("storeLoadingOverlay");
        if (overlay) overlay.classList.add("hidden");

        document.getElementById("threeContainer").style.display = "none";
        document.getElementById("storeHud").style.display = "none";
        document.getElementById("storeCrosshair").style.display = "none";
        document.getElementById("kioskControls").style.display = "none";
        hideTrolleyBanner();

        const fb = document.getElementById("webglFallback");
        const catalog = document.getElementById("fallbackCatalog");
        fb.style.display = "block";

        // Group all MySQL products cleanly by category for complete catalog coverage
        const categoryMap = new Map();
        allProducts.forEach(p => {
            const cat = (p.category && p.category.trim()) ? p.category.trim() : "Other";
            if (!categoryMap.has(cat)) categoryMap.set(cat, []);
            categoryMap.get(cat).push(p);
        });

        catalog.innerHTML = "";
        categoryMap.forEach((productsInCat, categoryName) => {
            const secEl = document.createElement("section");
            const h2 = document.createElement("h2");
            h2.className = "fallback-section-title";
            h2.textContent = `${categoryName} (${productsInCat.length})`;
            secEl.appendChild(h2);

            const grid = document.createElement("div");
            grid.className = "fallback-grid";
            productsInCat.forEach(p => {
                const card = document.createElement("div");
                card.className = "fallback-card";
                card.onclick = () => openProductModal(p);

                const img = document.createElement("img");
                img.alt = p.name;
                img.loading = "lazy";
                img.onerror = () => { img.onerror = null; img.src = DEFAULT_PRODUCT_IMAGE_URL; };
                img.src = getProductImageSrc(p);

                const title = document.createElement("h4"); title.textContent = p.name;
                const price = document.createElement("p"); price.textContent = `₹${Number(p.price).toFixed(2)}`;
                card.appendChild(img); card.appendChild(title); card.appendChild(price);
                grid.appendChild(card);
            });
            secEl.appendChild(grid);
            catalog.appendChild(secEl);
        });
    }

    // ---------------------------
    // Utilities
    // ---------------------------
    function playBeep() {
        const beep = document.getElementById("beepSound");
        if (beep) {
            beep.currentTime = 0;
            beep.play().catch(() => {});
        }
    }

    function showToast(message, type = "success") {
        const container = document.getElementById("toastContainer");
        if (!container) return;
        const toast = document.createElement("div");
        toast.className = `sb-toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 2800);
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
})();
