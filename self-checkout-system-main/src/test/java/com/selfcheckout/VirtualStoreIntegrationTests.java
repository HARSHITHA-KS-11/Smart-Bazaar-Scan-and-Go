package com.selfcheckout;

import com.selfcheckout.entity.Product;
import com.selfcheckout.repository.ProductRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class VirtualStoreIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ProductRepository productRepository;

    @Test
    void virtualStoreRouteRequiresLoginAndRendersWhenAuthenticated() throws Exception {
        mockMvc.perform(get("/virtual-store"))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("/login"));

        MockHttpSession session = new MockHttpSession();
        session.setAttribute("userId", 1L);
        session.setAttribute("userName", "Test Customer");

        mockMvc.perform(get("/virtual-store").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("SMART BAZAAR")))
                .andExpect(content().string(containsString("virtual-store.js")));
    }

    @Test
    void productApiReturnsRealMysqlProducts() throws Exception {
        mockMvc.perform(get("/api/products"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(100))))
                .andExpect(jsonPath("$[?(@.name == 'Milk')].price", hasItem(60.0)))
                .andExpect(jsonPath("$[?(@.name == 'Apple')].category", hasItem("Fruits")))
                .andExpect(jsonPath("$[?(@.name == 'Tomato')].category", hasItem("Vegetables")))
                .andExpect(jsonPath("$[?(@.name == 'Rice (1 kg)')].category", hasItem("Grocery")));

        Product milk = productRepository.findByBarcode("1").orElseThrow();
        mockMvc.perform(get("/api/products/" + milk.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Milk"))
                .andExpect(jsonPath("$.barcode").value("1"));
    }

    @Test
    void cartPreventsDuplicateRowsAndEnforcesStockLimit() throws Exception {
        Product milk = productRepository.findByBarcode("1").orElseThrow();
        MockHttpSession session = new MockHttpSession();

        // Add 2 units, then 1 more -> should merge into 1 cart item with qty=3
        mockMvc.perform(post("/api/cart/add/" + milk.getId()).param("qty", "2").session(session))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/cart/add/" + milk.getId()).param("qty", "1").session(session))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/cart").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].quantity").value(3))
                .andExpect(jsonPath("$.itemCount").value(3))
                .andExpect(jsonPath("$.subtotal").value(180.0));

        // Attempting to exceed stockQty must be rejected with 400
        mockMvc.perform(post("/api/cart/add/" + milk.getId())
                        .param("qty", String.valueOf(milk.getStockQty() + 10))
                        .session(session))
                .andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("available in stock")));
    }

    @Test
    void existingScanEndpointStillWorks() throws Exception {
        mockMvc.perform(get("/api/scan/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Milk"));
    }

    @Test
    void voiceSearchHandlesPunctuationAndCaseInsensitivePartialMatches() throws Exception {
        mockMvc.perform(get("/api/products/search").param("name", "Milk"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$[0].name").value("Milk"))
                .andExpect(jsonPath("$[0].imagePath").value("milk.jpg"));

        mockMvc.perform(get("/api/products/search").param("name", "Milk."))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$[0].name").value("Milk"));

        mockMvc.perform(get("/api/products/search").param("name", "  dairy   milk! "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", hasItem(containsString("Dairy Milk"))));

        mockMvc.perform(get("/api/products/search").param("name", "nonexistentproductxyz"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }
}
