# Smart Bazaar – Scan & Go Self-Checkout System: Technical Implementation Reference

This reference documents the verified implementation of the **Smart Bazaar** application across its frontend pages, Java/Spring Boot backend, local `whisper.cpp` voice pipeline, Three.js 3D store, rule-based recommendation engine, meal planner, MySQL database schema, REST/MVC endpoints, and automated test suite.

---

## 1. Complete Page-to-File Mapping (Pages A–K)

| ID | Page / View | HTTP Route(s) | Thymeleaf Template | Primary CSS & JS Assets | Primary Backend Controller(s) |
|---|---|---|---|---|---|
| **A** | Welcome / Landing Page | `GET /` | `src/main/resources/templates/welcome.html` | Inline / `css/style.css` | `HomeController` |
| **B** | Customer Login (OTP) | `GET /login`, `POST /send-otp`, `POST /verify-otp`, `GET /logout` | `src/main/resources/templates/login.html` (+ `fragments/auth-groceries.html`) | `css/login.css`, `css/bootstrap.min.css` | `AuthController`, `AppUserService` |
| **C** | Customer Registration | `GET /register`, `POST /register` | `src/main/resources/templates/register.html` (+ `fragments/auth-groceries.html`) | `css/register.css`, `css/login.css` | `AuthController`, `AppUserService` |
| **D** | Customer Home Hub | `GET /home` | `src/main/resources/templates/home.html` (+ `fragments/auth-groceries.html`) | `css/home.css`, `css/login.css`, `css/bootstrap.min.css` | `AuthController` |
| **E** | Meal Planner & Cookbook | `GET /meal-planner`, `POST /generate-meal` | `src/main/resources/templates/meal-planner.html` | `css/style.css`, `css/bootstrap.min.css` | `MealPlannerController`, `MealPlannerService`, `ProductService` |
| **F** | Scan & Go Self-Checkout | `GET /checkout` | `src/main/resources/templates/checkout.html` | `css/style.css`, `css/bootstrap.min.css`, `js/checkout.js` | `HomeController`, `ScanController`, `VoiceController`, `ProductController`, `CartController`, `PaymentController` |
| **G** | Product Recommendations Panel | Embedded inside `GET /checkout` | `src/main/resources/templates/checkout.html` | `js/checkout.js`, `css/style.css` | `ProductController`, `ProductService` |
| **H** | Shopping Cart Panel | Embedded inside `GET /checkout` & `/virtual-store` | `checkout.html`, `virtual-store.html` | `js/checkout.js`, `js/virtual-store.js` | `CartController`, `CartService` |
| **I** | Checkout & Payment Modal | Embedded inside `GET /checkout` & `/virtual-store` | `checkout.html` (`#upiDemoModal`), `virtual-store.html` | `js/checkout.js`, `js/virtual-store.js` | `PaymentController`, `PaymentService` |
| **J** | Digital Receipt | `GET /receipt/{id}` | `src/main/resources/templates/receipt.html` | `css/style.css`, `css/bootstrap.min.css` | `ReceiptController`, `TransactionRepository` |
| **K** | 3D Virtual Supermarket | `GET /virtual-store` | `src/main/resources/templates/virtual-store.html` | `css/virtual-store.css`, `js/virtual-store.js` (Three.js r128) | `HomeController`, `ProductController`, `CartController`, `PaymentController` |

---

## 2. Technology Stack & Component Architecture

