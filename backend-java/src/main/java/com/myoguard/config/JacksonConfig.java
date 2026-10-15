package com.myoguard.config;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonSerializer;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.BeanProperty;
import com.fasterxml.jackson.databind.ser.ContextualSerializer;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * Global JSON rules:
 * <ul>
 *   <li>{@link Long}: ID properties ({@code id}, {@code *Id}, {@code *Ids}) and any value beyond JavaScript's
 *   safe integer range are JSON strings; counters and epoch-millisecond timestamps stay numeric;</li>
 *   <li>{@link LocalDateTime} is written as ISO-8601 with the server offset, e.g. 2026-10-13T14:30:00+08:00.</li>
 * </ul>
 */
@Configuration
public class JacksonConfig {

    public static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer myoguardJackson() {
        return builder -> builder
                .serializerByType(Long.class, new SafeLongSerializer(null))
                .serializerByType(LocalDateTime.class, new OffsetLocalDateTimeSerializer())
                .deserializerByType(LocalDateTime.class, new FlexibleLocalDateTimeDeserializer());
    }

    /**
     * Boxed Long: properties named {@code id} / {@code *Id} are always strings (snowflake IDs); any value outside
     * JavaScript's safe integer range is a string too (covers IDs inside maps / lists); everything else
     * (counters, epoch-ms) stays numeric.
     */
    static class SafeLongSerializer extends JsonSerializer<Long> implements ContextualSerializer {
        private static final long JS_SAFE = 9_007_199_254_740_991L;
        private final Boolean forceString;

        SafeLongSerializer(Boolean forceString) {
            this.forceString = forceString;
        }

        @Override
        public void serialize(Long value, JsonGenerator gen, SerializerProvider serializers) throws IOException {
            if (Boolean.TRUE.equals(forceString) || Math.abs(value) > JS_SAFE) {
                gen.writeString(value.toString());
            } else {
                gen.writeNumber(value);
            }
        }

        @Override
        public JsonSerializer<?> createContextual(SerializerProvider prov, BeanProperty property) {
            if (property == null) {
                return this;
            }
            String n = property.getName();
            boolean idLike = "id".equals(n) || n.endsWith("Id") || n.endsWith("Ids");
            return new SafeLongSerializer(idLike);
        }
    }

    static class OffsetLocalDateTimeSerializer extends JsonSerializer<LocalDateTime> {
        @Override
        public void serialize(LocalDateTime value, JsonGenerator gen, SerializerProvider serializers) throws IOException {
            gen.writeString(value.atZone(ZONE).toOffsetDateTime().withNano((value.getNano() / 1_000_000) * 1_000_000)
                    .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME));
        }
    }

    static class FlexibleLocalDateTimeDeserializer extends JsonDeserializer<LocalDateTime> {
        @Override
        public LocalDateTime deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
            String text = p.getValueAsString();
            if (text == null || text.isBlank()) {
                return null;
            }
            text = text.trim();
            if (text.chars().allMatch(Character::isDigit)) {
                return LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(Long.parseLong(text)), ZONE);
            }
            try {
                return OffsetDateTime.parse(text).atZoneSameInstant(ZONE).toLocalDateTime();
            } catch (Exception ignore) {
                return LocalDateTime.parse(text.replace(' ', 'T'));
            }
        }
    }
}
