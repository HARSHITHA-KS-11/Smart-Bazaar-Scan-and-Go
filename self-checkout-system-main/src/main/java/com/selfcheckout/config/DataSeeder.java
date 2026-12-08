package com.selfcheckout.config;

import com.selfcheckout.entity.Product;
import com.selfcheckout.repository.ProductRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Component
public class DataSeeder implements CommandLineRunner {

    private static final Map<String, String> VERIFIED_PACK_SIZES = buildVerifiedPackSizes();
    private static final Map<String, String> STANDARD_CATALOG_PACK_SIZES = buildStandardCatalogPackSizes();

    private final ProductRepository productRepository;
    private final JdbcTemplate jdbcTemplate;

    public DataSeeder(ProductRepository productRepository, JdbcTemplate jdbcTemplate) {
        this.productRepository = productRepository;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) {
        ensureNullableCatalogColumns();

        //Dairy (1–7)
        addProduct("Milk", "1", new BigDecimal("60.00"), 35, "Dairy", "milk.jpg");
        addProduct("Bread", "2", new BigDecimal("40.00"), 42, "Bakery", "bread.jpg");
        addProduct("Eggs (12 pcs)", "3", new BigDecimal("120.00"), 28, "Dairy", "eggs_12_pcs.jpg");
        addProduct("Butter", "4", new BigDecimal("55.00"), 22, "Dairy", "butter.jpg");
        addProduct("Cheese", "5", new BigDecimal("180.00"), 18, "Dairy", "cheese.jpg");
        addProduct("Curd", "6", new BigDecimal("35.00"), 30, "Dairy", "curd.jpg");
        addProduct("Paneer", "7", new BigDecimal("95.00"), 20, "Dairy", "paneer.jpg");

        //Grocery (8–15)
        addProduct("Rice (1 kg)", "8", new BigDecimal("75.00"), 50, "Grocery", "rice.jpg");
        addProduct("Sugar (1 kg)", "9", new BigDecimal("48.00"), 40, "Grocery", "sugar.jpg");
        addProduct("Salt (1 kg)", "10", new BigDecimal("25.00"), 60, "Grocery", "salt_1kg.jpg");
        addProduct("Tea Powder", "11", new BigDecimal("140.00"), 24, "Beverages", "tea_powder.jpg");
        addProduct("Coffee Powder", "12", new BigDecimal("220.00"), 18, "Beverages", "coffee_powder.jpg");
        addProduct("Boost", "13", new BigDecimal("285.00"), 15, "Beverages", "boost.jpg");
        addProduct("Horlicks", "14", new BigDecimal("315.00"), 14, "Beverages", "horlicks.jpg");
        addProduct("Bournvita", "15", new BigDecimal("299.00"), 16, "Beverages", "bournvita.jpg");

        //Snacks (16–20)
        addProduct("Biscuits", "16", new BigDecimal("30.00"), 70, "Snacks", "biscuits.jpg");
        addProduct("Potato Chips", "17", new BigDecimal("20.00"), 80, "Snacks", "potato_chips.jpg");
        addProduct("Chocolate", "18", new BigDecimal("80.00"), 45, "Snacks", "chocolate.jpg");
        addProduct("Namkeen", "19", new BigDecimal("55.00"), 35, "Snacks", "namkeen.jpg");
        addProduct("Popcorn", "20", new BigDecimal("65.00"), 30, "Snacks", "popcorn.jpg");

        //Fruits (21–30)
        addProduct("Apple", "21", new BigDecimal("180.00"), 45, "Fruits", "apple.jpg");
        addProduct("Banana", "22", new BigDecimal("60.00"), 70, "Fruits", "banana.jpg");
        addProduct("Orange", "23", new BigDecimal("120.00"), 40, "Fruits", "orange.jpg");
        addProduct("Mango", "24", new BigDecimal("150.00"), 35, "Fruits", "mango.jpg");
        addProduct("Grapes", "25", new BigDecimal("90.00"), 28, "Fruits", "grapes.jpg");
        addProduct("Pomegranate", "26", new BigDecimal("220.00"), 20, "Fruits", "pomegranate.jpg");
        addProduct("Watermelon", "27", new BigDecimal("80.00"), 18, "Fruits", "watermelon.jpg");
        addProduct("Papaya", "28", new BigDecimal("55.00"), 22, "Fruits", "papaya.jpg");
        addProduct("Pineapple", "29", new BigDecimal("95.00"), 16, "Fruits", "pineapple.jpg");
        addProduct("Guava", "30", new BigDecimal("75.00"), 25, "Fruits", "guava.jpg");

        //Vegetables (31–40)
        addProduct("Tomato", "31", new BigDecimal("35.00"), 55, "Vegetables", "tomato.jpg");
        addProduct("Potato", "32", new BigDecimal("40.00"), 80, "Vegetables", "potato.jpg");
        addProduct("Onion", "33", new BigDecimal("45.00"), 75, "Vegetables", "onion.jpg");
        addProduct("Carrot", "34", new BigDecimal("60.00"), 38, "Vegetables", "carrot.jpg");
        addProduct("Beans", "35", new BigDecimal("70.00"), 30, "Vegetables", "beans.jpg");
        addProduct("Cabbage", "36", new BigDecimal("45.00"), 22, "Vegetables", "cabbage.jpg");
        addProduct("Cauliflower", "37", new BigDecimal("55.00"), 20, "Vegetables", "cauliflower.jpg");
        addProduct("Spinach", "38", new BigDecimal("25.00"), 28, "Vegetables", "spinach.jpg");
        addProduct("Brinjal", "39", new BigDecimal("48.00"), 26, "Vegetables", "brinjal.jpg");
        addProduct("Green Chilli", "40", new BigDecimal("30.00"), 40, "Vegetables", "green_chilli.jpg");

        //Personal Care (41–50)
        addProduct("Shampoo", "41", new BigDecimal("250.00"), 20, "Personal Care", "shampoo.jpg");
        addProduct("Soap", "42", new BigDecimal("35.00"), 60, "Personal Care", "soap.jpg");
        addProduct("Toothpaste", "43", new BigDecimal("110.00"), 35, "Personal Care", "toothpaste.jpg");
        addProduct("Toothbrush", "44", new BigDecimal("40.00"), 50, "Personal Care", "toothbrush.jpg");
        addProduct("Hair Oil", "45", new BigDecimal("160.00"), 22, "Personal Care", "hair_oil.jpg");
        addProduct("Face Wash", "46", new BigDecimal("180.00"), 18, "Personal Care", "face_wash.jpg");
        addProduct("Body Lotion", "47", new BigDecimal("220.00"), 16, "Personal Care", "body_lotion.jpg");
        addProduct("Hand Wash", "48", new BigDecimal("90.00"), 30, "Personal Care", "hand_wash.jpg");
        addProduct("Hand Sanitizer", "49", new BigDecimal("95.00"), 28, "Personal Care", "hand_sanitizer.jpg");
        addProduct("Shaving Cream", "50", new BigDecimal("140.00"), 20, "Personal Care", "shaving_cream.jpg");

        //Household (51–60)
        addProduct("Detergent Powder", "51", new BigDecimal("320.00"), 25, "Household", "detergent_powder.jpg");
        addProduct("Dishwash Liquid", "52", new BigDecimal("120.00"), 24, "Household", "dishwash_liquid.jpg");
        addProduct("Floor Cleaner", "53", new BigDecimal("180.00"), 20, "Household", "floor_cleaner.jpg");
        addProduct("Glass Cleaner", "54", new BigDecimal("150.00"), 18, "Household", "glass_cleaner.jpg");
        addProduct("Toilet Cleaner", "55", new BigDecimal("135.00"), 18, "Household", "toilet_cleaner.jpg");
        addProduct("Garbage Bags", "56", new BigDecimal("90.00"), 30, "Household", "garbage_bags.jpg");
        addProduct("Aluminium Foil", "57", new BigDecimal("110.00"), 22, "Household", "aluminium_foil.jpg");
        addProduct("Plastic Wrap", "58", new BigDecimal("95.00"), 20, "Household", "plastic_wrap.jpg");
        addProduct("Tissue Paper", "59", new BigDecimal("80.00"), 35, "Household", "tissue_paper.jpg");
        addProduct("Paper Towels", "60", new BigDecimal("140.00"), 18, "Household", "paper_towels.jpg");

        //Beverages (61–70)
        addProduct("Mineral Water", "61", new BigDecimal("20.00"), 80, "Beverages", "mineral_water.jpg");
        addProduct("Soft Drink", "62", new BigDecimal("45.00"), 50, "Beverages", "soft_drink.jpg");
        addProduct("Orange Juice", "63", new BigDecimal("95.00"), 25, "Beverages", "orange_juice.jpg");
        addProduct("Apple Juice", "64", new BigDecimal("110.00"), 22, "Beverages", "apple_juice.jpg");
        addProduct("Energy Drink", "65", new BigDecimal("125.00"), 20, "Beverages", "energy_drink.jpg");
        addProduct("Green Tea", "66", new BigDecimal("240.00"), 18, "Beverages", "green_tea.jpg");
        addProduct("Black Tea", "67", new BigDecimal("180.00"), 20, "Beverages", "black_tea.jpg");
        addProduct("Lemon Juice", "68", new BigDecimal("70.00"), 25, "Beverages", "lemon_juice.jpg");
        addProduct("Coconut Water", "69", new BigDecimal("50.00"), 30, "Beverages", "coconut_water.jpg");
        addProduct("Cold Coffee", "70", new BigDecimal("85.00"), 24, "Beverages", "cold_coffee.jpg");

        //Packaged Foods (71–80)
        addProduct("Instant Noodles", "71", new BigDecimal("20.00"), 60, "Packaged Foods", "instant_noodles.jpg");
        addProduct("Pasta", "72", new BigDecimal("90.00"), 35, "Packaged Foods", "pasta.jpg");
        addProduct("Macaroni", "73", new BigDecimal("85.00"), 30, "Packaged Foods", "macaroni.jpg");
        addProduct("Corn Flakes", "74", new BigDecimal("180.00"), 20, "Packaged Foods", "corn_flakes.jpg");
        addProduct("Oats", "75", new BigDecimal("160.00"), 22, "Packaged Foods", "oats.jpg");
        addProduct("Tomato Ketchup", "76", new BigDecimal("120.00"), 26, "Packaged Foods", "tomato_ketchup.jpg");
        addProduct("Mayonnaise", "77", new BigDecimal("170.00"), 18, "Packaged Foods", "mayonnaise.jpg");
        addProduct("Jam", "78", new BigDecimal("150.00"), 20, "Packaged Foods", "jam.jpg");
        addProduct("Peanut Butter", "79", new BigDecimal("220.00"), 16, "Packaged Foods", "peanut_butter.jpg");
        addProduct("Honey", "80", new BigDecimal("260.00"), 15, "Packaged Foods", "honey.jpg");

        //Spices (81 - 90)
        addProduct("Turmeric Powder", "81", new BigDecimal("45.00"), 40, "Spices", "turmeric_powder.jpg");
        addProduct("Red Chilli Powder", "82", new BigDecimal("55.00"), 38, "Spices", "red_chilli_powder.jpg");
        addProduct("Coriander Powder", "83", new BigDecimal("48.00"), 35, "Spices", "coriander_powder.jpg");
        addProduct("Garam Masala", "84", new BigDecimal("75.00"), 30, "Spices", "garam_masala.jpg");
        addProduct("Black Pepper", "85", new BigDecimal("95.00"), 22, "Spices", "black_pepper.jpg");
        addProduct("Cumin Seeds", "86", new BigDecimal("80.00"), 25, "Spices", "cumin_seeds.jpg");
        addProduct("Mustard Seeds", "87", new BigDecimal("40.00"), 28, "Spices", "mustard_seeds.jpg");
        addProduct("Cardamom", "88", new BigDecimal("180.00"), 18, "Spices", "cardamom.jpg");
        addProduct("Cloves", "89", new BigDecimal("150.00"), 16, "Spices", "cloves.jpg");
        addProduct("Cinnamon", "90", new BigDecimal("120.00"), 20, "Spices", "cinnamon.jpg");

        //Pulses (91 - 96)
        addProduct("Toor Dal", "91", new BigDecimal("140.00"), 35, "Pulses", "toor_dal.jpg");
        addProduct("Moong Dal", "92", new BigDecimal("130.00"), 32, "Pulses", "moong_dal.jpg");
        addProduct("Urad Dal", "93", new BigDecimal("145.00"), 30, "Pulses", "urad_dal.jpg");
        addProduct("Chana Dal", "94", new BigDecimal("125.00"), 28, "Pulses", "chana_dal.jpg");
        addProduct("Rajma", "95", new BigDecimal("160.00"), 22, "Pulses", "rajma.jpg");
        addProduct("Chickpeas", "96", new BigDecimal("120.00"), 30, "Pulses", "chickpeas.jpg");

        //Grocery (97 - 98)
        addProduct("Cooking Oil (1 L)", "97", new BigDecimal("180.00"), 24, "Grocery", "cooking_oil.jpg");
        addProduct("Sunflower Oil (1 L)", "98", new BigDecimal("210.00"), 20, "Grocery", "oil.jpg");

        //Dairy (99)
        addProduct("Ghee (500 ml)", "99", new BigDecimal("320.00"), 18, "Dairy", "ghee.jpg");

        //Grocery (100)
        addProduct("Wheat Flour (5 kg)", "100", new BigDecimal("280.00"), 26, "Grocery", "wheat_flour.jpg");

        // ==========================================
        // Frozen Foods (101-110)
        // ==========================================
        addProduct("Frozen Peas", "101", new BigDecimal("120.00"), 25, "Frozen Foods", "frozen_peas.jpg");
        addProduct("Sweet Corn", "102", new BigDecimal("90.00"), 30, "Frozen Foods", "sweet_corn.jpg");
        addProduct("French Fries", "103", new BigDecimal("150.00"), 20, "Frozen Foods", "french_fries.jpg");
        addProduct("Veg Nuggets", "104", new BigDecimal("180.00"), 15, "Frozen Foods", "veg_nuggets.jpg");
        addProduct("Chicken Nuggets", "105", new BigDecimal("220.00"), 18, "Frozen Foods", "chicken_nuggets.jpg");
        addProduct("Frozen Paratha", "106", new BigDecimal("110.00"), 25, "Frozen Foods", "frozen_paratha.jpg");
        addProduct("Frozen Pizza", "107", new BigDecimal("280.00"), 12, "Frozen Foods", "frozen_pizza.jpg");
        addProduct("Frozen Samosa", "108", new BigDecimal("160.00"), 20, "Frozen Foods", "frozen_samosa.jpg");
        addProduct("Frozen Spring Rolls", "109", new BigDecimal("190.00"), 18, "Frozen Foods", "frozen_spring_rolls.jpg");
        addProduct("Frozen Mixed Vegetables", "110", new BigDecimal("140.00"), 22, "Frozen Foods", "frozen_mixed_vegetables.jpg");

        // ==========================================
        // Ice Creams (111-120)
        // ==========================================
        addProduct("Vanilla Ice Cream", "111", new BigDecimal("120.00"), 20, "Ice Creams", "vanilla_ice_cream.jpg");
        addProduct("Chocolate Ice Cream", "112", new BigDecimal("140.00"), 18, "Ice Creams", "chocolate_ice_cream.jpg");
        addProduct("Strawberry Ice Cream", "113", new BigDecimal("130.00"), 16, "Ice Creams", "strawberry_ice_cream.jpg");
        addProduct("Butterscotch Ice Cream", "114", new BigDecimal("145.00"), 18, "Ice Creams", "butterscotch_ice_cream.jpg");
        addProduct("Mango Ice Cream", "115", new BigDecimal("135.00"), 15, "Ice Creams", "mango_ice_cream.jpg");
        addProduct("Kulfi", "116", new BigDecimal("40.00"), 35, "Ice Creams", "kulfi.jpg");
        addProduct("Choco Bar", "117", new BigDecimal("35.00"), 40, "Ice Creams", "choco_bar.jpg");
        addProduct("Cassata", "118", new BigDecimal("60.00"), 22, "Ice Creams", "cassata.jpg");
        addProduct("Family Pack Vanilla", "119", new BigDecimal("260.00"), 10, "Ice Creams", "family_pack_vanilla.jpg");
        addProduct("Family Pack Chocolate", "120", new BigDecimal("280.00"), 10, "Ice Creams", "family_pack_chocolate.jpg");

        // ==========================================
        // Baby Care (121-130)
        // ==========================================
        addProduct("Baby Diapers", "121", new BigDecimal("499.00"), 18, "Baby Care", "baby_diapers.jpg");
        addProduct("Baby Wipes", "122", new BigDecimal("180.00"), 25, "Baby Care", "baby_wipes.jpg");
        addProduct("Baby Soap", "123", new BigDecimal("65.00"), 30, "Baby Care", "baby_soap.jpg");
        addProduct("Baby Shampoo", "124", new BigDecimal("220.00"), 20, "Baby Care", "baby_shampoo.jpg");
        addProduct("Baby Powder", "125", new BigDecimal("140.00"), 22, "Baby Care", "baby_powder.jpg");
        addProduct("Baby Lotion", "126", new BigDecimal("250.00"), 18, "Baby Care", "baby_lotion.jpg");
        addProduct("Baby Oil", "127", new BigDecimal("190.00"), 20, "Baby Care", "baby_oil.jpg");
        addProduct("Baby Feeding Bottle", "128", new BigDecimal("150.00"), 15, "Baby Care", "baby_feeding_bottle.jpg");
        addProduct("Baby Cereal", "129", new BigDecimal("320.00"), 12, "Baby Care", "baby_cereal.jpg");
        addProduct("Baby Toothbrush", "130", new BigDecimal("55.00"), 30, "Baby Care", "baby_toothbrush.jpg");

        // ==========================================
        // Pet Care (131-140)
        // ==========================================
        addProduct("Dog Food", "131", new BigDecimal("450.00"), 18, "Pet Care", "dog_food.jpg");
        addProduct("Cat Food", "132", new BigDecimal("420.00"), 18, "Pet Care", "cat_food.jpg");
        addProduct("Dog Biscuits", "133", new BigDecimal("180.00"), 20, "Pet Care", "dog_biscuits.jpg");
        addProduct("Cat Litter", "134", new BigDecimal("350.00"), 15, "Pet Care", "cat_litter.jpg");
        addProduct("Pet Shampoo", "135", new BigDecimal("240.00"), 16, "Pet Care", "pet_shampoo.jpg");
        addProduct("Pet Bowl", "136", new BigDecimal("180.00"), 20, "Pet Care", "pet_bowl.jpg");
        addProduct("Dog Leash", "137", new BigDecimal("280.00"), 15, "Pet Care", "dog_leash.jpg");
        addProduct("Pet Toys", "138", new BigDecimal("120.00"), 30, "Pet Care", "pet_toys.jpg");
        addProduct("Bird Feed", "139", new BigDecimal("150.00"), 25, "Pet Care", "bird_feed.jpg");
        addProduct("Fish Food", "140", new BigDecimal("110.00"), 25, "Pet Care", "fish_food.jpg");

        // ==========================================
        // Stationery (141-150)
        // ==========================================
        addProduct("Notebook", "141", new BigDecimal("60.00"), 50, "Stationery", "notebook.jpg");
        addProduct("Pen", "142", new BigDecimal("20.00"), 100, "Stationery", "pen.jpg");
        addProduct("Pencil", "143", new BigDecimal("10.00"), 120, "Stationery", "pencil.jpg");
        addProduct("Eraser", "144", new BigDecimal("8.00"), 100, "Stationery", "eraser.jpg");
        addProduct("Sharpener", "145", new BigDecimal("12.00"), 80, "Stationery", "sharpener.jpg");
        addProduct("Scale", "146", new BigDecimal("15.00"), 70, "Stationery", "scale.jpg");
        addProduct("Marker", "147", new BigDecimal("35.00"), 60, "Stationery", "marker.jpg");
        addProduct("Glue Stick", "148", new BigDecimal("40.00"), 45, "Stationery", "glue_stick.jpg");
        addProduct("Stapler", "149", new BigDecimal("120.00"), 25, "Stationery", "stapler.jpg");
        addProduct("Highlighter", "150", new BigDecimal("50.00"), 40, "Stationery", "highlighter.jpg");

        // ==========================================
        // Registered Physical EAN-13 Products
        // ==========================================
        addProduct("Parle Platina Hide & Seek Caffe Mocha", "8901719117206",
                new BigDecimal("30.00"), 25, "Snacks", null, "hide_and_seek_caffe_mocha.jpg");
        addProduct("Cadbury Dairy Milk Chocolate", "7622202346385",
                new BigDecimal("100.00"), 25, "Snacks", null, "cadbury_dairy_milk.jpg");
        addProduct("Cadbury Dairy Milk Silk Oreo", "7622202326080",
                new BigDecimal("215.00"), 25, "Snacks", null, "cadbury_silk_oreo.jpg");
        addProduct("Re'equil Ultra Matte Dry Touch Sunscreen", "8908022836596",
                new BigDecimal("25.00"), 25, "Personal Care", "6 g", "reequil_sunscreen.jpg");
        addProduct("Lakme Face Powder", "8901030983658",
                new BigDecimal("225.00"), 25, "Personal Care", null, "lakme_face_powder.jpg");
        addProduct("Snapin Oregano Pizza Seasoning", "8906033532964",
                new BigDecimal("55.00"), 25, "Groceries", "Pack (10 sachets)", "snapin-oregano.jpg");
        addProduct("Sprite Lemon-Lime", "8901764032912",
                new BigDecimal("20.00"), 25, "Beverages", "Bottle", "sprite-lemon-lime.jpg");
        addProduct("Amul Cheese Block (200 g)", "8901262020244",
                new BigDecimal("129.00"), 25, "Dairy Products", "200 g", "amul-cheese-block.jpg");
        addProduct("4 in 1 Travel Brush", "8904386109406",
                new BigDecimal("659.00"), 25, "Personal Care / Beauty", "50 g", "BS03", "travel-brush-4in1.jpg");

        // ==========================================
        // Comprehensive Catalog (Chicken Biryani + Vegetables + Fruits + Groceries + Masalas)
        // Barcode, price and stock remain NULL (pending verification) until verified in store.
        // ==========================================
        seedComprehensiveSupermarketCatalog();

        // Populate pack_size and pack_size_verified for all existing and newly seeded products
        // without overwriting valid existing prices, stock quantities, barcodes, or verified units.
        populateMissingPackSizes();
    }

