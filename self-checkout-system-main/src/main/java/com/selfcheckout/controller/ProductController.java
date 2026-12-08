
package com.selfcheckout.controller;

import com.selfcheckout.entity.Product;
import com.selfcheckout.service.ProductService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/products")
public class ProductController {

    private final ProductService productService;

    public ProductController(ProductService productService) {
        this.productService = productService;
    }

    @GetMapping
    public ResponseEntity<List<Product>> getAllProducts() {
        return ResponseEntity.ok(productService.getAllProducts());
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getProductById(@PathVariable Long id) {
        return productService.getProductById(id)
                .<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(404).body("Product not found"));
    }

    @GetMapping("/category/{category}")
    public ResponseEntity<List<Product>> getProductsByCategory(@PathVariable String category) {
        return ResponseEntity.ok(productService.getProductsByCategory(category));
    }

    @GetMapping("/recommendations/{barcode}")
    public ResponseEntity<?> getRecommendations(@PathVariable String barcode) {

        List<Product> recommendations =
                productService.getFrequentlyBoughtTogether(barcode);

        return ResponseEntity.ok(recommendations);
    }

    @GetMapping("/recommended")
    public ResponseEntity<?> getRecommendedProducts(
            @RequestParam(required = false) String lastScannedBarcode) {

        Map<String, List<Product>> recommendations =
                productService.getRecommendedProducts(lastScannedBarcode);

        return ResponseEntity.ok(recommendations);
    }

    // Voice search: return multiple matching products
    @GetMapping("/search")
    public ResponseEntity<List<Product>> searchProduct(
            @RequestParam String name) {

        List<Product> products = productService.searchByName(name);

        return ResponseEntity.ok(products);
    }
}
