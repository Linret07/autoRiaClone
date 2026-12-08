package com.autoriaclone.service;

import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.Set;

@Service
public class ProfanityFilterService {

    private static final Set<String> FORBIDDEN_ROOTS = Set.of(
            // Англійські
            "badword", "spam", "scam", "fuck", "shit", "bitch", "asshole", "bastard", "dick", "cunt",
            // Українські та російські корені
            "дурень", "лох", "кидалово", "матюк", "шахрай", "мошенник",
            "сука", "суки", "сучк",
            "бля", "блять", "бляд",
            "хуй", "хує", "хуя", "хую", "хуі", "нахуй", "похуй",
            "пизд", "пізд",
            "єбат", "ебат", "єбан", "ебан", "йоб", "уєбан", "уебан",
            "мудак", "мудил", "дебіл", "дебил", "ідіот", "идиот",
            "курва", "падло", "сволота", "гандон", "підар", "пидар"
    );

    public boolean containsProfanity(String text) {
        if (text == null || text.isBlank()) {
            return false;
        }
        String normalized = text.toLowerCase(Locale.ROOT)
                .replaceAll("[^а-яіїєґa-z0-9\\s]", " ");

        return FORBIDDEN_ROOTS.stream().anyMatch(normalized::contains);
    }
}