    private void seedComprehensiveSupermarketCatalog() {
        List<Product> existingProducts = productRepository.findAll();
        Set<String> existingNames = new HashSet<>();
        for (Product p : existingProducts) {
            if (p.getName() != null) {
                existingNames.add(normalizeProductName(p.getName()));
            }
        }

        // Chicken Biryani core ingredients (missing from pre-seeded items) & fresh herbs/produce
        addUnverifiedCatalogProducts(existingNames, "Vegetables", List.of(
                "Garlic", "Ginger", "Mint Leaves", "Coriander Leaves",
                "Sweet Potato", "Green Peas", "Broccoli", "Cucumber",
                "Beetroot", "Radish", "Capsicum", "Red Capsicum",
                "Yellow Capsicum", "Okra", "Bottle Gourd", "Bitter Gourd",
                "Ridge Gourd", "Pumpkin", "Drumstick", "Sweet Corn (Fresh)",
                "Mushroom", "Curry Leaves", "Spring Onion", "Cluster Beans",
                "Snake Gourd", "Ash Gourd", "Raw Banana", "Turnip",
                "Zucchini", "Lettuce"
        ));

        // Meat & Poultry
        addUnverifiedCatalogProducts(existingNames, "Meat & Poultry", List.of(
                "Chicken", "Chicken Breast", "Chicken Curry Cut", "Mutton", "Fish Fillet"
        ));

        // Fruits
        addUnverifiedCatalogProducts(existingNames, "Fruits", List.of(
                "Lemon", "Muskmelon", "Pear", "Kiwi", "Strawberry",
                "Sweet Lime", "Coconut", "Chikoo", "Custard Apple",
                "Plum", "Peach", "Cherry", "Lychee", "Dragon Fruit",
                "Avocado", "Fig", "Dates", "Jackfruit"
        ));

        // Rice varieties, Flours, Millets, Oils, Sweeteners, Salts (Grocery)
        addUnverifiedCatalogProducts(existingNames, "Grocery", List.of(
                "Basmati Rice", "Sona Masoori Rice", "Brown Rice", "Idli Rice",
                "Poha (Flattened Rice)", "Puffed Rice", "Maida (Refined Flour)", "Besan (Gram Flour)",
                "Ragi Flour", "Jowar Flour", "Bajra Flour", "Foxtail Millet",
                "Little Millet", "Sooji (Semolina)", "Daliya (Broken Wheat)", "Rice Flour",
                "Cornflour", "Jaggery", "Brown Sugar", "Rock Salt",
                "Black Salt", "Vegetable Oil", "Mustard Oil", "Groundnut Oil",
                "Coconut Cooking Oil", "Olive Oil", "Sesame Oil"
        ));

        // Pulses & Legumes
        addUnverifiedCatalogProducts(existingNames, "Pulses", List.of(
                "Masoor Dal", "Green Moong Whole", "Black Urad Whole",
                "Kala Chana", "Kabuli Chana", "Lobia (Black-Eyed Peas)",
                "Soybean Chunks"
        ));

        // Dairy & Bakery additions
        addUnverifiedCatalogProducts(existingNames, "Dairy", List.of(
                "Toned Milk", "Cheese Slices", "Mozzarella Cheese",
                "Fresh Cream", "Condensed Milk", "Buttermilk"
        ));
        addUnverifiedCatalogProducts(existingNames, "Bakery", List.of(
                "Whole Wheat Bread", "Burger Buns", "Pav Buns",
                "Dosa Batter", "Idli Batter", "Pizza Base"
        ));

        // Packaged Foods, Condiments & Baking
        addUnverifiedCatalogProducts(existingNames, "Packaged Foods", List.of(
                "Chicken Stock", "Rolled Oats", "Muesli",
                "Whole Wheat Pasta", "Hakka Noodles", "Vermicelli",
                "Soy Sauce", "Vinegar", "Chilli Sauce",
                "Green Chutney", "Tamarind Paste", "Coconut Milk",
                "Baking Powder", "Baking Soda", "Vanilla Essence",
                "Cocoa Powder", "Yeast", "Custard Powder",
                "Papad", "Mango Pickle"
        ));

        // Dry Fruits & Nuts
        addUnverifiedCatalogProducts(existingNames, "Dry Fruits & Nuts", List.of(
                "Almonds", "Cashews", "Raisins", "Walnuts",
                "Pistachios", "Peanuts", "Chia Seeds", "Flax Seeds"
        ));

        // Beverages & Snacks additions
        addUnverifiedCatalogProducts(existingNames, "Beverages", List.of(
                "Filter Coffee", "Herbal Tea", "Masala Chai"
        ));
        addUnverifiedCatalogProducts(existingNames, "Snacks", List.of(
                "Khakhra", "Makhana", "Roasted Chana"
        ));

        // Whole Spices, Powdered Spices & Masalas
        addUnverifiedCatalogProducts(existingNames, "Spices", List.of(
                "Kashmiri Chilli Powder", "Cumin Powder", "Biryani Masala",
                "Chicken Masala", "Sambar Powder", "Rasam Powder",
                "Black Pepper Powder", "Pav Bhaji Masala", "Chole Masala",
                "Kitchen King Masala", "Meat Masala", "Chaat Masala",
                "Fennel Seeds", "Fenugreek Seeds", "Ajwain",
                "Bay Leaves", "Star Anise", "Nutmeg",
                "Mace", "Hing (Asafoetida)", "Kasuri Methi",
                "Saffron", "White Sesame Seeds", "Poppy Seeds",
                "Dry Ginger Powder", "Amchur (Dry Mango Powder)",
                "Coriander Seeds", "Whole Dry Red Chilli"
        ));
    }