| Layer | Technology | Version / Artifact | Role & Inter-Layer Communication |
|---|---|---|---|
| **Frontend Markup** | HTML5 + Thymeleaf | Spring Boot Starter Thymeleaf | Server-side SSR rendering with `th:` attributes and shared fragment `fragments/auth-groceries.html` |
| **Frontend Styling** | CSS3 + Bootstrap | `bootstrap.min.css` (`v5.3.8`) + page CSS | Sage/cream/forest-green kiosk palette (`#064E3B`, `#173D32`, `#DCE8DF`, `#F5F0E6`, `#E87532`), floating grocery animations |
| **Frontend Logic** | Vanilla ES6+ JavaScript | `checkout.js`, `virtual-store.js` | Browser `fetch()` JSON calls to REST controllers, `MediaRecorder`, `BarcodeDetector`, ZXing wrapper (`html5-qrcode`), Three.js, Toastify |
| **3D Rendering** | Three.js | `r128` (`WebGLRenderer`) | Interactive 7-aisle 3D supermarket, procedural + image textures, raycasting, collider AABBs, first-person trolley & 3D POS |
| **Backend Framework** | Java + Spring Boot | Java `17`, Spring Boot `4.1.0` | Embedded Tomcat (`:8080`), Spring MVC, `@SessionScope` cart, `RestClient` HTTP proxy, `@Transactional` checkout |
| **ORM & Persistence** | Spring Data JPA + Hibernate | Hibernate ORM `7.4.1` | Entity mapping, `@EntityGraph` eager receipt fetch, `@UniqueConstraint` enforcement, schema `ddl-auto=update` |
| **Relational Database** | MySQL 8 | `smart_bazaar` (`:3306`) | Stores 4 persistent tables (`app_users`, `products`, `transactions`, `transaction_item`) with `320` seeded products |
| **Speech-to-Text Engine** | Local `whisper.cpp` Server | `whisper-server.exe` + `ggml-base.bin` (`147,951,465` bytes ≈ `147.4 MB`) | Standalone local C++ HTTP server on `http://127.0.0.1:8081/inference` invoked by Spring Boot after FFmpeg WAV transcoding |
| **Audio Transcoding** | FFmpeg CLI | External binary (`ffmpeg`) | Invoked by `VoiceTranscriptionService` (`ProcessBuilder`) to convert browser WebM/Opus audio to `16 kHz` mono `pcm_s16le` WAV |
| **Security Utility** | `spring-security-crypto` | Included in `pom.xml` | Declared as a Maven dependency, **not actively invoked** in current application code |

---

## 3. Whisper Server Architecture & Voice Search Pipeline

### 3.1 How the Local Whisper Integration Works
Voice product search runs completely locally without cloud APIs:
1. **Browser Audio Capture (`checkout.js`)**:
   - Requests microphone access via `navigator.mediaDevices.getUserMedia(...)`.
   - Records audio using `MediaRecorder` with codec preference fallback starting at `audio/webm;codecs=opus` (capped at `4500 ms` max recording window).
   - Uploads the recorded audio blob as `multipart/form-data` (`audio` field + optional `language`) to Spring Boot `POST /api/voice/transcribe`.
2. **Spring Boot Proxy & Audio Normalization (`VoiceController` -> `VoiceTranscriptionService`)**:
   - Validates non-empty payload and `15 MB` upload limit (`application.properties`).
   - Checks the 44-byte RIFF/WAV header via `isWhisperReadyPcm16kWav()`. If not already `16 kHz` mono PCM WAV, invokes external `ffmpeg` via `convertToWhisperWav()` with `-ar 16000 -ac 1 -c:a pcm_s16le` into a temporary `.wav` file (cleaned up via `deleteQuietly()` in a `finally` block).
3. **Whisper HTTP Inference (`callLocalWhisperServer`)**:
   - Spring Boot `RestClient` sends a `POST` multipart request to `http://127.0.0.1:8081/inference` with parameters `temperature=0.0`, `response_format=json`, and configured `language=en` (`30s` timeout).
   - `whisper-server.exe` executes local neural inference using `ggml-base.bin` (`147,951,465` bytes) and returns JSON containing transcribed text.
4. **Post-Processing & Catalog Search**:
   - `cleanTranscript()` strips Whisper non-speech bracketed markers via `NON_SPEECH_MARKER_PATTERN`.
   - `VoiceController` returns JSON `{ "text": ..., "rawText": ..., "engine": "whisper.cpp" }`.
   - Frontend `normalizeVoiceQuery()` cleans filler phrases and executes `GET /api/products/search?name=...` (`ProductService.searchByName`), displaying matching items or voice feedback.
