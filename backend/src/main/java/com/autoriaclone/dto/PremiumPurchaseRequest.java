package com.autoriaclone.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class PremiumPurchaseRequest {
    @NotBlank
    private String cardNumber;

    @NotBlank
    private String expiry;

    @NotBlank
    private String cvv;
}