    private void addUnverifiedCatalogProducts(Set<String> existingNames, String category, List<String> names) {
        for (String name : names) {
            String normalized = normalizeProductName(name);
            if (!existingNames.add(normalized)) {
                continue;
            }
            Product product = new Product();
            product.setName(name);
            product.setBarcode(null);
            product.setPrice(null);
            product.setStockQty(null);
            product.setCategory(category);
            String catalogPack = STANDARD_CATALOG_PACK_SIZES.get(normalized);
            product.setUnit(catalogPack);
            product.setPackSize(catalogPack);
            product.setPackSizeVerified(false);
            product.setItemNumber(null);
            product.setImagePath("default_product.jpg");
            productRepository.save(product);
        }
    }

    private void populateMissingPackSizes() {
        List<Product> allProducts = productRepository.findAll();
        for (Product product : allProducts) {
            if (product.getName() == null) {
                continue;
            }
            String normalized = normalizeProductName(product.getName());
            String verifiedPack = VERIFIED_PACK_SIZES.get(normalized);
            String standardPack = STANDARD_CATALOG_PACK_SIZES.get(normalized);

            String resolvedPack = product.getPackSize();
            Boolean resolvedVerified = product.getPackSizeVerified();

            if (verifiedPack != null) {
                if (resolvedPack == null || resolvedPack.isBlank()) {
                    resolvedPack = verifiedPack;
                }
                if (resolvedVerified == null) {
                    resolvedVerified = true;
                }
            } else if (standardPack != null) {
                if (resolvedPack == null || resolvedPack.isBlank()) {
                    resolvedPack = standardPack;
                }
                if (resolvedVerified == null) {
                    resolvedVerified = false;
                }
            } else if (product.getUnit() != null && !product.getUnit().isBlank()) {
                if (resolvedPack == null || resolvedPack.isBlank()) {
                    resolvedPack = product.getUnit().trim();
                }
                if (resolvedVerified == null) {
                    resolvedVerified = false;
                }
            } else {
                String fallback = fallbackPackSizeForCategory(product.getCategory());
                if (resolvedPack == null || resolvedPack.isBlank()) {
                    resolvedPack = fallback;
                }
                if (resolvedVerified == null) {
                    resolvedVerified = false;
                }
            }

            boolean dirty = false;
            if (!resolvedPack.equals(product.getPackSize())) {
                product.setPackSize(resolvedPack);
                dirty = true;
            }
            if (!resolvedVerified.equals(product.getPackSizeVerified())) {
                product.setPackSizeVerified(resolvedVerified);
                dirty = true;
            }
            if (product.getUnit() == null || product.getUnit().isBlank()) {
                product.setUnit(resolvedPack);
                dirty = true;
            }
            if (dirty) {
                productRepository.save(product);
            }
        }
    }

