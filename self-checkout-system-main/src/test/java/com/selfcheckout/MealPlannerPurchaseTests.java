package com.selfcheckout;

import com.selfcheckout.entity.Dish;
import com.selfcheckout.entity.Product;
import com.selfcheckout.model.MealIngredientPlan;
import com.selfcheckout.model.RecipeSection;
import com.selfcheckout.repository.ProductRepository;
import com.selfcheckout.service.MealPlannerService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.emptyOrNullString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class MealPlannerPurchaseTests {

    @Autowired
    private MealPlannerService mealPlannerService;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private MockMvc mockMvc;

    @Test
    void chickenBiryaniMatchesEveryRecipeIngredientToMysqlCatalogWithoutInventingStockOrPrices() throws Exception {
        Dish chickenBiryani = mealPlannerService.searchDishes("Chicken Biryani").get(0);
        List<RecipeSection> sections = mealPlannerService.buildCookbookSections(chickenBiryani, 4);

        assertEquals(2, sections.size());
        assertEquals("For the chicken marinade:", sections.get(0).getHeading());
        assertEquals(List.of(
                "4 tablespoons vegetable oil, divided",
                "4 small potatoes, peeled and halved",
                "2 large onions, finely chopped",
                "2 cloves garlic, minced",
                "1 tablespoon minced fresh ginger root",
                "2 medium tomatoes, peeled and chopped",
                "1 teaspoon salt",
                "½ teaspoon ground turmeric"
        ), sections.get(0).getLines());

        assertEquals("Rice:", sections.get(1).getHeading());
        assertEquals(List.of(
                "1 pound basmati rice",
                "2½ tablespoons vegetable oil",
                "1 large onion, diced",
                "5 pods cardamom",
                "3 whole cloves",
                "1 pinch powdered saffron",
                "4 cups chicken stock"
        ), sections.get(1).getLines());

        List<MealIngredientPlan> plan = mealPlannerService.buildPurchasePlan(chickenBiryani, 4);
        // Every ingredient in Chicken Biryani is now listed in smart_bazaar.products
        for (MealIngredientPlan item : plan) {
            assertNotNull(item.getMatchedProductName(), "Unmatched Chicken Biryani ingredient: " + item.getIngredientName());
            assertNotEquals("Product Not Listed", item.getAvailabilityStatus());
            assertNotEquals("Out of Stock", item.getAvailabilityStatus());
        }

        // Verified packaged items calculate packs & leftovers accurately
        MealIngredientPlan oil = plan.stream()
                .filter(i -> "Cooking Oil (1 L)".equals(i.getMatchedProductName()))
                .findFirst().orElseThrow();
        assertEquals("Available", oil.getAvailabilityStatus());
        assertEquals(1, oil.getPacksToPurchase());
        assertEquals(0, new BigDecimal("180.00").compareTo(oil.getTotalPurchaseCost()));

        MealIngredientPlan salt = plan.stream()
                .filter(i -> "Salt (1 kg)".equals(i.getMatchedProductName()))
                .findFirst().orElseThrow();
        assertEquals("Available", salt.getAvailabilityStatus());
        assertEquals(1, salt.getPacksToPurchase());
        assertEquals("995 g", salt.getRemainingQuantityDisplay());

        // Newly cataloged ingredients have pack sizes populated and keep NULL price/stock -> Standard Catalog Size
        MealIngredientPlan garlic = plan.stream()
                .filter(i -> "Garlic".equals(i.getMatchedProductName()))
                .findFirst().orElseThrow();
        assertEquals("Standard Catalog Size", garlic.getAvailabilityStatus());
        assertEquals("100 g", garlic.getRetailPackSizeDisplay());
        assertEquals(1, garlic.getPacksToPurchase());
        assertEquals("90 g", garlic.getRemainingQuantityDisplay());
        assertFalse(garlic.isPackSizeVerified());
        assertTrue(garlic.isHasPackCalculation());
        assertNull(garlic.getProductPrice());

        // Pre-seeded ingredients with valid prices now also compute packs, costs & leftovers
        MealIngredientPlan potato = plan.stream()
                .filter(i -> "Potato".equals(i.getMatchedProductName()))
                .findFirst().orElseThrow();
        assertEquals("Available", potato.getAvailabilityStatus());
        assertEquals("1 kg", potato.getRetailPackSizeDisplay());
        assertEquals(1, potato.getPacksToPurchase());
        assertEquals(0, new BigDecimal("40.00").compareTo(potato.getTotalPurchaseCost()));
        assertEquals("600 g", potato.getRemainingQuantityDisplay());

        MealIngredientPlan cardamom = plan.stream()
                .filter(i -> "Cardamom".equals(i.getMatchedProductName()))
                .findFirst().orElseThrow();
        assertEquals("Available", cardamom.getAvailabilityStatus());
        assertEquals("50 g", cardamom.getRetailPackSizeDisplay());
        assertEquals(1, cardamom.getPacksToPurchase());
        assertEquals("49 g", cardamom.getRemainingQuantityDisplay());

        MockHttpSession session = new MockHttpSession();
        session.setAttribute("userId", 1L);
        session.setAttribute("userName", "Planner Tester");

        mockMvc.perform(post("/generate-meal")
                        .param("dishName", "Chicken Biryani")
                        .param("preference", "Non-Vegetarian")
                        .param("people", "4")
                        .param("budget", "900")
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("<table"))))
                .andExpect(content().string(not(containsString("Pack size unavailable"))))
                .andExpect(content().string(not(containsString("Price/stock verification pending"))))
                .andExpect(content().string(containsString("For the chicken marinade:")))
                .andExpect(content().string(containsString("½ teaspoon ground turmeric")))
                .andExpect(content().string(containsString("2½ tablespoons vegetable oil")))
                .andExpect(content().string(containsString("Standard Catalog Size")));
    }

    @Test
    void everyProductInCatalogHasPackSizeAndApiExposesPackSize() throws Exception {
        List<Product> allProducts = productRepository.findAll();
        assertFalse(allProducts.isEmpty());
        for (Product p : allProducts) {
            assertNotNull(p.getPackSize(), "Missing packSize for product: " + p.getName());
            assertFalse(p.getPackSize().isBlank(), "Blank packSize for product: " + p.getName());
            assertNotNull(p.getPackSizeVerified(), "Missing packSizeVerified for product: " + p.getName());
        }

        // Verify /api/products returns packSize and packSizeSource fields
        mockMvc.perform(get("/api/products"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].packSize", not(emptyOrNullString())))
                .andExpect(jsonPath("$[0].packSizeSource", not(emptyOrNullString())));

        // Verify all 6 recipes resolve every single ingredient with pack calculation (no "Pack size unavailable")
        for (Dish dish : mealPlannerService.getAllDishes()) {
            List<MealIngredientPlan> dishPlan = mealPlannerService.buildPurchasePlan(dish, dish.getBaseServings());
            for (MealIngredientPlan item : dishPlan) {
                assertNotNull(item.getMatchedProductName(), "Unmatched ingredient " + item.getIngredientName() + " in " + dish.getName());
                assertTrue(item.isHasPackCalculation(), "Missing pack calculation for " + item.getIngredientName() + " in " + dish.getName());
                assertNotEquals("Pack size unavailable", item.getRetailPackSizeDisplay());
                assertNotEquals("Price/stock verification pending", item.getRetailPackSizeDisplay());
                assertNotNull(item.getPacksToPurchase());
            }
        }
    }

    @Test
    void comprehensiveCatalogIncludesProduceSpicesGroceriesWithoutDuplicatesOrInventedValues() {
        List<Product> allProducts = productRepository.findAll();
        Set<String> seenNames = new HashSet<>();
        for (Product p : allProducts) {
            String norm = p.getName().trim().toLowerCase(Locale.ROOT);
            assertTrue(seenNames.add(norm), "Duplicate product detected: " + p.getName());
        }

        // Spot-check all requested product groups
        List<String> expectedNames = List.of(
                // Chicken Biryani essentials & herbs
                "Garlic", "Ginger", "Mint Leaves", "Coriander Leaves", "Lemon",
                "Chicken", "Basmati Rice", "Bay Leaves", "Star Anise", "Cumin Powder",
                "Biryani Masala", "Black Pepper Powder", "Saffron", "Vegetable Oil", "Chicken Stock",
                // Vegetables
                "Sweet Potato", "Green Peas", "Broccoli", "Cucumber", "Beetroot", "Radish", "Capsicum", "Okra",
                "Bottle Gourd", "Bitter Gourd", "Ridge Gourd", "Pumpkin", "Drumstick", "Mushroom",
                // Fruits
                "Muskmelon", "Pear", "Kiwi", "Strawberry", "Sweet Lime", "Coconut", "Chikoo",
                // Groceries, Pulses & Dry Fruits
                "Sona Masoori Rice", "Brown Rice", "Maida (Refined Flour)", "Ragi Flour", "Masoor Dal",
                "Jaggery", "Almonds", "Whole Wheat Bread", "Fresh Cream", "Dosa Batter",
                // Spices & Masalas
                "Kashmiri Chilli Powder", "Chicken Masala", "Sambar Powder", "Rasam Powder",
                "Fennel Seeds", "Fenugreek Seeds", "Ajwain", "Nutmeg", "Mace", "Hing (Asafoetida)", "Kasuri Methi"
        );

        for (String expected : expectedNames) {
            Product prod = allProducts.stream()
                    .filter(p -> p.getName().equalsIgnoreCase(expected))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("Missing catalog product: " + expected));

            // New catalog items must NOT invent barcode, price, or stockQty
            assertNull(prod.getBarcode(), "Barcode must stay null until verified for " + expected);
            assertNull(prod.getPrice(), "Price must stay null until verified for " + expected);
            assertNull(prod.getStockQty(), "StockQty must stay null until verified for " + expected);
            assertEquals("PENDING_VERIFICATION", prod.getVerificationStatus());
        }
    }

    @Test
    void detectsOutOfStockAndProductNotListedStatusesSeparately() {
        Product rice = productRepository.findByBarcode("8").orElseThrow();
        int originalStock = rice.getStockQty();
        try {
            rice.setStockQty(0);
            productRepository.saveAndFlush(rice);

            Dish unlistedOrZeroDish = new Dish("Custom Check", "Main", "Vegetarian", 1, List.of(
                    new com.selfcheckout.entity.Ingredient("Rice", 0.2, "kg", 15),
                    new com.selfcheckout.entity.Ingredient("Exotic Dragon Truffle", 10, "g", 50)
            ));
            List<MealIngredientPlan> plan = mealPlannerService.buildPurchasePlan(unlistedOrZeroDish, 1);

            assertEquals("Out of Stock", plan.get(0).getAvailabilityStatus());
            assertEquals("Product Not Listed", plan.get(1).getAvailabilityStatus());
        } finally {
            rice.setStockQty(originalStock);
            productRepository.saveAndFlush(rice);
        }
    }

    @Test
    void calculatesRealSupermarketPacksLeftoversAndLeavesCartEmpty() throws Exception {
        Dish eggFriedRice = mealPlannerService.searchDishes("Egg Fried Rice").get(0);
        List<MealIngredientPlan> plan2 = mealPlannerService.buildPurchasePlan(eggFriedRice, 2);

        MealIngredientPlan rice = plan2.stream().filter(i -> "Rice (1 kg)".equals(i.getMatchedProductName())).findFirst().orElseThrow();
        assertTrue(rice.isAvailable());
        assertEquals("Available", rice.getAvailabilityStatus());
        assertEquals("1 kg", rice.getRetailPackSizeDisplay());
        assertEquals(1, rice.getPacksToPurchase());
        assertEquals(0, new BigDecimal("75.00").compareTo(rice.getTotalPurchaseCost()));
        assertEquals("700 g", rice.getRemainingQuantityDisplay());

        MealIngredientPlan eggs = plan2.stream().filter(i -> "Eggs (12 pcs)".equals(i.getMatchedProductName())).findFirst().orElseThrow();
        assertEquals("Available", eggs.getAvailabilityStatus());
        assertEquals(1, eggs.getPacksToPurchase());
        assertEquals("8 pcs", eggs.getRemainingQuantityDisplay());

        List<MealIngredientPlan> plan8 = mealPlannerService.buildPurchasePlan(eggFriedRice, 8);
        MealIngredientPlan rice8 = plan8.stream().filter(i -> "Rice (1 kg)".equals(i.getMatchedProductName())).findFirst().orElseThrow();
        assertEquals(2, rice8.getPacksToPurchase());
        assertEquals(0, new BigDecimal("150.00").compareTo(rice8.getTotalPurchaseCost()));
        assertEquals("800 g", rice8.getRemainingQuantityDisplay());

        MockHttpSession session = new MockHttpSession();
        session.setAttribute("userId", 1L);
        session.setAttribute("userName", "Planner Tester");

        mockMvc.perform(post("/generate-meal")
                        .param("dishName", "Egg Fried Rice")
                        .param("preference", "Non-Vegetarian")
                        .param("people", "2")
                        .param("budget", "600")
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("<table"))))
                .andExpect(content().string(not(containsString("Pack size unavailable"))))
                .andExpect(content().string(containsString("Smart Bazaar Retail Pack")))
                .andExpect(content().string(containsString("Estimated Recipe Consumption Cost")))
                .andExpect(content().string(containsString("Actual Shopping Bill (Whole Packs)")))
                .andExpect(content().string(containsString("505.00")));

        mockMvc.perform(get("/api/cart").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(0)));
    }
}
