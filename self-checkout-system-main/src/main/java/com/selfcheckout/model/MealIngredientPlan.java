package com.selfcheckout.model;

import java.math.BigDecimal;

public class MealIngredientPlan {

    private final String ingredientName;
    private final String cookingQuantityDisplay;
    private final String matchedProductName;
    private final String retailPackSizeDisplay;
    private final boolean packSizeVerified;
    private final String availabilityStatus;
    private final boolean available;
    private final boolean hasPackCalculation;
    private final Integer packsToPurchase;
    private final BigDecimal productPrice;
    private final BigDecimal totalPurchaseCost;
    private final String remainingQuantityDisplay;
    private final double estimatedConsumptionCost;

    public MealIngredientPlan(String ingredientName,
                              String cookingQuantityDisplay,
                              String matchedProductName,
                              String retailPackSizeDisplay,
                              boolean packSizeVerified,
                              String availabilityStatus,
                              boolean available,
                              boolean hasPackCalculation,
                              Integer packsToPurchase,
                              BigDecimal productPrice,
                              BigDecimal totalPurchaseCost,
                              String remainingQuantityDisplay,
                              double estimatedConsumptionCost) {
        this.ingredientName = ingredientName;
        this.cookingQuantityDisplay = cookingQuantityDisplay;
        this.matchedProductName = matchedProductName;
        this.retailPackSizeDisplay = retailPackSizeDisplay;
        this.packSizeVerified = packSizeVerified;
        this.availabilityStatus = availabilityStatus;
        this.available = available;
        this.hasPackCalculation = hasPackCalculation;
        this.packsToPurchase = packsToPurchase;
        this.productPrice = productPrice;
        this.totalPurchaseCost = totalPurchaseCost;
        this.remainingQuantityDisplay = remainingQuantityDisplay;
        this.estimatedConsumptionCost = estimatedConsumptionCost;
    }

    public String getIngredientName() {
        return ingredientName;
    }

    public String getCookingQuantityDisplay() {
        return cookingQuantityDisplay;
    }

    public String getMatchedProductName() {
        return matchedProductName;
    }

    public String getRetailPackSizeDisplay() {
        return retailPackSizeDisplay;
    }

    public boolean isPackSizeVerified() {
        return packSizeVerified;
    }

    public String getAvailabilityStatus() {
        return availabilityStatus;
    }

    public boolean isAvailable() {
        return available;
    }

    public boolean isHasPackCalculation() {
        return hasPackCalculation;
    }

    public Integer getPacksToPurchase() {
        return packsToPurchase;
    }

    public BigDecimal getProductPrice() {
        return productPrice;
    }

    public BigDecimal getTotalPurchaseCost() {
        return totalPurchaseCost;
    }

    public String getRemainingQuantityDisplay() {
        return remainingQuantityDisplay;
    }

    public double getEstimatedConsumptionCost() {
        return estimatedConsumptionCost;
    }
}
