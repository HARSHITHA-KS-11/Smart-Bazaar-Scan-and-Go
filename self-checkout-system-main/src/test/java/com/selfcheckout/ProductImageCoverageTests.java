package com.selfcheckout;

import com.selfcheckout.entity.Product;
import com.selfcheckout.repository.ProductRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ProductImageCoverageTests {

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private MockMvc mockMvc;

    @Test
    void everyDatabaseProductHasValidExistingAndServableImage() throws Exception {
        List<Product> products = productRepository.findAll();
        assertTrue(products.size() >= 155, "Expected at least 155 products in MySQL, found " + products.size());

        Path imagesDir = Paths.get("src/main/resources/static/images/products");
        assertTrue(Files.isDirectory(imagesDir), "Products image directory missing");
        assertTrue(Files.exists(imagesDir.resolve("default_product.jpg")), "Default fallback image missing");

        for (Product p : products) {
            assertNotNull(p.getImagePath(), "Missing imagePath for product " + p.getId() + " (" + p.getName() + ")");
            assertFalse(p.getImagePath().isBlank(), "Blank imagePath for product " + p.getId() + " (" + p.getName() + ")");

            Path imgFile = imagesDir.resolve(p.getImagePath());
            assertTrue(Files.exists(imgFile), "Referenced image file missing on disk: " + imgFile);

            mockMvc.perform(get("/images/products/" + p.getImagePath()))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(get("/images/products/default_product.jpg"))
                .andExpect(status().isOk());
    }
}
