package com.kai987.smartinventory.web.dto.admin;

public record AdminSummaryResponse(
        int productCount,
        long totalStock,
        int orderCount,
        int customerCount,
        int lowStockCount,
        int lowStockThreshold,
        String inventoryValueYen,
        java.util.List<LowStockProduct> lowStockProducts) {
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    public record LowStockProduct(String id, String name, String nameJa, String nameZh, int stock) { }
}