    private String fallbackPackSizeForCategory(String category) {
        String cat = category == null ? "" : category.trim().toLowerCase(Locale.ROOT);
        return switch (cat) {
            case "vegetables", "fruits", "pulses", "meat & poultry" -> "500 g";
            case "spices" -> "100 g";
            case "grocery", "groceries" -> "1 kg";
            case "dairy", "dairy products", "beverages" -> "500 ml";
            case "dry fruits & nuts" -> "250 g";
            case "bakery" -> "400 g";
            default -> "1 pack";
        };
    }

    private static Map<String, String> buildVerifiedPackSizes() {
        Map<String, String> map = new LinkedHashMap<>();
        // Explicitly encoded / printed net weights from existing verified products
        map.put("eggs (12 pcs)", "12 pcs");
        map.put("rice (1 kg)", "1 kg");
        map.put("sugar (1 kg)", "1 kg");
        map.put("salt (1 kg)", "1 kg");
        map.put("cooking oil (1 l)", "1 L");
        map.put("sunflower oil (1 l)", "1 L");
        map.put("ghee (500 ml)", "500 ml");
        map.put("wheat flour (5 kg)", "5 kg");
        map.put("re'equil ultra matte dry touch sunscreen", "6 g");
        map.put("snapin oregano pizza seasoning", "Pack (10 sachets)");
        map.put("amul cheese block (200 g)", "200 g");
        map.put("4 in 1 travel brush", "50 g");
        return map;
    }

