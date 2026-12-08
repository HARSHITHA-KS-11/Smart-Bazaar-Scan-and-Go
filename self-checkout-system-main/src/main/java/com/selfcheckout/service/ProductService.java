
package com.selfcheckout.service;

import com.selfcheckout.entity.Product;
import com.selfcheckout.repository.ProductRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

import com.selfcheckout.model.CartItem;

@Service
public class ProductService {

    private final ProductRepository productRepository;
    private final CartService cartService;
    private final Map<String, Product> barcodeCache = new ConcurrentHashMap<>();

    public ProductService(ProductRepository productRepository, CartService cartService) {
        this.productRepository = productRepository;
        this.cartService = cartService;
    }

    public Optional<Product> getProductByBarcode(String barcode) {
        if (barcode == null || barcode.isBlank()) {
            return Optional.empty();
        }
        String key = barcode.trim();
        Product cached = barcodeCache.get(key);
        if (cached != null) {
            return Optional.of(cached);
        }
        Optional<Product> loaded = productRepository.findByBarcode(key);
        loaded.ifPresent(p -> barcodeCache.put(key, p));
        return loaded;
    }

    public List<Product> getBarcodedProducts() {
        List<Product> products = productRepository.findByBarcodeIsNotNull();
        for (Product product : products) {
            if (product.getBarcode() != null && !product.getBarcode().isBlank()) {
                barcodeCache.put(product.getBarcode().trim(), product);
            }
        }
        return products;
    }

    public void evictBarcodeCache() {
        barcodeCache.clear();
    }

    public List<Product> getAllProducts() {
        return productRepository.findAll();
    }

    public Optional<Product> getProductById(Long id) {
        return productRepository.findById(id);
    }

    public List<Product> getProductsByCategory(String category) {
        return productRepository.findByCategory(category);
    }

    private static final Map<String, List<String>> FREQUENTLY_BOUGHT_TOGETHER = Map.ofEntries(
            Map.entry("Milk", List.of("Bread", "Butter", "Eggs (12 pcs)")),
            Map.entry("Bread", List.of("Butter", "Jam")),
            Map.entry("Butter", List.of("Bread", "Jam")),
            Map.entry("Eggs (12 pcs)", List.of("Bread", "Milk")),
            Map.entry("Tea Powder", List.of("Biscuits", "Milk", "Sugar (1 kg)")),
            Map.entry("Coffee Powder", List.of("Milk", "Sugar (1 kg)")),
            Map.entry("Biscuits", List.of("Tea Powder", "Milk")),
            Map.entry("Pasta", List.of("Tomato Ketchup", "Cheese", "Soft Drink")),
            Map.entry("Instant Noodles", List.of("Soft Drink", "Tomato Ketchup")),
            Map.entry("Shampoo", List.of("Soap", "Hand Wash")),
            Map.entry("Toothpaste", List.of("Toothbrush")),
            Map.entry("Rice (1 kg)", List.of("Toor Dal", "Cooking Oil (1 L)")),
            Map.entry("Wheat Flour (5 kg)", List.of("Cooking Oil (1 L)", "Ghee (500 ml)"))
    );

    private static final Set<String> POPULAR_PRODUCT_NAMES = Set.of(
            "Milk", "Bread", "Rice (1 kg)", "Sugar (1 kg)",
            "Soft Drink", "Chocolate", "Shampoo", "Notebook"
    );

    private boolean isReadyCatalogProduct(Product product) {
        return product != null
                && product.getPrice() != null
                && product.getStockQty() != null
                && product.getStockQty() > 0;
    }

    public List<Product> getPopularProducts(Set<Long> excludeIds) {
        return productRepository.findByNameIn(POPULAR_PRODUCT_NAMES)
                .stream()
                .filter(this::isReadyCatalogProduct)
                .filter(p -> !excludeIds.contains(p.getId()))
                .collect(Collectors.toList());
    }

    public List<Product> getDailyPicks(int count, Set<Long> excludeIds) {
        List<Product> allProducts = productRepository.findByPriceIsNotNullAndStockQtyGreaterThan(0)
                .stream()
                .filter(p -> !excludeIds.contains(p.getId()))
                .collect(Collectors.toList());

        long seed = LocalDate.now().toEpochDay();
        Collections.shuffle(allProducts, new Random(seed));

        return allProducts.stream()
                .limit(count)
                .collect(Collectors.toList());
    }

