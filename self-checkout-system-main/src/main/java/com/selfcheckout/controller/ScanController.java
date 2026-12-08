package com.selfcheckout.controller;

import com.selfcheckout.entity.Product;
import com.selfcheckout.service.ProductService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Optional;

@RestController
@RequestMapping("/api/scan")
public class ScanController {

    private final ProductService productService;

    public ScanController(ProductService productService) {
        this.productService = productService;
    }

    @GetMapping("/preload")
    public ResponseEntity<List<Product>> preloadBarcodedProducts() {
        return ResponseEntity.ok(productService.getBarcodedProducts());
    }

    @GetMapping("/{barcode}")
    public ResponseEntity<?> scanProduct(@PathVariable String barcode) {

        String normalizedBarcode = barcode == null ? "" : barcode.trim();

        if (normalizedBarcode.isEmpty() || !normalizedBarcode.matches("\\d{1,14}")) {
            return ResponseEntity.badRequest()
                    .body("Invalid barcode format. Please enter digits only.");
        }

        Optional<Product> product = productService.getProductByBarcode(normalizedBarcode);

        if (product.isPresent()) {
            return ResponseEntity.ok(product.get());
        }

        return ResponseEntity.status(404)
                .body("Barcode not registered: " + normalizedBarcode);
    }
}