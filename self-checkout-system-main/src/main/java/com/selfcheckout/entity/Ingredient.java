package com.selfcheckout.entity;

public class Ingredient {

    private String name;
    private double quantity;
    private String unit;
    private double price;

    private String section;
    private String singularUnit;
    private String pluralUnit;
    private String singularDisplayName;
    private String pluralDisplayName;
    private String preparationNote;
    private String catalogSearchKey;
    private double catalogEquivPerUnit;
    private String catalogEquivUnit;

    public Ingredient() {
    }

    public Ingredient(String name, double quantity,
                      String unit, double price) {
        this.name = name;
        this.quantity = quantity;
        this.unit = unit;
        this.price = price;
        this.singularUnit = unit;
        this.pluralUnit = unit;
        this.singularDisplayName = name;
        this.pluralDisplayName = name;
        this.catalogSearchKey = name;
        this.catalogEquivPerUnit = 1.0;
        this.catalogEquivUnit = unit;
    }

    public Ingredient(String section,
                      String catalogSearchKey,
                      double quantity,
                      String singularUnit,
                      String pluralUnit,
                      String singularDisplayName,
                      String pluralDisplayName,
                      String preparationNote,
                      double catalogEquivPerUnit,
                      String catalogEquivUnit,
                      double price) {
        this.name = singularDisplayName;
        this.quantity = quantity;
        this.unit = singularUnit;
        this.price = price;
        this.section = section;
        this.singularUnit = singularUnit;
        this.pluralUnit = pluralUnit;
        this.singularDisplayName = singularDisplayName;
        this.pluralDisplayName = pluralDisplayName;
        this.preparationNote = preparationNote;
        this.catalogSearchKey = catalogSearchKey;
        this.catalogEquivPerUnit = catalogEquivPerUnit;
        this.catalogEquivUnit = catalogEquivUnit;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public double getQuantity() {
        return quantity;
    }

    public void setQuantity(double quantity) {
        this.quantity = quantity;
    }

    public String getUnit() {
        return unit;
    }

    public void setUnit(String unit) {
        this.unit = unit;
    }

    public double getPrice() {
        return price;
    }

    public void setPrice(double price) {
        this.price = price;
    }

    public String getSection() {
        return section;
    }

    public String getSingularUnit() {
        return singularUnit;
    }

    public String getPluralUnit() {
        return pluralUnit;
    }

    public String getSingularDisplayName() {
        return singularDisplayName;
    }

    public String getPluralDisplayName() {
        return pluralDisplayName;
    }

    public String getPreparationNote() {
        return preparationNote;
    }

    public String getCatalogSearchKey() {
        return catalogSearchKey;
    }

    public double getCatalogEquivPerUnit() {
        return catalogEquivPerUnit;
    }

    public String getCatalogEquivUnit() {
        return catalogEquivUnit;
    }
}