5. **Health Check**:
   - `GET /api/voice/status` probes Whisper reachability and FFmpeg availability, returning `{ "whisperReachable": true, "ffmpegAvailable": true, "serverUrl": "http://127.0.0.1:8081" }`.

### 3.2 Error Handling Mapping
| Failure Condition | Internal Code / Cause | HTTP Status | Behavior |
|---|---|---|---|
| Empty audio upload | `EMPTY_AUDIO` | `400 Bad Request` | Rejects empty/0-byte multipart blob before invoking FFmpeg/Whisper |
| Silent / noise / unparseable audio | `NO_SPEECH` / `INVALID_AUDIO` | `422 Unprocessable Entity` | Returned when Whisper outputs only blank or bracketed non-speech tokens, or malformed input |
| Whisper server down/unreachable | `WHISPER_UNAVAILABLE` | `503 Service Unavailable` | Caught connection/timeout failure from `RestClient` |
| FFmpeg missing on host PATH | `FFMPEG_UNAVAILABLE` | `503 Service Unavailable` | Caught process launch failure during WAV transcoding |

---

## 4. Core Algorithms & Processing Logic

### 4.1 OTP Login & Registration (`AuthController` + `AppUserService`)
- **Input**: Mobile number string (`mobileNumber`) and optional customer `name`.
- **Steps**:
  1. `normalizeMobile()` strips non-digits / normalizes 10-digit mobile format.
  2. `AppUserService.findByMobileNumber()` queries `app_users`; if found on `/send-otp`, generates a numeric OTP using `SecureRandom` and stores OTP + mobile + expiry state in `HttpSession`. *(Demo/kiosk mode displays OTP on UI rather than dispatching an external SMS gateway.)*
  3. `/verify-otp` checks submitted OTP against session OTP, clears OTP via `clearOtp()`, binds `loggedInUser` in `HttpSession`, and redirects to `/home`.
  4. `/register` validates uniqueness (`app_users.mobile_number` UNIQUE constraint) via `AppUserService.register()`, persists `AppUser`, and signs into session.

### 4.2 Multi-Stage Barcode Scanner (`checkout.js`)
- **Input**: Live camera video frames (every `160 ms`) or uploaded barcode image file (`scanBarcodeFromFile`).
- **Supported Formats**: 5 1D symbologies (`EAN_13`, `EAN_8`, `UPC_A`, `UPC_E`, `CODE_128`).
- **Processing Pipeline**:
  1. High-resolution canvas capture from `<video>` or uploaded `Image`.
  2. Native browser `BarcodeDetector` check (`supportsNativeEan13Detector`) when available.
  3. **9-Pass ZXing (`TRY_HARDER`) Strategy**: Rotations, contrast enhancement, and grayscale/binarized canvas transforms passed into embedded ZXing decoder.
  4. **Custom Subpixel EAN-13 Scanline Fallback**: Scans horizontal slices, computes adaptive local threshold via `slidingMinMaxMid()`, measures bar/space module run lengths, decodes left/right parity patterns via `decodeEan13DigitRuns()`, and validates check digit via **Mod-10** arithmetic.
- **Output**: Clean digit string (`\d{1,14}`) dispatched to `GET /api/scan/{barcode}`.

### 4.3 Whisper Speech-to-Text & Voice Query Normalization (`VoiceTranscriptionService` + `checkout.js`)
- **Input**: Audio blob (`audio/webm;codecs=opus` or WAV) -> FFmpeg `16 kHz` mono PCM WAV (`16000 Hz, 1 ch, pcm_s16le`) -> `whisper-server.exe` (`/inference`).
- **Output**: Transcript cleaned of non-speech tokens (`cleanTranscript`), normalized by `normalizeVoiceQuery()`, matched via `ProductService.searchByName()`.

