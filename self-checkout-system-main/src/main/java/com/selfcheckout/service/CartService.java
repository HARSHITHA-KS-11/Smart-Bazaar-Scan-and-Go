package com.selfcheckout.service;

import com.selfcheckout.entity.Product;
import com.selfcheckout.model.Cart;
import com.selfcheckout.model.CartItem;
import com.selfcheckout.repository.ProductRepository;
import org.springframework.stereotype.Service;
import org.springframework.web.context.annotation.SessionScope;

import java.math.BigDecimal;
import static com.selfcheckout.config.AppConstants.TAX_RATE;

@Service
@SessionScope
public class CartService {

    private final Cart cart = new Cart();
    private final ProductRepository productRepository;

    public CartService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    public void addToCart(Long productId, int quantity) {

        if (quantity <= 0) {
            throw new IllegalArgumentException("Quantity must be at least 1.");
        }

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new IllegalArgumentException("Product not found"));

        if (product.getPrice() == null) {
            throw new IllegalStateException(
                    product.getName() + " has a pending MRP. Please verify its selling price before adding to cart.");
        }

        if (product.getStockQty() == null) {
            throw new IllegalStateException(
                    product.getName() + " stock is pending verification. Please verify inventory before adding to cart.");
        }

        if (product.getStockQty() <= 0) {
            throw new IllegalStateException(product.getName() + " is out of stock.");
        }

        int existingQuantity = cart.getItems().stream()
                .filter(i -> i.getProduct().getId().equals(productId))
                .mapToInt(CartItem::getQuantity)
                .findFirst()
                .orElse(0);

        if (existingQuantity + quantity > product.getStockQty()) {
            throw new IllegalStateException(
                    "Only " + product.getStockQty() + " units of " + product.getName() + " available in stock.");
        }

        cart.addItem(product, quantity);
    }

    public void removeFromCart(Long productId) {
        cart.removeItem(productId);
    }

    public void updateQuantity(Long productId, int quantity) {
        if (quantity > 0) {
            Product product = productRepository.findById(productId)
                    .orElseThrow(() -> new IllegalArgumentException("Product not found"));

            if (product.getPrice() == null || product.getStockQty() == null) {
                throw new IllegalStateException(
                        product.getName() + " price or stock is pending verification.");
            }
            if (product.getStockQty() <= 0) {
                throw new IllegalStateException(product.getName() + " is out of stock.");
            }
            if (quantity > product.getStockQty()) {
                throw new IllegalStateException(
                        "Only " + product.getStockQty() + " units of " + product.getName() + " available in stock.");
            }
        }
        cart.updateQuantity(productId, quantity);
    }

    public Cart getCart() {
        return cart;
    }

    public int getTotalItemCount() {
        return cart.getItems().stream()
                .mapToInt(CartItem::getQuantity)
                .sum();
    }

    public BigDecimal getSubtotal() {
        return cart.getSubtotal();
    }

    public BigDecimal getTax() {
        return cart.getTax(TAX_RATE);
    }

    public BigDecimal getTotal() {
        return cart.getTotal(TAX_RATE);
    }

    public void clearCart() {
        cart.clearCart();
    }

    public void increaseQuantity(Long productId) {

        CartItem item = cart.getItems()
                .stream()
                .filter(i -> i.getProduct().getId().equals(productId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Product not found in cart"));

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new IllegalArgumentException("Product not found"));

        if (product.getStockQty() == null) {
            throw new IllegalStateException(product.getName() + " stock is pending verification.");
        }
        if (item.getQuantity() + 1 > product.getStockQty()) {
            throw new IllegalStateException(
                    "Only " + product.getStockQty() + " units of " + product.getName() + " available in stock.");
        }

        cart.updateQuantity(productId, item.getQuantity() + 1);
    }

    public void decreaseQuantity(Long productId) {

        CartItem item = cart.getItems()
                .stream()
                .filter(i -> i.getProduct().getId().equals(productId))
                .findFirst()
                .orElseThrow(() -> new RuntimeException("Product not found in cart"));

        cart.updateQuantity(productId, item.getQuantity() - 1);
    }
}