    private static Map<String, String> buildStandardCatalogPackSizes() {
        Map<String, String> map = new LinkedHashMap<>();

        // Dairy
        map.put("milk", "500 ml");
        map.put("butter", "100 g");
        map.put("cheese", "200 g");
        map.put("curd", "500 g");
        map.put("paneer", "200 g");
        map.put("toned milk", "500 ml");
        map.put("cheese slices", "200 g");
        map.put("mozzarella cheese", "200 g");
        map.put("fresh cream", "250 ml");
        map.put("condensed milk", "400 g");
        map.put("buttermilk", "500 ml");

        // Bakery
        map.put("bread", "400 g");
        map.put("whole wheat bread", "400 g");
        map.put("burger buns", "4 pcs");
        map.put("pav buns", "6 pcs");
        map.put("dosa batter", "1 kg");
        map.put("idli batter", "1 kg");
        map.put("pizza base", "2 pcs");

        // Vegetables (40)
        map.put("tomato", "500 g");
        map.put("potato", "1 kg");
        map.put("onion", "1 kg");
        map.put("carrot", "500 g");
        map.put("beans", "250 g");
        map.put("cabbage", "500 g");
        map.put("cauliflower", "500 g");
        map.put("spinach", "250 g");
        map.put("brinjal", "500 g");
        map.put("green chilli", "100 g");
        map.put("garlic", "100 g");
        map.put("ginger", "100 g");
        map.put("mint leaves", "100 g");
        map.put("coriander leaves", "100 g");
        map.put("sweet potato", "500 g");
        map.put("green peas", "500 g");
        map.put("broccoli", "250 g");
        map.put("cucumber", "500 g");
        map.put("beetroot", "500 g");
        map.put("radish", "500 g");
        map.put("capsicum", "500 g");
        map.put("red capsicum", "250 g");
        map.put("yellow capsicum", "250 g");
        map.put("okra", "500 g");
        map.put("bottle gourd", "500 g");
        map.put("bitter gourd", "500 g");
        map.put("ridge gourd", "500 g");
        map.put("pumpkin", "500 g");
        map.put("drumstick", "250 g");
        map.put("sweet corn (fresh)", "2 pcs");
        map.put("mushroom", "200 g");
        map.put("curry leaves", "50 g");
        map.put("spring onion", "200 g");
        map.put("cluster beans", "250 g");
        map.put("snake gourd", "500 g");
        map.put("ash gourd", "1 kg");
        map.put("raw banana", "500 g");
        map.put("turnip", "500 g");
        map.put("zucchini", "500 g");
        map.put("lettuce", "200 g");

        // Meat & Seafood
        map.put("chicken", "500 g");
        map.put("chicken breast", "500 g");
        map.put("chicken curry cut", "500 g");
        map.put("mutton", "500 g");
        map.put("fish fillet", "500 g");

        // Fruits (28)
        map.put("apple", "1 kg");
        map.put("banana", "6 pcs");
        map.put("orange", "1 kg");
        map.put("mango", "1 kg");
        map.put("grapes", "500 g");
        map.put("pomegranate", "500 g");
        map.put("watermelon", "1 piece");
        map.put("papaya", "1 piece");
        map.put("pineapple", "1 piece");
        map.put("guava", "500 g");
        map.put("lemon", "250 g");
        map.put("muskmelon", "1 piece");
        map.put("pear", "500 g");
        map.put("kiwi", "3 pcs");
        map.put("strawberry", "200 g");
        map.put("sweet lime", "1 kg");
        map.put("coconut", "1 piece");
        map.put("chikoo", "500 g");
        map.put("custard apple", "500 g");
        map.put("plum", "500 g");
        map.put("peach", "500 g");
        map.put("cherry", "200 g");
        map.put("lychee", "500 g");
        map.put("dragon fruit", "1 piece");
        map.put("avocado", "1 piece");
        map.put("fig", "250 g");
        map.put("dates", "500 g");
        map.put("jackfruit", "500 g");

        // Grocery (Rice, Flours, Millets, Oils, Sweeteners, Salts)
        map.put("basmati rice", "1 kg");
        map.put("sona masoori rice", "5 kg");
        map.put("brown rice", "1 kg");
        map.put("idli rice", "1 kg");
        map.put("poha (flattened rice)", "500 g");
        map.put("puffed rice", "250 g");
        map.put("maida (refined flour)", "1 kg");
        map.put("besan (gram flour)", "500 g");
        map.put("ragi flour", "500 g");
        map.put("jowar flour", "500 g");
        map.put("bajra flour", "500 g");
        map.put("foxtail millet", "500 g");
        map.put("little millet", "500 g");
        map.put("sooji (semolina)", "500 g");
        map.put("daliya (broken wheat)", "500 g");
        map.put("rice flour", "500 g");
        map.put("cornflour", "200 g");
        map.put("jaggery", "500 g");
        map.put("brown sugar", "500 g");
        map.put("rock salt", "1 kg");
        map.put("black salt", "200 g");
        map.put("vegetable oil", "1 L");
        map.put("mustard oil", "1 L");
        map.put("groundnut oil", "1 L");
        map.put("coconut cooking oil", "500 ml");
        map.put("olive oil", "500 ml");
        map.put("sesame oil", "500 ml");

        // Pulses (13)
        map.put("toor dal", "1 kg");
        map.put("moong dal", "1 kg");
        map.put("urad dal", "1 kg");
        map.put("chana dal", "1 kg");
        map.put("rajma", "500 g");
        map.put("chickpeas", "500 g");
        map.put("masoor dal", "1 kg");
        map.put("green moong whole", "500 g");
        map.put("black urad whole", "500 g");
        map.put("kala chana", "500 g");
        map.put("kabuli chana", "500 g");
        map.put("lobia (black-eyed peas)", "500 g");
        map.put("soybean chunks", "200 g");

        // Spices & Masalas (38)
        map.put("turmeric powder", "100 g");
        map.put("red chilli powder", "100 g");
        map.put("coriander powder", "100 g");
        map.put("garam masala", "100 g");
        map.put("black pepper", "100 g");
        map.put("cumin seeds", "100 g");
        map.put("mustard seeds", "100 g");
        map.put("cardamom", "50 g");
        map.put("cloves", "50 g");
        map.put("cinnamon", "50 g");
        map.put("kashmiri chilli powder", "100 g");
        map.put("cumin powder", "100 g");
        map.put("biryani masala", "50 g");
        map.put("chicken masala", "50 g");
        map.put("sambar powder", "100 g");
        map.put("rasam powder", "100 g");
        map.put("black pepper powder", "50 g");
        map.put("pav bhaji masala", "50 g");
        map.put("chole masala", "50 g");
        map.put("kitchen king masala", "50 g");
        map.put("meat masala", "50 g");
        map.put("chaat masala", "50 g");
        map.put("fennel seeds", "100 g");
        map.put("fenugreek seeds", "100 g");
        map.put("ajwain", "100 g");
        map.put("bay leaves", "50 g");
        map.put("star anise", "50 g");
        map.put("nutmeg", "50 g");
        map.put("mace", "50 g");
        map.put("hing (asafoetida)", "50 g");
        map.put("kasuri methi", "50 g");
        map.put("saffron", "1 g");
        map.put("white sesame seeds", "100 g");
        map.put("poppy seeds", "100 g");
        map.put("dry ginger powder", "100 g");
        map.put("amchur (dry mango powder)", "100 g");
        map.put("coriander seeds", "100 g");
        map.put("whole dry red chilli", "100 g");

        // Packaged Foods (30)
        map.put("instant noodles", "70 g");
        map.put("pasta", "500 g");
        map.put("macaroni", "500 g");
        map.put("corn flakes", "475 g");
        map.put("oats", "1 kg");
        map.put("tomato ketchup", "500 g");
        map.put("mayonnaise", "250 g");
        map.put("jam", "500 g");
        map.put("peanut butter", "340 g");
        map.put("honey", "500 g");
        map.put("chicken stock", "500 ml");
        map.put("rolled oats", "1 kg");
        map.put("muesli", "400 g");
        map.put("whole wheat pasta", "500 g");
        map.put("hakka noodles", "300 g");
        map.put("vermicelli", "400 g");
        map.put("soy sauce", "200 ml");
        map.put("vinegar", "500 ml");
        map.put("chilli sauce", "200 g");
        map.put("green chutney", "200 g");
        map.put("tamarind paste", "200 g");
        map.put("coconut milk", "400 ml");
        map.put("baking powder", "100 g");
        map.put("baking soda", "100 g");
        map.put("vanilla essence", "50 ml");
        map.put("cocoa powder", "100 g");
        map.put("yeast", "50 g");
        map.put("custard powder", "100 g");
        map.put("papad", "200 g");
        map.put("mango pickle", "400 g");

        // Dry Fruits & Nuts (8)
        map.put("almonds", "250 g");
        map.put("cashews", "250 g");
        map.put("raisins", "250 g");
        map.put("walnuts", "250 g");
        map.put("pistachios", "250 g");
        map.put("peanuts", "500 g");
        map.put("chia seeds", "200 g");
        map.put("flax seeds", "200 g");

        // Beverages (19)
        map.put("tea powder", "250 g");
        map.put("coffee powder", "200 g");
        map.put("boost", "500 g");
        map.put("horlicks", "500 g");
        map.put("bournvita", "500 g");
        map.put("mineral water", "1 L");
        map.put("soft drink", "750 ml");
        map.put("orange juice", "1 L");
        map.put("apple juice", "1 L");
        map.put("energy drink", "250 ml");
        map.put("green tea", "50 g");
        map.put("black tea", "250 g");
        map.put("lemon juice", "500 ml");
        map.put("coconut water", "200 ml");
        map.put("cold coffee", "200 ml");
        map.put("sprite lemon-lime", "250 ml");
        map.put("filter coffee", "200 g");
        map.put("herbal tea", "50 g");
        map.put("masala chai", "250 g");

        // Snacks (11)
        map.put("biscuits", "200 g");
        map.put("potato chips", "50 g");
        map.put("chocolate", "100 g");
        map.put("namkeen", "200 g");
        map.put("popcorn", "90 g");
        map.put("parle platina hide & seek caffe mocha", "100 g");
        map.put("cadbury dairy milk chocolate", "110 g");
        map.put("cadbury dairy milk silk oreo", "130 g");
        map.put("khakhra", "200 g");
        map.put("makhana", "100 g");
        map.put("roasted chana", "200 g");

        // Frozen Foods (10)
        map.put("frozen peas", "500 g");
        map.put("sweet corn", "500 g");
        map.put("french fries", "425 g");
        map.put("veg nuggets", "300 g");
        map.put("chicken nuggets", "300 g");
        map.put("frozen paratha", "400 g");
        map.put("frozen pizza", "250 g");
        map.put("frozen samosa", "300 g");
        map.put("frozen spring rolls", "300 g");
        map.put("frozen mixed vegetables", "500 g");

        // Ice Creams (10)
        map.put("vanilla ice cream", "500 ml");
        map.put("chocolate ice cream", "500 ml");
        map.put("strawberry ice cream", "500 ml");
        map.put("butterscotch ice cream", "500 ml");
        map.put("mango ice cream", "500 ml");
        map.put("kulfi", "1 piece");
        map.put("choco bar", "1 piece");
        map.put("cassata", "1 piece");
        map.put("family pack vanilla", "1 L");
        map.put("family pack chocolate", "1 L");

        // Personal Care (11 standard + 2 verified)
        map.put("shampoo", "180 ml");
        map.put("soap", "100 g");
        map.put("toothpaste", "150 g");
        map.put("toothbrush", "1 piece");
        map.put("hair oil", "200 ml");
        map.put("face wash", "100 ml");
        map.put("body lotion", "200 ml");
        map.put("hand wash", "250 ml");
        map.put("hand sanitizer", "100 ml");
        map.put("shaving cream", "70 g");
        map.put("lakme face powder", "40 g");

        // Household (10)
        map.put("detergent powder", "1 kg");
        map.put("dishwash liquid", "500 ml");
        map.put("floor cleaner", "1 L");
        map.put("glass cleaner", "500 ml");
        map.put("toilet cleaner", "500 ml");
        map.put("garbage bags", "30 pcs");
        map.put("aluminium foil", "1 roll");
        map.put("plastic wrap", "1 roll");
        map.put("tissue paper", "100 pcs");
        map.put("paper towels", "2 rolls");

        // Baby Care (10)
        map.put("baby diapers", "20 pcs");
        map.put("baby wipes", "72 pcs");
        map.put("baby soap", "75 g");
        map.put("baby shampoo", "200 ml");
        map.put("baby powder", "200 g");
        map.put("baby lotion", "200 ml");
        map.put("baby oil", "200 ml");
        map.put("baby feeding bottle", "1 piece");
        map.put("baby cereal", "300 g");
        map.put("baby toothbrush", "1 piece");

        // Pet Care (10)
        map.put("dog food", "1.2 kg");
        map.put("cat food", "1.2 kg");
        map.put("dog biscuits", "500 g");
        map.put("cat litter", "5 kg");
        map.put("pet shampoo", "200 ml");
        map.put("pet bowl", "1 piece");
        map.put("dog leash", "1 piece");
        map.put("pet toys", "1 piece");
        map.put("bird feed", "500 g");
        map.put("fish food", "100 g");

        // Stationery (10)
        map.put("notebook", "1 piece");
        map.put("pen", "1 piece");
        map.put("pencil", "1 pack");
        map.put("eraser", "1 piece");
        map.put("sharpener", "1 piece");
        map.put("scale", "1 piece");
        map.put("marker", "1 piece");
        map.put("glue stick", "15 g");
        map.put("stapler", "1 piece");
        map.put("highlighter", "1 piece");

        return map;
    }