### 4.4 Catalog Search & Ranking (`ProductService.searchByName`)
- Normalizes query whitespace/case and queries `ProductRepository`.
- Filters out unpriced / unstocked items where `isReadyCatalogProduct()` is false (`price == null || stockQty == null || stockQty <= 0` handling ensures unpriced catalog placeholders cannot accidentally enter sellable cart flows).

### 4.5 Meal Planner Synonym Matching & Pack-Size Math (`MealPlannerService` + `MealPlannerController`)
- **Input**: Selected dish key (`6` built-in Java `Dish` definitions, e.g., Chicken Biryani) and integer `peopleCount`.
- **In-Memory Recipe Layer**: Reads `Dish` and `Ingredient` POJOs (NOT MySQL tables), builds culinary instructions (`buildCookbookSections`) with formatted kitchen units (`formatCookbookQuantity`), and calculates target requirement scaled by servings.
- **Catalog Resolution**: Uses `INGREDIENT_SYNONYMS` map + `ProductService` lookup to find matching MySQL `products`.
- **Pack-Size Calculation (`buildPurchasePlan`)**:
  1. Parses `product.packSize` via `PACK_SIZE_PATTERN` (e.g., `"1 kg"`, `"500 g"`, `"1 litre"`, `"100 g"`, `"50 g"`).
  2. Converts both required recipe quantity and product pack size to canonical base units (`toCanonicalQuantity()` -> grams / milliliters / count).
  3. Computes integer packs to buy (`ceil(requiredCanonical / packCanonical)`), line cost (`packs * price`), and surplus note, producing `MealIngredientPlan` + `RecipeSection` view models.
  4. `pack_size_verified` distinguishes explicit verified packs (`12` rows) from standard catalog sizes (`308` rows).
- **Important Correction**: No AI/ML model generates recipes or quantities — it is 100% deterministic Java arithmetic and synonym mapping.

### 4.6 Rule-Based Recommendation Engine (`ProductService`)
Strictly **deterministic / rule-based** (NO collaborative filtering, embeddings, or ML):
- `FREQUENTLY_BOUGHT_TOGETHER` (`13` static rule mappings, e.g., scanned barcode/product -> paired companion product names).
- `getRecommendationsBasedOnCart()`: Maps cart contents via co-purchase rules, excluding already-in-cart products and non-ready catalog items (`isReadyCatalogProduct`).
- `getSameCategoryRecommendations()`: Falls back to products sharing the scanned product's category.
- `getDailyPicks()`: Uses a deterministic `Random(LocalDate.now().toEpochDay())` seeded shuffle over `POPULAR_PRODUCT_NAMES` (`8` curated items) and catalog items so recommendations stay stable within a calendar day.

### 4.7 Shopping Cart & 18% Tax Calculation (`CartService` + `Cart` + `AppConstants`)
- `@SessionScope` `CartService` backs per-HTTP-session `Cart` (`LinkedHashMap<Long, CartItem>` preserves scan insertion order).
- Enforces `stockQty >= requestedQuantity` and rejects null price/stock products.
- **Formulas**:
  - `Subtotal = sum(item.price * item.quantity)`
  - `Tax = Subtotal * 0.18` (`AppConstants.TAX_RATE = new BigDecimal("0.18")`)
  - `Total = Subtotal + Tax`

### 4.8 Atomic Transactional Checkout (`PaymentService.checkout`)
- Annotated `@Transactional`.
- Normalizes `paymentMethod` (`Cash`, `Card`, `UPI`). **Note**: UPI opens `#upiDemoModal` (`smartbazaar@upi` demo modal) in frontend; there is **no external bank/UPI payment gateway integration**.
- Reloads live `Product` rows from MySQL, verifies sufficient `stockQty`, decrements `stock_qty` in `products`, constructs `Transaction` + `TransactionItem` snapshot (`price` at purchase time), saves via `TransactionRepository` cascade, and calls `cart.clearCart()`. Any exception rolls back all DB writes.

