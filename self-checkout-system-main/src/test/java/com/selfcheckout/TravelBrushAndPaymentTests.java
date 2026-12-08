package com.selfcheckout;

import com.selfcheckout.entity.Product;
import com.selfcheckout.entity.Transaction;
import com.selfcheckout.repository.ProductRepository;
import com.selfcheckout.repository.TransactionRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class TravelBrushAndPaymentTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private TransactionRepository transactionRepository;

    @Test
    void travelBrushIsSeededWithVerifiedPriceAndActualFrontImage() throws Exception {
        Product brush = productRepository.findByBarcode("8904386109406").orElseThrow();
        assertNotNull(brush.getPrice());
        assertEquals(0, new BigDecimal("659.00").compareTo(brush.getPrice()));
        assertFalse(brush.isPricePending());
        assertEquals("4 in 1 Travel Brush", brush.getName());
        assertEquals("BS03", brush.getItemNumber());
        assertEquals("50 g", brush.getUnit());
        assertEquals("Personal Care / Beauty", brush.getCategory());
        assertEquals("travel-brush-4in1.jpg", brush.getImagePath());

        mockMvc.perform(get("/api/scan/8904386109406"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("4 in 1 Travel Brush"))
                .andExpect(jsonPath("$.barcode").value("8904386109406"))
                .andExpect(jsonPath("$.itemNumber").value("BS03"))
                .andExpect(jsonPath("$.unit").value("50 g"))
                .andExpect(jsonPath("$.category").value("Personal Care / Beauty"))
                .andExpect(jsonPath("$.imagePath").value("travel-brush-4in1.jpg"))
                .andExpect(jsonPath("$.price").value(659.0))
                .andExpect(jsonPath("$.pricePending").value(false));

        mockMvc.perform(get("/images/products/travel-brush-4in1.jpg"))
                .andExpect(status().isOk());
    }

    @Test
    void emptyCartCheckoutReturnsCleanBadRequestInsteadOf500() throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/payment/checkout").param("paymentMethod", "UPI").session(session))
                .andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("Cart is empty")));
    }

    @Test
    void upiCashAndCardCheckoutsPersistTransactionsAndClearCart() throws Exception {
        Product sprite = productRepository.findByBarcode("8901764032912").orElseThrow();
        Product snapin = productRepository.findByBarcode("8906033532964").orElseThrow();

        for (String method : new String[]{"UPI", "Cash", "Card"}) {
            MockHttpSession session = new MockHttpSession();

            mockMvc.perform(post("/api/cart/add/" + sprite.getId()).session(session))
                    .andExpect(status().isOk());
            mockMvc.perform(post("/api/cart/add/" + snapin.getId()).session(session))
                    .andExpect(status().isOk());

            String txIdBody = mockMvc.perform(post("/api/payment/checkout")
                            .param("paymentMethod", method)
                            .session(session))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString();

            Long txId = Long.parseLong(txIdBody.trim());
            Transaction tx = transactionRepository.findWithItemsById(txId).orElseThrow();
            assertEquals(method, tx.getPaymentMethod());
            assertEquals(2, tx.getItems().size());
            assertEquals(0, new BigDecimal("75.00").compareTo(tx.getSubtotal()));
            assertEquals(0, new BigDecimal("13.50").compareTo(tx.getTax()));
            assertEquals(0, new BigDecimal("88.50").compareTo(tx.getTotal()));

            mockMvc.perform(get("/receipt/" + txId))
                    .andExpect(status().isOk())
                    .andExpect(content().string(containsString(method)))
                    .andExpect(content().string(containsString("Sprite Lemon-Lime")))
                    .andExpect(content().string(containsString("Snapin Oregano Pizza Seasoning")));

            mockMvc.perform(get("/api/cart").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.items", hasSize(0)))
                    .andExpect(jsonPath("$.itemCount").value(0));
        }
    }

    @Test
    void travelBrushEndToEndScanAddToCartAndUpiCheckout() throws Exception {
        Product brush = productRepository.findByBarcode("8904386109406").orElseThrow();

        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/cart/add/" + brush.getId()).session(session))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/cart").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.subtotal").value(closeTo(659.0, 0.01)))
                .andExpect(jsonPath("$.tax").value(closeTo(118.62, 0.01)))
                .andExpect(jsonPath("$.total").value(closeTo(777.62, 0.01)));

        String txIdBody = mockMvc.perform(post("/api/payment/checkout")
                        .param("paymentMethod", "UPI")
                        .session(session))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        Long txId = Long.parseLong(txIdBody.trim());
        Transaction tx = transactionRepository.findWithItemsById(txId).orElseThrow();
        assertEquals("UPI", tx.getPaymentMethod());
        assertEquals(1, tx.getItems().size());
        assertEquals("4 in 1 Travel Brush", tx.getItems().get(0).getProduct().getName());
        assertEquals(0, new BigDecimal("659.00").compareTo(tx.getSubtotal()));
        assertEquals(0, new BigDecimal("118.62").compareTo(tx.getTax()));
        assertEquals(0, new BigDecimal("777.62").compareTo(tx.getTotal()));
    }
}