    private String normalizeProductName(String name) {
        return name == null ? "" : name.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }

    private void ensureNullableCatalogColumns() {
        ensureNullableColumn("barcode", "VARCHAR(255) NULL");
        ensureNullableColumn("price", "DECIMAL(10,2) NULL");
        ensureNullableColumn("stock_qty", "INT NULL");
    }

    private void ensureNullableColumn(String columnName, String definitionSql) {
        try {
            String nullable = jdbcTemplate.queryForObject(
                    "SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS " +
                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = ?",
                    String.class,
                    columnName);
            if ("NO".equalsIgnoreCase(nullable)) {
                jdbcTemplate.execute("ALTER TABLE products MODIFY COLUMN " + columnName + " " + definitionSql);
            }
        } catch (Exception ignored) {
            // Non-MySQL test dialects or already-nullable schemas
        }
    }

    private void addProduct(String name,
                            String barcode,
                            BigDecimal price,
                            Integer stockQty,
                            String category,
                            String imagePath) {
        addProduct(name, barcode, price, stockQty, category, null, null, imagePath);
    }

    private void addProduct(String name,
                            String barcode,
                            BigDecimal price,
                            Integer stockQty,
                            String category,
                            String unit,
                            String imagePath) {
        addProduct(name, barcode, price, stockQty, category, unit, null, imagePath);
    }

