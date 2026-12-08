package com.selfcheckout.entity;

import java.util.List;

public class Dish {

    private String name;
    private String category;
    private String foodPreference;
    private int baseServings = 1;
    private List<Ingredient> ingredients;

    public Dish() {
    }

    public Dish(String name, String category,
                String foodPreference,
                List<Ingredient> ingredients) {
        this(name, category, foodPreference, 1, ingredients);
    }

    public Dish(String name, String category,
                String foodPreference,
                int baseServings,
                List<Ingredient> ingredients) {

        this.name = name;
        this.category = category;
        this.foodPreference = foodPreference;
        this.baseServings = Math.max(1, baseServings);
        this.ingredients = ingredients;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public String getFoodPreference() {
        return foodPreference;
    }

    public void setFoodPreference(String foodPreference) {
        this.foodPreference = foodPreference;
    }

    public int getBaseServings() {
        return baseServings;
    }

    public void setBaseServings(int baseServings) {
        this.baseServings = Math.max(1, baseServings);
    }

    public List<Ingredient> getIngredients() {
        return ingredients;
    }

    public void setIngredients(List<Ingredient> ingredients) {
        this.ingredients = ingredients;
    }
}
