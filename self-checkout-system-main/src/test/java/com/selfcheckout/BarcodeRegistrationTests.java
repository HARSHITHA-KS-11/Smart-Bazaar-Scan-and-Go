package com.selfcheckout;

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
class BarcodeRegistrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void allFourRegisteredEan13BarcodesReturnExpectedProductsAndAddToCart() throws Exception {
        MockHttpSession session = new MockHttpSession();

        String[][] expected = {
            {"8901719117206", "Parle Platina Hide & Seek Caffe Mocha", "30.0", "Snacks", "hide_and_seek_caffe_mocha.jpg"},
            {"7622202346385", "Cadbury Dairy Milk Chocolate", "100.0", "Snacks", "cadbury_dairy_milk.jpg"},
            {"7622202326080", "Cadbury Dairy Milk Silk Oreo", "215.0", "Snacks", "cadbury_silk_oreo.jpg"},
            {"8908022836596", "Re'equil Ultra Matte Dry Touch Sunscreen", "25.0", "Personal Care", "reequil_sunscreen.jpg"},
            {"8901030983658", "Lakme Face Powder", "225.0", "Personal Care", "lakme_face_powder.jpg"}
        };

        for (String[] row : expected) {
            String resBody = mockMvc.perform(get("/api/scan/" + row[0]))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.barcode").value(row[0]))
                    .andExpect(jsonPath("$.name").value(row[1]))
                    .andExpect(jsonPath("$.price").value(Double.parseDouble(row[2])))
                    .andExpect(jsonPath("$.category").value(row[3]))
                    .andExpect(jsonPath("$.imagePath").value(row[4]))
                    .andExpect(jsonPath("$.stockQty").value(greaterThan(0)))
                    .andReturn()
                    .getResponse()
                    .getContentAsString();

            // Extract product id from JSON response and test adding to cart
            String idStr = resBody.replaceAll(".*\"id\"\\s*:\\s*(\\d+).*", "$1");
            mockMvc.perform(post("/api/cart/add/" + idStr).session(session))
                    .andExpect(status().isOk());
        }

        // Re'equil unit check
        mockMvc.perform(get("/api/scan/8908022836596"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unit").value("6 g"));

        // Verify all 5 items are in the session cart (30 + 100 + 215 + 25 + 225 = 595.0)
        mockMvc.perform(get("/api/cart").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(5)))
                .andExpect(jsonPath("$.subtotal").value(595.0));
    }

    @Test
    void newlyAddedThreeBarcodeProductsServeImagesAndCalculateCartTotalsCorrectly() throws Exception {
        MockHttpSession session = new MockHttpSession();

        String[][] expected = {
            {"8906033532964", "Snapin Oregano Pizza Seasoning", "55.0", "Groceries", "Pack (10 sachets)", "snapin-oregano.jpg"},
            {"8901764032912", "Sprite Lemon-Lime", "20.0", "Beverages", "Bottle", "sprite-lemon-lime.jpg"},
            {"8901262020244", "Amul Cheese Block (200 g)", "129.0", "Dairy Products", "200 g", "amul-cheese-block.jpg"}
        };

        for (String[] row : expected) {
            String resBody = mockMvc.perform(get("/api/scan/" + row[0]))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.barcode").value(row[0]))
                    .andExpect(jsonPath("$.name").value(row[1]))
                    .andExpect(jsonPath("$.price").value(Double.parseDouble(row[2])))
                    .andExpect(jsonPath("$.category").value(row[3]))
                    .andExpect(jsonPath("$.unit").value(row[4]))
                    .andExpect(jsonPath("$.imagePath").value(row[5]))
                    .andExpect(jsonPath("$.stockQty").value(greaterThan(0)))
                    .andReturn()
                    .getResponse()
                    .getContentAsString();

            mockMvc.perform(get("/images/products/" + row[5]))
                    .andExpect(status().isOk());

            String idStr = resBody.replaceAll(".*\"id\"\\s*:\\s*(\\d+).*", "$1");
            mockMvc.perform(post("/api/cart/add/" + idStr).session(session))
                    .andExpect(status().isOk());
        }

        // Verify subtotal (55 + 20 + 129 = 204.0), GST 18% (36.72), and grand total (240.72)
        mockMvc.perform(get("/api/cart").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(3)))
                .andExpect(jsonPath("$.itemCount").value(3))
                .andExpect(jsonPath("$.subtotal").value(closeTo(204.0, 0.01)))
                .andExpect(jsonPath("$.tax").value(closeTo(36.72, 0.01)))
                .andExpect(jsonPath("$.total").value(closeTo(240.72, 0.01)));
    }

    @Test
    void unregisteredAndInvalidBarcodesAreRejectedCleanly() throws Exception {
        mockMvc.perform(get("/api/scan/9999999999999"))
                .andExpect(status().isNotFound())
                .andExpect(content().string(containsString("Barcode not registered")));

        mockMvc.perform(get("/api/scan/abc123"))
                .andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("Invalid barcode format")));
    }
}