    private void addProduct(String name,
                            String barcode,
                            BigDecimal price,
                            Integer stockQty,
                            String category,
                            String unit,
                            String itemNumber,
                            String imagePath) {

        String resolvedPath = (imagePath != null && !imagePath.isBlank()) ? imagePath : "default_product.jpg";

        productRepository.findByBarcode(barcode).ifPresentOrElse(existing -> {
            boolean dirty = false;
            // Preserve all existing product metadata and valid image paths; backfill only missing metadata
            if (existing.getImagePath() == null || existing.getImagePath().isBlank()) {
                existing.setImagePath(resolvedPath);
                dirty = true;
            }
            if (existing.getPrice() == null && price != null) {
                existing.setPrice(price);
                dirty = true;
            }
            if (itemNumber != null && (existing.getItemNumber() == null || existing.getItemNumber().isBlank())) {
                existing.setItemNumber(itemNumber);
                dirty = true;
            }
            if (dirty) {
                productRepository.save(existing);
            }
        }, () -> {
            Product product = new Product();
            product.setName(name);
            product.setBarcode(barcode);
            product.setPrice(price);
            product.setStockQty(stockQty);
            product.setCategory(category);
            product.setUnit(unit);
            product.setItemNumber(itemNumber);
            product.setImagePath(resolvedPath);
            productRepository.save(product);
        });
    }

}
