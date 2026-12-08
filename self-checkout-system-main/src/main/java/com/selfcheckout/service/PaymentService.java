package com.selfcheckout.service;

import com.selfcheckout.entity.Product;
import com.selfcheckout.entity.Transaction;
import com.selfcheckout.entity.TransactionItem;
import com.selfcheckout.model.Cart;
import com.selfcheckout.model.CartItem;
import com.selfcheckout.repository.ProductRepository;
import com.selfcheckout.repository.TransactionRepository;
import jakarta.transaction.Transactional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

import static com.selfcheckout.config.AppConstants.TAX_RATE;

@Service
public class PaymentService {

    private final TransactionRepository transactionRepository;
    private final ProductRepository productRepository;
    private final ProductService productService;

    public PaymentService(TransactionRepository transactionRepository,
                          ProductRepository productRepository) {
        this(transactionRepository, productRepository, null);
    }

    @Autowired
    public PaymentService(TransactionRepository transactionRepository,
                          ProductRepository productRepository,
                          ProductService productService) {
        this.transactionRepository = transactionRepository;
        this.productRepository = productRepository;
        this.productService = productService;
    }

    @Transactional
    public Long checkout(Cart cart, String paymentMethod) {

        if (cart == null || cart.getItems() == null || cart.getItems().isEmpty()) {
            throw new IllegalStateException("Cart is empty. Please add at least one product before checkout.");
        }

        String normalizedMethod = normalizePaymentMethod(paymentMethod);

        Transaction transaction = new Transaction();

        transaction.setTransactionTime(LocalDateTime.now());
        transaction.setPaymentMethod(normalizedMethod);

        Cart verifiedCart = new Cart();

        for (CartItem cartItem : cart.getItems()) {

            Product product = productRepository.findById(cartItem.getProduct().getId())
                    .orElseThrow(() -> new IllegalArgumentException(
                            "Product not found: " + cartItem.getProduct().getName()));

            if (product.getPrice() == null || product.getStockQty() == null) {
                throw new IllegalStateException(
                        "Price or stock is still pending verification for " + product.getName() + ".");
            }

            if (product.getStockQty() < cartItem.getQuantity()) {
                throw new IllegalStateException(product.getName() + " is out of stock.");
            }

            product.setStockQty(product.getStockQty() - cartItem.getQuantity());
            productRepository.save(product);

            verifiedCart.addItem(product, cartItem.getQuantity());

            TransactionItem transactionItem = new TransactionItem();
            transactionItem.setTransaction(transaction);
            transactionItem.setProduct(product);
            transactionItem.setQuantity(cartItem.getQuantity());
            transactionItem.setPrice(product.getPrice());

            transaction.getItems().add(transactionItem);
        }

        transaction.setSubtotal(verifiedCart.getSubtotal());
        transaction.setTax(verifiedCart.getTax(TAX_RATE));
        transaction.setTotal(verifiedCart.getTotal(TAX_RATE));

        Transaction savedTransaction = transactionRepository.save(transaction);

        if (productService != null) {
            productService.evictBarcodeCache();
        }

        cart.clearCart();

        return savedTransaction.getId();
    }

    private String normalizePaymentMethod(String paymentMethod) {
        if (paymentMethod == null || paymentMethod.isBlank()) {
            throw new IllegalArgumentException("Please select a valid payment method (Cash, Card, or UPI).");
        }
        String trimmed = paymentMethod.trim();
        if ("cash".equalsIgnoreCase(trimmed)) {
            return "Cash";
        }
        if ("card".equalsIgnoreCase(trimmed)) {
            return "Card";
        }
        if ("upi".equalsIgnoreCase(trimmed)) {
            return "UPI";
        }
        throw new IllegalArgumentException("Unsupported payment method: " + trimmed);
    }
}