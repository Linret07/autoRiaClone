package com.autoriaclone.entity;

import com.autoriaclone.entity.enums.AccountType;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "users")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, nullable = false)
    private String email;

    @JsonIgnore
    @Column(nullable = false)
    private String password;

    private String fullName;
    private String phone;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "role_id", nullable = false)
    private Role role;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private AccountType accountType = AccountType.BASIC;

    private LocalDateTime premiumExpiresAt;

    @Builder.Default
    private boolean banned = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "dealership_id")
    private Dealership dealership;

    @Transient
    public boolean hasActivePremium() {
        return accountType == AccountType.PREMIUM
                && (premiumExpiresAt == null || premiumExpiresAt.isAfter(LocalDateTime.now()));
    }

    public boolean expirePremiumIfNeeded() {
        if (accountType == AccountType.PREMIUM && premiumExpiresAt != null
                && !premiumExpiresAt.isAfter(LocalDateTime.now())) {
            accountType = AccountType.BASIC;
            return true;
        }
        return false;
    }
}
