package com.myoguard.security;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;

/** BCrypt for user passwords; SHA-256 for device secrets (verified on every chunk, must be cheap). */
@Service
public class PasswordService {
    private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder(10);
    private final SecureRandom random = new SecureRandom();

    public String hashPassword(String raw) {
        return bcrypt.encode(raw);
    }

    public boolean matchesPassword(String raw, String hash) {
        return raw != null && hash != null && bcrypt.matches(raw, hash);
    }

    public String hashSecret(String secret) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8));
            return "sha256:" + HexFormat.of().formatHex(d);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public boolean matchesSecret(String secret, String hash) {
        if (secret == null || hash == null) {
            return false;
        }
        return MessageDigest.isEqual(hashSecret(secret).getBytes(StandardCharsets.UTF_8), hash.getBytes(StandardCharsets.UTF_8));
    }

    public String newDeviceSecret() {
        byte[] b = new byte[24];
        random.nextBytes(b);
        return "ds_" + HexFormat.of().formatHex(b);
    }
}