### 4.9 Interactive 3D Virtual Supermarket (`virtual-store.js`)
- Uses `Three.js r128` (`WebGLRenderer`, `PerspectiveCamera` with `FOV 64°`, `Raycaster` with `far = 9.0`).
- Defines `ZONES` (Entrance + `7` parallel shopping aisles) with shared `GEO` geometries, canvas/image shelf textures, clickable 3D product meshes mapped to DB products, AABB `colliders` for wall/shelf collision avoidance, a trolley bay with toggleable first-person trolley mode, and an in-world 3D POS checkout counter wired to `/api/cart` and `/api/payment/checkout`. Includes graceful fallback messaging if WebGL initialization fails.

---

## 5. Database Schema, Entities & Data Models

### 5.1 Live MySQL `smart_bazaar` Schema (4 Tables)
Verified directly via `mysql -u root -D smart_bazaar`:

1. **`app_users`**
   - `id` (`BIGINT` PK, AUTO_INCREMENT)
   - `mobile_number` (`VARCHAR(255)` NOT NULL, `UNIQUE`)
   - `name` (`VARCHAR(255)`)
2. **`products`** (`320` rows total: `159` barcoded/priced/stocked + `161` cataloged without MRP/stock/barcode; `12` `pack_size_verified=true`, `308` standard catalog sizes)
   - `id` (`BIGINT` PK, AUTO_INCREMENT)
   - `barcode` (`VARCHAR(255)` `UNIQUE` NULL)
   - `category` (`VARCHAR(255)` NOT NULL)
   - `name` (`VARCHAR(255)` NOT NULL)
   - `price` (`DECIMAL(10,2)` NULL)
   - `stock_qty` (`INT` NULL)
   - `unit` (`VARCHAR(255)` NULL)
   - `image_path` (`VARCHAR(255)` NULL)
   - `item_number` (`VARCHAR(64)` NULL)
   - `pack_size` (`VARCHAR(128)` NULL)
   - `pack_size_verified` (`BIT(1)` NULL)
3. **`transactions`** *(Critical Note: NO `app_user_id` / user foreign key exists in schema or `Transaction.java`)*
   - `id` (`BIGINT` PK, AUTO_INCREMENT)
   - `payment_method` (`VARCHAR(255)` NOT NULL)
   - `subtotal` (`DECIMAL(10,2)` NOT NULL)
   - `tax` (`DECIMAL(10,2)` NOT NULL)
   - `total` (`DECIMAL(10,2)` NOT NULL)
   - `transaction_time` (`DATETIME(6)` NULL)
4. **`transaction_item`**
   - `id` (`BIGINT` PK, AUTO_INCREMENT)
   - `price` (`DECIMAL(10,2)` NOT NULL)
   - `quantity` (`INT` NOT NULL)
   - `product_id` (`BIGINT` NULL, FK -> `products.id`)
   - `transaction_id` (`BIGINT` NULL, FK -> `transactions.id`)

### 5.2 Persistence Classification (Entity vs In-Memory Model vs DTO vs External AI Model)
| Artifact | Package | Persistence Type | Role |
|---|---|---|---|
| `AppUser`, `Product`, `Transaction`, `TransactionItem` | `com.selfcheckout.entity` | **JPA `@Entity` (MySQL)** | Persistent relational tables in `smart_bazaar` |
| `Dish`, `Ingredient` | `com.selfcheckout.entity` | **In-Memory POJO only** | Hardcoded Meal Planner recipe catalog (`6` dishes); no DB table |
| `Cart`, `CartItem` | `com.selfcheckout.model` | **In-Memory Session State** | `@SessionScope` cart holding `LinkedHashMap<Long, CartItem>` |
| `MealIngredientPlan`, `RecipeSection` | `com.selfcheckout.model` | **View / Calculation DTOs** | Computed pack quantities, costs, and formatted cookbook steps |
| `TranscriptionResult` | `VoiceTranscriptionService` | **Java `record` DTO** | Wraps cleaned `text`, `rawText`, and `VoiceProcessingException` error handling |
| `ggml-base.bin` | `whisper-cpp/models/` | **External Neural Model** | `147.4 MB` (`147,951,465` bytes) Whisper Base acoustic/STT weights served by `whisper-server.exe` |

