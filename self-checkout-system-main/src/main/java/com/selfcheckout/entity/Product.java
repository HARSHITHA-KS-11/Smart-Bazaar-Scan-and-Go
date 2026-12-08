
package com.selfcheckout.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

@Entity
@Table(
    name = "products",
    indexes = {
        @Index(name = "idx_products_barcode", columnList = "barcode")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(unique = true, nullable = true)
    private String barcode;

    @Column(nullable = true, precision = 10, scale = 2)
    private BigDecimal price;

    @Column(name = "stock_qty", nullable = true)
    private Integer stockQty;

    @Column(nullable = false)
    private String category;

    @Column(name = "unit")
    private String unit;

    @Column(name = "pack_size", length = 128)
    private String packSize;

    @Column(name = "pack_size_verified")
    private Boolean packSizeVerified;

    @Column(name = "item_number", length = 64)
    private String itemNumber;

    @Column(name = "image_path")
    private String imagePath;

    @Transient
    public String getPackSizeSource() {
        return Boolean.TRUE.equals(packSizeVerified)
                ? "VERIFIED_PACKAGING"
                : "STANDARD_CATALOG_SIZE";
    }

    @Transient
    public boolean isPricePending() {
        return price == null;
    }

    @Transient
    public boolean isStockPending() {
        return stockQty == null;
    }

    @Transient
    public boolean isBarcodePending() {
        return barcode == null || barcode.isBlank();
    }

    @Transient
    public String getVerificationStatus() {
        return (!isPricePending() && !isStockPending() && !isBarcodePending())
                ? "VERIFIED"
                : "PENDING_VERIFICATION";
    }
}
