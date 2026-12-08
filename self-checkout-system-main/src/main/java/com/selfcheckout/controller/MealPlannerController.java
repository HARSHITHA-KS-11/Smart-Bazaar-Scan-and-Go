
package com.selfcheckout.controller;

import com.selfcheckout.entity.Dish;
import com.selfcheckout.model.MealIngredientPlan;
import com.selfcheckout.model.RecipeSection;
import com.selfcheckout.service.MealPlannerService;

import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@Controller
public class MealPlannerController {

    private final MealPlannerService mealPlannerService;

    public MealPlannerController(
            MealPlannerService mealPlannerService) {
        this.mealPlannerService = mealPlannerService;
    }

    // Display Meal Planner Page
    @GetMapping("/meal-planner")
    public String mealPlannerPage(
            HttpSession session, Model model) {

        if (session.getAttribute("userId") == null) {
            return "redirect:/login";
        }

        model.addAttribute("dishes",
                mealPlannerService.getAllDishes());

        return "meal-planner";
    }

    // Generate Meal Plan
    @PostMapping("/generate-meal")
    public String generateMeal(
            @RequestParam String dishName,
            @RequestParam String preference,
            @RequestParam int people,
            @RequestParam double budget,
            HttpSession session,
            Model model) {

        if (session.getAttribute("userId") == null) {
            return "redirect:/login";
        }

        // Validate customer input
        if (people < 1 || people > 50 || budget <= 0) {

            model.addAttribute("error",
                    "Enter a valid number of people and budget.");

            model.addAttribute("dishes",
                    mealPlannerService.getAllDishes());

            return "meal-planner";
        }

        // Search for selected dish
        List<Dish> matchingDishes =
                mealPlannerService.searchDishes(dishName.trim());

        Dish selectedDish = matchingDishes.stream()
                .filter(dish -> dish.getName()
                        .equalsIgnoreCase(dishName.trim()))
                .filter(dish -> dish.getFoodPreference()
                        .equalsIgnoreCase(preference))
                .findFirst()
                .orElse(null);

        if (selectedDish == null) {

            model.addAttribute("error",
                    "Dish not found for the selected food preference.");

            model.addAttribute("dishes",
                    mealPlannerService.getAllDishes());

            return "meal-planner";
        }

        double totalCost = mealPlannerService.computeScaledRecipeCost(selectedDish, people);
        List<RecipeSection> recipeSections = mealPlannerService.buildCookbookSections(selectedDish, people);
        List<MealIngredientPlan> mealPlanItems = mealPlannerService.buildPurchasePlan(selectedDish, people);

        BigDecimal actualShoppingBill = mealPlanItems.stream()
                .filter(MealIngredientPlan::isAvailable)
                .map(MealIngredientPlan::getTotalPurchaseCost)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        long unavailableItemCount = mealPlanItems.stream()
                .filter(item -> !item.isAvailable())
                .count();

        boolean actualWithinBudget = actualShoppingBill.doubleValue() <= budget;

        // Send meal plan details to the webpage
        model.addAttribute("selectedDish", selectedDish);

        model.addAttribute("recipeSections", recipeSections);

        model.addAttribute("mealPlanItems", mealPlanItems);

        model.addAttribute("people", people);

        model.addAttribute("preference", preference);

        model.addAttribute("budget", budget);

        model.addAttribute("totalCost", totalCost);

        model.addAttribute("recipeConsumptionCost", totalCost);

        model.addAttribute("actualShoppingBill", actualShoppingBill);

        model.addAttribute("unavailableItemCount", unavailableItemCount);

        model.addAttribute("withinBudget",
                totalCost <= budget);

        model.addAttribute("actualWithinBudget", actualWithinBudget);

        model.addAttribute("dishes",
                mealPlannerService.getAllDishes());

        return "meal-planner";
    }
}
