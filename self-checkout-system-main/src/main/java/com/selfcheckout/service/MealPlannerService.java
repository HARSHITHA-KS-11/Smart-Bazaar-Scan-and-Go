package com.selfcheckout.service;

import com.selfcheckout.entity.Dish;
import com.selfcheckout.entity.Ingredient;
import com.selfcheckout.entity.Product;
import com.selfcheckout.model.MealIngredientPlan;
import com.selfcheckout.model.RecipeSection;
import com.selfcheckout.repository.ProductRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class MealPlannerService {

    private static final Pattern PACK_SIZE_PATTERN = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)\\s*(kg|kgs|kilograms?|g|gms|grams?|ml|l|litre|litres|liter|liters|pcs|pc|pieces?|sachets?|rolls?|packs?|bottles?)\\b",
            Pattern.CASE_INSENSITIVE);

    private static final Set<String> NON_FOOD_CATEGORIES = Set.of(
            "personal care", "personal care / beauty", "household", "stationery",
            "baby care", "pet care", "ice creams", "snacks"
    );

    private static final Map<String, List<String>> INGREDIENT_SYNONYMS = Map.ofEntries(
            Map.entry("oil", List.of("cooking oil", "vegetable oil", "sunflower oil", "oil")),
            Map.entry("vegetable oil", List.of("cooking oil", "vegetable oil", "sunflower oil", "oil")),
            Map.entry("cooking oil", List.of("cooking oil", "vegetable oil", "sunflower oil", "oil")),
            Map.entry("eggs", List.of("eggs", "egg")),
            Map.entry("rice", List.of("rice")),
            Map.entry("basmati rice", List.of("basmati rice", "rice")),
            Map.entry("potatoes", List.of("potato")),
            Map.entry("potato", List.of("potato")),
            Map.entry("onions", List.of("onion")),
            Map.entry("onion", List.of("onion")),
            Map.entry("tomatoes", List.of("tomato")),
            Map.entry("tomato", List.of("tomato")),
            Map.entry("garlic", List.of("garlic")),
            Map.entry("fresh ginger root", List.of("ginger")),
            Map.entry("minced fresh ginger root", List.of("ginger")),
            Map.entry("ginger", List.of("ginger")),
            Map.entry("carrots", List.of("carrot")),
            Map.entry("carrot", List.of("carrot")),
            Map.entry("green beans", List.of("beans")),
            Map.entry("beans", List.of("beans")),
            Map.entry("curd", List.of("curd")),
            Map.entry("plain curd", List.of("curd")),
            Map.entry("cream", List.of("fresh cream")),
            Map.entry("fresh cream", List.of("fresh cream")),
            Map.entry("dosa batter", List.of("dosa batter")),
            Map.entry("ground turmeric", List.of("turmeric powder")),
            Map.entry("powdered saffron", List.of("saffron")),
            Map.entry("saffron", List.of("saffron")),
            Map.entry("chicken stock", List.of("chicken stock")),
            Map.entry("salt", List.of("salt")),
            Map.entry("cardamom", List.of("cardamom")),
            Map.entry("cloves", List.of("cloves"))
    );

    private final List<Dish> dishes = new ArrayList<>();
    private final ProductRepository productRepository;

    @Autowired
    public MealPlannerService(ProductRepository productRepository) {
        this.productRepository = productRepository;
        loadDishes();
    }

    public MealPlannerService() {
        this.productRepository = null;
        loadDishes();
    }

    private void loadDishes() {

        // Veg Biryani (per-person scaling)
        dishes.add(new Dish(
                "Veg Biryani", "Main Course", "Vegetarian", 1,
                Arrays.asList(
                        new Ingredient("For the vegetables and marinade:", "carrot", 50,
                                "gram", "grams", "carrot", "carrots", "peeled and diced", 1.0, "g", 5.0),
                        new Ingredient("For the vegetables and marinade:", "beans", 40,
                                "gram", "grams", "green bean", "green beans", "trimmed and chopped", 1.0, "g", 4.0),
                        new Ingredient("For the vegetables and marinade:", "onion", 50,
                                "gram", "grams", "onion", "onions", "thinly sliced", 1.0, "g", 4.0),
                        new Ingredient("For the vegetables and marinade:", "curd", 50,
                                "gram", "grams", "plain curd", "plain curd", "whisked", 1.0, "g", 5.0),
                        new Ingredient("Rice:", "rice", 150,
                                "gram", "grams", "basmati rice", "basmati rice", "rinsed and drained", 1.0, "g", 15.0)
                )
        ));

        // Paneer Butter Masala (per-person scaling)
        dishes.add(new Dish(
                "Paneer Butter Masala", "Main Course", "Vegetarian", 1,
                Arrays.asList(
                        new Ingredient("For the paneer and tomato base:", "paneer", 100,
                                "gram", "grams", "paneer", "paneer", "cubed", 1.0, "g", 35.0),
                        new Ingredient("For the paneer and tomato base:", "tomato", 100,
                                "gram", "grams", "ripe tomato", "ripe tomatoes", "peeled and chopped", 1.0, "g", 8.0),
                        new Ingredient("For the paneer and tomato base:", "onion", 50,
                                "gram", "grams", "onion", "onions", "finely chopped", 1.0, "g", 4.0),
                        new Ingredient("For the butter masala finish:", "butter", 20,
                                "gram", "grams", "butter", "butter", "divided", 1.0, "g", 12.0),
                        new Ingredient("For the butter masala finish:", "cream", 20,
                                "millilitre", "millilitres", "fresh cream", "fresh cream", null, 1.0, "ml", 8.0)
                )
        ));

        // Masala Dosa (per-person scaling)
        dishes.add(new Dish(
                "Masala Dosa", "Breakfast", "Vegetarian", 1,
                Arrays.asList(
                        new Ingredient("For the dosa batter:", "dosa batter", 200,
                                "gram", "grams", "dosa batter", "dosa batter", null, 1.0, "g", 15.0),
                        new Ingredient("For the potato filling:", "potato", 100,
                                "gram", "grams", "potato", "potatoes", "boiled, peeled and mashed", 1.0, "g", 5.0),
                        new Ingredient("For the potato filling:", "onion", 50,
                                "gram", "grams", "onion", "onions", "finely chopped", 1.0, "g", 4.0),
                        new Ingredient("For the potato filling:", "oil", 20,
                                "millilitre", "millilitres", "cooking oil", "cooking oil", null, 1.0, "ml", 4.0)
                )
        ));

        // Vegetable Fried Rice (per-person scaling)
        dishes.add(new Dish(
                "Vegetable Fried Rice", "Main Course", "Vegan", 1,
                Arrays.asList(
                        new Ingredient("For the vegetable stir-fry:", "carrot", 50,
                                "gram", "grams", "carrot", "carrots", "finely diced", 1.0, "g", 5.0),
                        new Ingredient("For the vegetable stir-fry:", "beans", 50,
                                "gram", "grams", "green bean", "green beans", "trimmed and chopped", 1.0, "g", 5.0),
                        new Ingredient("For the vegetable stir-fry:", "cabbage", 50,
                                "gram", "grams", "cabbage", "cabbage", "finely shredded", 1.0, "g", 4.0),
                        new Ingredient("For the vegetable stir-fry:", "oil", 20,
                                "millilitre", "millilitres", "vegetable oil", "vegetable oil", null, 1.0, "ml", 4.0),
                        new Ingredient("Rice:", "rice", 150,
                                "gram", "grams", "rice", "rice", "cooked and cooled", 1.0, "g", 15.0)
                )
        ));

        // Chicken Biryani (exact supplied reference structure, 4-person batch)
        dishes.add(new Dish(
                "Chicken Biryani", "Main Course", "Non-Vegetarian", 4,
                Arrays.asList(
                        new Ingredient("For the chicken marinade:", "vegetable oil", 4,
                                "tablespoon", "tablespoons", "vegetable oil", "vegetable oil", "divided", 15.0, "ml", 12.0),
                        new Ingredient("For the chicken marinade:", "potatoes", 4,
                                "small", "small", "potato", "potatoes", "peeled and halved", 100.0, "g", 16.0),
                        new Ingredient("For the chicken marinade:", "onions", 2,
                                "large", "large", "onion", "onions", "finely chopped", 150.0, "g", 14.0),
                        new Ingredient("For the chicken marinade:", "garlic", 2,
                                "clove", "cloves", "garlic", "garlic", "minced", 5.0, "g", 6.0),
                        new Ingredient("For the chicken marinade:", "fresh ginger root", 1,
                                "tablespoon", "tablespoons", "minced fresh ginger root", "minced fresh ginger root", null, 15.0, "g", 6.0),
                        new Ingredient("For the chicken marinade:", "tomatoes", 2,
                                "medium", "medium", "tomato", "tomatoes", "peeled and chopped", 120.0, "g", 10.0),
                        new Ingredient("For the chicken marinade:", "salt", 1,
                                "teaspoon", "teaspoons", "salt", "salt", null, 5.0, "g", 1.0),
                        new Ingredient("For the chicken marinade:", "ground turmeric", 0.5,
                                "teaspoon", "teaspoons", "ground turmeric", "ground turmeric", null, 2.5, "g", 2.0),

                        new Ingredient("Rice:", "basmati rice", 1,
                                "pound", "pounds", "basmati rice", "basmati rice", null, 453.592, "g", 60.0),
                        new Ingredient("Rice:", "vegetable oil", 2.5,
                                "tablespoon", "tablespoons", "vegetable oil", "vegetable oil", null, 15.0, "ml", 8.0),
                        new Ingredient("Rice:", "onion", 1,
                                "large", "large", "onion", "onions", "diced", 150.0, "g", 7.0),
                        new Ingredient("Rice:", "cardamom", 5,
                                "pod", "pods", "cardamom", "cardamom", null, 0.2, "g", 10.0),
                        new Ingredient("Rice:", "cloves", 3,
                                "whole", "whole", "clove", "cloves", null, 0.2, "g", 6.0),
                        new Ingredient("Rice:", "powdered saffron", 1,
                                "pinch", "pinches", "powdered saffron", "powdered saffron", null, 0.1, "g", 15.0),
                        new Ingredient("Rice:", "chicken stock", 4,
                                "cup", "cups", "chicken stock", "chicken stock", null, 240.0, "ml", 24.0)
                )
        ));

        // Egg Fried Rice (per-person scaling)
        dishes.add(new Dish(
                "Egg Fried Rice", "Main Course", "Non-Vegetarian", 1,
                Arrays.asList(
                        new Ingredient("For the egg and vegetable stir-fry:", "eggs", 2,
                                "large", "large", "egg", "eggs", "lightly beaten", 1.0, "pcs", 14.0),
                        new Ingredient("For the egg and vegetable stir-fry:", "carrot", 50,
                                "gram", "grams", "carrot", "carrots", "finely diced", 1.0, "g", 5.0),
                        new Ingredient("For the egg and vegetable stir-fry:", "beans", 50,
                                "gram", "grams", "green bean", "green beans", "trimmed and chopped", 1.0, "g", 5.0),
                        new Ingredient("For the egg and vegetable stir-fry:", "oil", 20,
                                "millilitre", "millilitres", "vegetable oil", "vegetable oil", null, 1.0, "ml", 4.0),
                        new Ingredient("Rice:", "rice", 150,
                                "gram", "grams", "rice", "rice", "cooked and cooled", 1.0, "g", 15.0)
                )
        ));
    }

    public List<Dish> getAllDishes() {
        return dishes;
    }

    public List<Dish> searchDishes(String keyword) {

        return dishes.stream()
                .filter(dish -> dish.getName()
                        .toLowerCase()
                        .contains(keyword.toLowerCase()))
                .toList();
    }

    public List<Dish> getDishesByPreference(String preference) {

        return dishes.stream()
                .filter(dish -> dish.getFoodPreference()
                        .equalsIgnoreCase(preference))
                .toList();
    }

    public double computeScaledRecipeCost(Dish dish, int people) {
        if (dish == null || dish.getIngredients() == null) {
            return 0.0;
        }
        double scale = (double) people / Math.max(1, dish.getBaseServings());
        return dish.getIngredients().stream()
                .mapToDouble(ing -> ing.getPrice() * scale)
                .sum();
    }

    public List<RecipeSection> buildCookbookSections(Dish dish, int people) {
        if (dish == null || dish.getIngredients() == null) {
            return List.of();
        }

        double scale = (double) people / Math.max(1, dish.getBaseServings());
        Map<String, List<String>> grouped = new LinkedHashMap<>();

        for (Ingredient ing : dish.getIngredients()) {
            double scaledQty = ing.getQuantity() * scale;
            String sectionHeading = (ing.getSection() != null && !ing.getSection().isBlank())
                    ? ing.getSection().trim()
                    : "Ingredients:";
            String formattedLine = formatCookbookIngredientLine(ing, scaledQty);
            grouped.computeIfAbsent(sectionHeading, k -> new ArrayList<>()).add(formattedLine);
        }

        List<RecipeSection> sections = new ArrayList<>();
        for (Map.Entry<String, List<String>> entry : grouped.entrySet()) {
            sections.add(new RecipeSection(entry.getKey(), entry.getValue()));
        }
        return sections;
    }

    public String formatCookbookIngredientLine(Ingredient ing, double scaledQty) {
        String qtyText = formatCookbookQuantity(scaledQty);
        boolean isPlural = scaledQty > 1.02;

        String unitWord = isPlural ? ing.getPluralUnit() : ing.getSingularUnit();
        String displayName = isPlural ? ing.getPluralDisplayName() : ing.getSingularDisplayName();

        StringBuilder line = new StringBuilder();
        line.append(qtyText);
        if (unitWord != null && !unitWord.isBlank()) {
            line.append(' ').append(unitWord.trim());
        }
        if (displayName != null && !displayName.isBlank()) {
            line.append(' ').append(displayName.trim());
        }
        if (ing.getPreparationNote() != null && !ing.getPreparationNote().isBlank()) {
            line.append(", ").append(ing.getPreparationNote().trim());
        }
        return line.toString();
    }

    public String formatCookbookQuantity(double value) {
        if (value <= 0) {
            return "0";
        }
        long whole = (long) Math.floor(value + 1e-6);
        double frac = value - whole;

        String fracGlyph = null;
        if (Math.abs(frac) < 0.04) {
            fracGlyph = "";
        } else if (Math.abs(frac - 0.125) < 0.03) {
            fracGlyph = "⅛";
        } else if (Math.abs(frac - 0.25) < 0.04) {
            fracGlyph = "¼";
        } else if (Math.abs(frac - (1.0 / 3.0)) < 0.04) {
            fracGlyph = "⅓";
        } else if (Math.abs(frac - 0.5) < 0.04) {
            fracGlyph = "½";
        } else if (Math.abs(frac - (2.0 / 3.0)) < 0.04) {
            fracGlyph = "⅔";
        } else if (Math.abs(frac - 0.75) < 0.04) {
            fracGlyph = "¾";
        } else if (Math.abs(frac - 1.0) < 0.04) {
            whole += 1;
            fracGlyph = "";
        }

        if (fracGlyph != null) {
            if (whole == 0 && !fracGlyph.isEmpty()) {
                return fracGlyph;
            }
            return whole + fracGlyph;
        }

        return String.format(Locale.ROOT, "%.1f", value).replaceAll("\\.0$", "");
    }

    public List<MealIngredientPlan> buildPurchasePlan(Dish dish, int people) {
        if (dish == null || dish.getIngredients() == null) {
            return List.of();
        }

        double scale = (double) people / Math.max(1, dish.getBaseServings());
        List<Product> allProducts = productRepository != null
                ? productRepository.findAll()
                : List.of();

        // Group same store ingredient lines (e.g. divided vegetable oil in marinade + rice) for accurate pack totals
        Map<String, List<Ingredient>> groupedForPurchase = new LinkedHashMap<>();
        for (Ingredient ing : dish.getIngredients()) {
            String key = normalizeBaseName(
                    ing.getCatalogSearchKey() != null ? ing.getCatalogSearchKey() : ing.getName());
            // Merge into canonical catalog key so "oil" / "vegetable oil" or "onions" / "onion" combine cleanly
            List<String> synonyms = INGREDIENT_SYNONYMS.getOrDefault(key, List.of(key));
            String groupKey = synonyms.get(0);
            groupedForPurchase.computeIfAbsent(groupKey, k -> new ArrayList<>()).add(ing);
        }

        List<MealIngredientPlan> plan = new ArrayList<>();

        for (Map.Entry<String, List<Ingredient>> entry : groupedForPurchase.entrySet()) {
            List<Ingredient> groupLines = entry.getValue();
            Ingredient primary = groupLines.get(0);

            String displayLabel = primary.getPluralDisplayName() != null
                    ? capitalizeFirst(primary.getPluralDisplayName())
                    : capitalizeFirst(primary.getName());

            double totalCatalogQty = 0.0;
            String catalogUnit = primary.getCatalogEquivUnit();
            double totalRecipeCost = 0.0;
            List<String> recipeQtyParts = new ArrayList<>();

            for (Ingredient line : groupLines) {
                double scaledQty = line.getQuantity() * scale;
                totalCatalogQty += scaledQty * line.getCatalogEquivPerUnit();
                totalRecipeCost += line.getPrice() * scale;
                String unitLabel = scaledQty > 1.02 ? line.getPluralUnit() : line.getSingularUnit();
                recipeQtyParts.add(formatCookbookQuantity(scaledQty)
                        + (unitLabel != null && !unitLabel.isBlank() ? " " + unitLabel : ""));
            }

            String combinedCookingDisplay = String.join(" + ", recipeQtyParts);
            QuantityAmount cookingAmount = toCanonicalQuantity(totalCatalogQty, catalogUnit);

            List<Product> candidates = findMatchingCulinaryProducts(
                    primary.getCatalogSearchKey() != null ? primary.getCatalogSearchKey() : primary.getName(),
                    allProducts);

            if (candidates.isEmpty()) {
                plan.add(new MealIngredientPlan(
                        displayLabel,
                        combinedCookingDisplay,
                        null,
                        "Not listed in catalog",
                        false,
                        "Product Not Listed",
                        false,
                        false,
                        null,
                        null,
                        null,
                        "—",
                        totalRecipeCost
                ));
                continue;
            }

            Product chosenPriced = null;
            PackSpec chosenPricedSpec = null;
            Product chosenUnpriced = null;
            PackSpec chosenUnpricedSpec = null;

            for (Product candidate : candidates) {
                boolean outOfStock = candidate.getStockQty() != null && candidate.getStockQty() <= 0;
                if (outOfStock) {
                    continue;
                }
                PackSpec spec = parseProductPackSpec(candidate);
                if (spec == null || spec.family != cookingAmount.family || spec.baseAmount <= 0) {
                    continue;
                }
                if (candidate.getPrice() != null && candidate.getStockQty() != null) {
                    if (chosenPricedSpec == null
                            || spec.baseAmount < chosenPricedSpec.baseAmount
                            || (Double.compare(spec.baseAmount, chosenPricedSpec.baseAmount) == 0
                            && candidate.getPrice().compareTo(chosenPriced.getPrice()) < 0)) {
                        chosenPriced = candidate;
                        chosenPricedSpec = spec;
                    }
                } else if (chosenUnpricedSpec == null || spec.baseAmount < chosenUnpricedSpec.baseAmount) {
                    chosenUnpriced = candidate;
                    chosenUnpricedSpec = spec;
                }
            }

            Product selectedProduct = chosenPriced != null ? chosenPriced : chosenUnpriced;
            PackSpec selectedSpec = chosenPriced != null ? chosenPricedSpec : chosenUnpricedSpec;

            if (selectedProduct == null) {
                Product matchedFallback = selectBestCandidateStatus(candidates);
                String status = resolveAvailabilityStatus(matchedFallback);
                String fallbackPack = resolveRawPackDisplay(matchedFallback);
                PackSpec fallbackSpec = parseProductPackSpec(matchedFallback);
                Integer fallbackPacks = null;
                String fallbackRemaining = "—";
                boolean hasFallbackCalc = false;
                if (fallbackSpec != null && fallbackSpec.family == cookingAmount.family && fallbackSpec.baseAmount > 0) {
                    fallbackPacks = Math.max(1, (int) Math.ceil((cookingAmount.baseAmount - 1e-9) / fallbackSpec.baseAmount));
                    double leftoverBase = Math.max(0.0, (fallbackPacks * fallbackSpec.baseAmount) - cookingAmount.baseAmount);
                    fallbackRemaining = formatRemainingQuantity(leftoverBase, cookingAmount.family);
                    fallbackPack = fallbackSpec.displayLabel;
                    hasFallbackCalc = true;
                }

                plan.add(new MealIngredientPlan(
                        displayLabel,
                        combinedCookingDisplay,
                        matchedFallback.getName(),
                        fallbackPack,
                        Boolean.TRUE.equals(matchedFallback.getPackSizeVerified()),
                        status,
                        false,
                        hasFallbackCalc,
                        fallbackPacks,
                        matchedFallback.getPrice(),
                        null,
                        fallbackRemaining,
                        totalRecipeCost
                ));
                continue;
            }

            int packsRequired = Math.max(1, (int) Math.ceil((cookingAmount.baseAmount - 1e-9) / selectedSpec.baseAmount));
            double purchasedBase = packsRequired * selectedSpec.baseAmount;
            double leftoverBase = Math.max(0.0, purchasedBase - cookingAmount.baseAmount);
            boolean hasPrice = selectedProduct.getPrice() != null;
            boolean hasStock = selectedProduct.getStockQty() != null && selectedProduct.getStockQty() > 0;
            boolean fullyPurchasable = hasPrice && hasStock;
            BigDecimal totalPurchaseCost = hasPrice
                    ? selectedProduct.getPrice().multiply(BigDecimal.valueOf(packsRequired))
                    : null;
            String status = fullyPurchasable ? "Available" : resolveAvailabilityStatus(selectedProduct);

            plan.add(new MealIngredientPlan(
                    displayLabel,
                    combinedCookingDisplay,
                    selectedProduct.getName(),
                    selectedSpec.displayLabel,
                    Boolean.TRUE.equals(selectedProduct.getPackSizeVerified()),
                    status,
                    fullyPurchasable,
                    true,
                    packsRequired,
                    selectedProduct.getPrice(),
                    totalPurchaseCost,
                    formatRemainingQuantity(leftoverBase, cookingAmount.family),
                    totalRecipeCost
            ));
        }

        return plan;
    }

    private Product selectBestCandidateStatus(List<Product> candidates) {
        return candidates.stream()
                .filter(p -> p.getStockQty() != null && p.getStockQty() > 0 && p.getPrice() != null)
                .findFirst()
                .orElseGet(() -> candidates.stream()
                        .filter(p -> p.getStockQty() != null && p.getStockQty() <= 0)
                        .findFirst()
                        .orElse(candidates.get(0)));
    }

    private String resolveAvailabilityStatus(Product product) {
        if (product == null) {
            return "Product Not Listed";
        }
        if (product.getStockQty() != null && product.getStockQty() <= 0) {
            return "Out of Stock";
        }
        if (product.getPrice() == null || product.getStockQty() == null) {
            return "Standard Catalog Size";
        }
        return "Available";
    }

    private String resolveRawPackDisplay(Product product) {
        if (product == null) {
            return "Not listed in catalog";
        }
        if (product.getPackSize() != null && !product.getPackSize().isBlank()) {
            return product.getPackSize().trim();
        }
        if (product.getUnit() != null && !product.getUnit().isBlank()) {
            return product.getUnit().trim();
        }
        return "Standard pack";
    }

    private String capitalizeFirst(String text) {
        if (text == null || text.isBlank()) {
            return "";
        }
        String trimmed = text.trim();
        return Character.toUpperCase(trimmed.charAt(0)) + trimmed.substring(1);
    }

    private List<Product> findMatchingCulinaryProducts(String ingredientName, List<Product> allProducts) {
        if (ingredientName == null || ingredientName.isBlank() || allProducts.isEmpty()) {
            return List.of();
        }

        String ingNorm = normalizeBaseName(ingredientName);
        List<String> targetTerms = INGREDIENT_SYNONYMS.getOrDefault(ingNorm, List.of(ingNorm));

        List<Product> exactMatches = new ArrayList<>();

        for (Product product : allProducts) {
            if (product.getName() == null) {
                continue;
            }
            String category = product.getCategory() == null ? "" : product.getCategory().trim().toLowerCase(Locale.ROOT);
            if (NON_FOOD_CATEGORIES.contains(category)) {
                continue;
            }

            String productBase = normalizeBaseName(stripPackSuffix(product.getName()));
            for (String term : targetTerms) {
                if (productBase.equals(term)) {
                    exactMatches.add(product);
                    break;
                }
            }
        }

        return exactMatches;
    }

    private String stripPackSuffix(String name) {
        return name.replaceAll("\\s*\\([^)]*\\)\\s*", " ").trim();
    }

    private String normalizeBaseName(String text) {
        return text.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9\\s]", " ")
                .replaceAll("\\s+", " ")
                .trim();
    }

    private PackSpec parseProductPackSpec(Product product) {
        if (product.getPackSize() != null && !product.getPackSize().isBlank()) {
            PackSpec fromPackSize = parsePackText(product.getPackSize());
            if (fromPackSize != null) {
                return fromPackSize;
            }
        }

        if (product.getUnit() != null && !product.getUnit().isBlank()) {
            PackSpec fromUnit = parsePackText(product.getUnit());
            if (fromUnit != null) {
                return fromUnit;
            }
        }

        if (product.getName() != null) {
            Matcher parenMatcher = Pattern.compile("\\(([^)]+)\\)").matcher(product.getName());
            while (parenMatcher.find()) {
                PackSpec fromName = parsePackText(parenMatcher.group(1));
                if (fromName != null) {
                    return fromName;
                }
            }
        }
        return null;
    }

    private PackSpec parsePackText(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }
        Matcher m = PACK_SIZE_PATTERN.matcher(text.trim());
        if (!m.find()) {
            return null;
        }

        double value = Double.parseDouble(m.group(1));
        String unitToken = m.group(2).toLowerCase(Locale.ROOT);
        QuantityAmount canonical = toCanonicalQuantity(value, unitToken);
        String label = formatPackLabel(value, unitToken);
        return new PackSpec(canonical.baseAmount, canonical.family, label);
    }

    private QuantityAmount toCanonicalQuantity(double qty, String rawUnit) {
        String u = rawUnit == null ? "" : rawUnit.trim().toLowerCase(Locale.ROOT);
        if (u.startsWith("kg") || u.startsWith("kilogram")) {
            return new QuantityAmount(qty * 1000.0, UnitFamily.WEIGHT);
        }
        if (u.equals("g") || u.startsWith("gm") || u.startsWith("gram")) {
            return new QuantityAmount(qty, UnitFamily.WEIGHT);
        }
        if (u.equals("l") || u.startsWith("litre") || u.startsWith("liter")) {
            return new QuantityAmount(qty * 1000.0, UnitFamily.VOLUME);
        }
        if (u.equals("ml")) {
            return new QuantityAmount(qty, UnitFamily.VOLUME);
        }
        return new QuantityAmount(qty, UnitFamily.COUNT);
    }

    private String formatPackLabel(double value, String unitToken) {
        String num = Math.abs(value - Math.rint(value)) < 1e-6
                ? String.valueOf(Math.round(value))
                : String.format(Locale.ROOT, "%.2f", value).replaceAll("0+$", "").replaceAll("\\.$", "");
        if (unitToken.equals("l") || unitToken.startsWith("litre") || unitToken.startsWith("liter")) {
            return num + " L";
        }
        if (unitToken.startsWith("kg") || unitToken.startsWith("kilogram")) {
            return num + " kg";
        }
        if (unitToken.equals("g") || unitToken.startsWith("gm") || unitToken.startsWith("gram")) {
            return num + " g";
        }
        if (unitToken.equals("ml")) {
            return num + " ml";
        }
        if (unitToken.startsWith("pc") || unitToken.startsWith("piece")) {
            return num + " pcs";
        }
        return num + " " + unitToken;
    }

    private String formatCanonicalQuantity(double baseAmount, UnitFamily family) {
        long rounded = Math.round(baseAmount);
        boolean isWhole = Math.abs(baseAmount - rounded) < 1e-4;
        String numStr = isWhole
                ? String.valueOf(rounded)
                : String.format(Locale.ROOT, "%.1f", baseAmount);

        return switch (family) {
            case WEIGHT -> numStr + " g";
            case VOLUME -> numStr + " ml";
            case COUNT -> numStr + (rounded == 1 && isWhole ? " piece" : " pcs");
        };
    }

    private String formatRemainingQuantity(double leftoverBase, UnitFamily family) {
        if (leftoverBase <= 1e-4) {
            return switch (family) {
                case WEIGHT -> "0 g";
                case VOLUME -> "0 ml";
                case COUNT -> "0 pcs";
            };
        }
        return formatCanonicalQuantity(leftoverBase, family);
    }

    private enum UnitFamily {
        WEIGHT, VOLUME, COUNT
    }

    private record QuantityAmount(double baseAmount, UnitFamily family) {
    }

    private record PackSpec(double baseAmount, UnitFamily family, String displayLabel) {
    }
}
