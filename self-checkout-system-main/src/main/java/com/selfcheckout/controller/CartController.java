package com.selfcheckout.controller;

import com.selfcheckout.service.CartService;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

        import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/cart")
public class CartController {

    private final CartService cartService;

    public CartController(CartService cartService) {
        this.cartService = cartService;
    }

    @PostMapping("/add/{productId}")
    public ResponseEntity<?> addToCart(
            @PathVariable Long productId,
            @RequestParam(defaultValue = "1") int qty) {

        cartService.addToCart(productId, qty);

        return ResponseEntity.ok("Product added to cart successfully.");
    }

    @DeleteMapping("/remove/{productId}")
    public ResponseEntity<?> removeFromCart(@PathVariable Long productId) {

        cartService.removeFromCart(productId);

        return ResponseEntity.ok("Product removed successfully.");
    }

    @PutMapping("/update/{productId}")
    public ResponseEntity<?> updateQuantity(
            @PathVariable Long productId,
            @RequestParam int qty) {

        cartService.updateQuantity(productId, qty);

        return ResponseEntity.ok("Quantity updated successfully.");
    }

    @PutMapping("/increase/{productId}")
    public ResponseEntity<?> increaseQuantity(@PathVariable Long productId) {

        cartService.increaseQuantity(productId);

        return ResponseEntity.ok("Quantity increased.");
    }

    @PutMapping("/decrease/{productId}")
    public ResponseEntity<?> decreaseQuantity(@PathVariable Long productId) {

        cartService.decreaseQuantity(productId);

        return ResponseEntity.ok("Quantity decreased.");
    }

    @GetMapping
    public ResponseEntity<?> viewCart(HttpSession session) {

        System.out.println("Session ID: " + session.getId());
        System.out.println("Cart size = " + cartService.getCart().getItems().size());

        Map<String, Object> response = new LinkedHashMap<>();

        response.put("items", cartService.getCart().getItems());
        response.put("itemCount", cartService.getTotalItemCount());
        response.put("subtotal", cartService.getSubtotal());
        response.put("tax", cartService.getTax());
        response.put("total", cartService.getTotal());

        return ResponseEntity.ok(response);
    }

    @ExceptionHandler({IllegalStateException.class, IllegalArgumentException.class})
    public ResponseEntity<String> handleCartValidationError(RuntimeException ex) {
        return ResponseEntity.badRequest().body(ex.getMessage());
    }
}