    public List<Product> getRecommendationsBasedOnCart(
            Collection<Product> cartProducts, int count) {

        if (cartProducts.isEmpty()) {
            return List.of();
        }

        Set<Long> excludeIds = cartProducts.stream()
                .map(Product::getId)
                .collect(Collectors.toSet());

        Set<String> categories = cartProducts.stream()
                .map(Product::getCategory)
                .collect(Collectors.toSet());

        return productRepository.findByCategoryIn(categories)
                .stream()
                .filter(this::isReadyCatalogProduct)
                .filter(p -> !excludeIds.contains(p.getId()))
                .distinct()
                .limit(count)
                .collect(Collectors.toList());
    }

    public List<Product> getSameCategoryRecommendations(
            String lastScannedBarcode, Set<Long> excludeIds, int count) {

        if (lastScannedBarcode == null || lastScannedBarcode.isBlank()) {
            return List.of();
        }

        Optional<Product> lastScanned = getProductByBarcode(lastScannedBarcode);

        if (lastScanned.isEmpty()) {
            return List.of();
        }

        String category = lastScanned.get().getCategory();
        Long selfId = lastScanned.get().getId();

        return productRepository.findByCategory(category)
                .stream()
                .filter(this::isReadyCatalogProduct)
                .filter(p -> !p.getId().equals(selfId))
                .filter(p -> !excludeIds.contains(p.getId()))
                .limit(count)
                .collect(Collectors.toList());
    }

    public Map<String, List<Product>> getRecommendedProducts(String lastScannedBarcode) {

        Collection<CartItem> cartItems = cartService.getCart().getItems();

        Set<Long> cartProductIds = cartItems.stream()
                .map(item -> item.getProduct().getId())
                .collect(Collectors.toSet());

        List<Product> cartProducts = cartItems.stream()
                .map(CartItem::getProduct)
                .collect(Collectors.toList());

        Map<String, List<Product>> result = new LinkedHashMap<>();

        result.put("popular", getPopularProducts(cartProductIds));
        result.put("basedOnCart", getRecommendationsBasedOnCart(cartProducts, 6));
        result.put("sameCategory",
                getSameCategoryRecommendations(lastScannedBarcode, cartProductIds, 6));
        result.put("dailyPicks", getDailyPicks(4, cartProductIds));

        return result;
    }

    public List<Product> getFrequentlyBoughtTogether(String barcode) {

        Optional<Product> scannedProduct = getProductByBarcode(barcode);

        if (scannedProduct.isEmpty()) {
            return List.of();
        }

        List<String> relatedNames =
                FREQUENTLY_BOUGHT_TOGETHER.getOrDefault(
                        scannedProduct.get().getName(), List.of());

        if (relatedNames.isEmpty()) {
            return List.of();
        }

        return productRepository.findByNameIn(relatedNames);
    }

    // Voice search: return ALL case-insensitive partial matches cleanly
    public List<Product> searchByName(String name) {

        if (name == null || name.isBlank()) {
            return List.of();
        }

        // Clean speech recognition artifacts (e.g. "Milk.", "  Apple! ", extra punctuation)
        String searchText = name
                .replaceAll("[\\p{Punct}]+", " ")
                .replaceAll("\\s+", " ")
                .trim()
                .toLowerCase(Locale.ROOT);

        if (searchText.isEmpty()) {
            return List.of();
        }

        List<Product> matches = new ArrayList<>(productRepository.findByNameContainingIgnoreCase(searchText));

        if (matches.isEmpty()) {
            String[] tokens = searchText.split(" ");
            matches = productRepository.findAll()
                    .stream()
                    .filter(p -> {
                        if (p.getName() == null) return false;
                        String normalizedName = p.getName()
                                .replace("&", " and ")
                                .replace("'", "")
                                .replaceAll("[\\p{Punct}]+", " ")
                                .replaceAll("\\s+", " ")
                                .trim()
                                .toLowerCase(Locale.ROOT);
                        if (normalizedName.contains(searchText)) return true;
                        for (String token : tokens) {
                            if (!normalizedName.contains(token)) return false;
                        }
                        return true;
                    })
                    .collect(Collectors.toCollection(ArrayList::new));
        }

        // Rank exact match first, then prefix match, then partial matches
        matches.sort(Comparator.comparingInt((Product p) -> {
            String n = p.getName() == null ? "" : p.getName().trim().toLowerCase(Locale.ROOT);
            if (n.equals(searchText)) return 0;
            if (n.startsWith(searchText)) return 1;
            return 2;
        }).thenComparing(Product::getName, String.CASE_INSENSITIVE_ORDER));

        return matches;
    }
}
