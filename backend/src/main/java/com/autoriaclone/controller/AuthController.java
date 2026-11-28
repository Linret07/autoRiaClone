package com.autoriaclone.controller;

import com.autoriaclone.dto.*;
import com.autoriaclone.entity.Role;
import com.autoriaclone.entity.User;
import com.autoriaclone.entity.enums.AccountType;
import com.autoriaclone.entity.enums.RoleName;
import com.autoriaclone.repository.RoleRepository;
import com.autoriaclone.repository.UserRepository;
import com.autoriaclone.security.CustomUserDetails;
import com.autoriaclone.security.JwtService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;
import java.util.Map;
import java.time.LocalDateTime;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        String email = req.getEmail().trim().toLowerCase(Locale.ROOT);
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(email, req.getPassword()));
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if (user.expirePremiumIfNeeded()) userRepository.save(user);
        if (user.isBanned()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Ваш акаунт заблоковано менеджером");
        }
        String token = jwtService.generateToken(new CustomUserDetails(user));
        return new AuthResponse(token, user.getEmail(), user.getRole().getName().name(), user.getAccountType().name());
    }

    @PostMapping("/register")
    public AuthResponse register(@Valid @RequestBody RegisterRequest req,
                                 @RequestParam(defaultValue = "SELLER") RoleName roleName) {
        if (roleName == RoleName.ADMIN || roleName == RoleName.MANAGER) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Самостійна реєстрація доступна лише для BUYER або SELLER");
        }
        String email = req.getEmail().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmail(email)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email вже використовується");
        }
        Role role = roleRepository.findByName(roleName).orElseThrow();
        User user = userRepository.save(User.builder()
                .email(email)
                .password(passwordEncoder.encode(req.getPassword()))
                .fullName(req.getFullName())
                .phone(req.getPhone())
                .role(role)
                .accountType(AccountType.BASIC)
                .build());
        String token = jwtService.generateToken(new CustomUserDetails(user));
        return new AuthResponse(token, user.getEmail(), user.getRole().getName().name(), user.getAccountType().name());
    }

    @PostMapping("/upgrade-premium")
    public Map<String, Object> upgradeToPremium(@AuthenticationPrincipal CustomUserDetails principal,
                                                @Valid @RequestBody PremiumPurchaseRequest payment) {
        String cardNumber = payment.getCardNumber().replaceAll("\\s+", "");
        if (!cardNumber.matches("\\d{16}") || !payment.getExpiry().matches("(0[1-9]|1[0-2])/\\d{2}")
                || !payment.getCvv().matches("\\d{3}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Перевірте номер картки, термін дії та CVV");
        }

        User user = principal.getUser();
        if (user.expirePremiumIfNeeded()) userRepository.save(user);
        if (user.hasActivePremium()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ваш акаунт уже має PREMIUM");
        }
        user.setAccountType(AccountType.PREMIUM);
        user.setPremiumExpiresAt(LocalDateTime.now().plusDays(30));
        userRepository.save(user);
        return Map.of(
                "message", "Оплату успішно прийнято. PREMIUM активний 30 днів",
                "accountType", user.getAccountType(),
                "amountUah", 299,
                "premiumExpiresAt", user.getPremiumExpiresAt()
        );
    }
}
