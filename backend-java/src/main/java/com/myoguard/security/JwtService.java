package com.myoguard.security;

import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.domain.enums.Role;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Date;
import java.util.UUID;

@Service
public class JwtService {
    private final SecretKey key;
    private final MyoGuardProperties.Jwt cfg;

    public JwtService(MyoGuardProperties props) {
        this.cfg = props.getJwt();
        if (cfg.getSecret() == null || cfg.getSecret().isBlank()) {
            throw new IllegalStateException("myoguard.jwt.secret must be configured");
        }
        byte[] raw = cfg.getSecret().getBytes(StandardCharsets.UTF_8);
        if (raw.length < 32) {
            try {
                raw = MessageDigest.getInstance("SHA-256").digest(raw);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }
        this.key = Keys.hmacShaKeyFor(raw);
    }

    public long expiresInSeconds() {
        return cfg.getExpiresInSeconds();
    }

    public String issue(Long userId, String username, Role role) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .issuer(cfg.getIssuer())
                .subject(String.valueOf(userId))
                .claim("username", username)
                .claim("role", role.name())
                .issuedAt(new Date(now))
                .expiration(new Date(now + cfg.getExpiresInSeconds() * 1000))
                .signWith(key)
                .compact();
    }

    public CurrentUser parse(String token) {
        try {
            Claims c = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
            return CurrentUser.user(Long.valueOf(c.getSubject()), c.get("username", String.class),
                    Role.valueOf(c.get("role", String.class)), c.getId(), c.getExpiration().getTime());
        } catch (JwtException | IllegalArgumentException e) {
            throw new BizException(ErrorCode.UNAUTHORIZED, "invalid or expired token");
        }
    }
}