---

## 6. REST & MVC Endpoint Reference

### 6.1 MVC Page & Session Routes
- `GET /` -> `welcome.html` (`HomeController`)
- `GET /login`, `POST /send-otp`, `POST /verify-otp`, `GET /logout` (`AuthController`)
- `GET /register`, `POST /register` (`AuthController`)
- `GET /home` -> `home.html` (`AuthController`)
- `GET /meal-planner`, `POST /generate-meal` -> `meal-planner.html` (`MealPlannerController`)
- `GET /checkout` -> `checkout.html` (`HomeController`)
- `GET /virtual-store` -> `virtual-store.html` (`HomeController`)
- `GET /receipt/{id}` -> `receipt.html` (`ReceiptController`, eager fetch via `@EntityGraph`)

### 6.2 JSON REST APIs
- `GET /api/scan/{barcode}` (`\d{1,14}`) — Scan lookup (`ScanController`)
- `GET /api/products` — Full catalog (`320` items) (`ProductController`)
- `GET /api/products/{id}` — Product by ID (`ProductController`)
- `GET /api/products/category/{category}` — Category filter (`ProductController`)
- `GET /api/products/recommendations/{barcode}` — Co-purchase + same-category pairs (`ProductController`)
- `GET /api/products/recommended` — Daily picks / cart-based recommendations (`ProductController`)
- `GET /api/products/search?name=...` — Normalized product name search (`ProductController`)
- `GET /api/cart` — Current `@SessionScope` cart state (`CartController`)
- `POST /api/cart/add/{productId}` — Add item with stock validation (`CartController`)
- `POST /api/cart/increase/{productId}` — Increment qty (`CartController`)
- `POST /api/cart/decrease/{productId}` — Decrement qty or remove (`CartController`)
- `PUT /api/cart/update/{productId}` — Set explicit quantity (`CartController`)
- `DELETE /api/cart/remove/{productId}` — Remove line item (`CartController`)
- `POST /api/payment/checkout?paymentMethod=...` — Transactional checkout & stock deduction (`PaymentController`)
- `POST /api/voice/transcribe` — Multipart audio -> FFmpeg -> Whisper `/inference` (`VoiceController`)
- `GET /api/voice/status` — Whisper + FFmpeg health status (`VoiceController`)

---

## 7. Automated & Browser Verification Summary

- **Maven JUnit Test Suite (`mvnw.cmd test`)**: **25 tests run, 0 failures, 0 errors, 0 skipped** across 8 test classes:
  - `BarcodeRegistrationTests` (`3`)
  - `MealPlannerPurchaseTests` (`5`)
  - `ProductImageCoverageTests` (`1`)
  - `SelfCheckoutSystemApplicationTests` (`1`)
  - `TravelBrushAndPaymentTests` (`4`)
  - `VirtualStoreIntegrationTests` (`5`)
  - `VoiceControllerTests` (`3`)
  - `WelcomeAndAuthFlowTests` (`3`)
- **Live Stack & Browser Verification**:
  - Verified MySQL `smart_bazaar` (`320` products, `22` categories), Spring Boot `:8080`, and `whisper-server.exe` `:8081` (`whisperReachable: true, ffmpegAvailable: true`).
  - Browser-verified Welcome, Login, Register, Home, Meal Planner (Chicken Biryani breakdown), Scan & Go, 3D Virtual Store (`Three.js`), UPI Demo modal, and Digital Receipt.
- **Verified Honest Limitations / Environment Boundaries**:
  - Physical webcam hardware barcode capture cannot be stimulated inside a headless browser sandbox (canvas/file decoder & `/api/scan/{barcode}` verified directly instead).
  - Real bank/UPI gateway API calls do not exist (`#upiDemoModal` simulates confirmation).
  - `AppUser` OTP is generated into session and shown for kiosk/demo flow without an SMS provider; `transactions` does not store a foreign key to `app_users`.
