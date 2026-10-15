package com.myoguard.integration.http;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.myoguard.common.BizException;
import com.myoguard.common.ErrorCode;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.net.http.HttpClient;
import java.time.Duration;

/** Factory for RestClients talking to internal services (own ObjectMapper: no ID-to-string rule, no nulls). */
public final class HttpClients {
    private static final ObjectMapper MAPPER = Jackson2ObjectMapperBuilder.json()
            .serializationInclusion(JsonInclude.Include.NON_NULL)
            .build();

    private HttpClients() {
    }

    public static ObjectMapper mapper() {
        return MAPPER;
    }

    public static RestClient create(String baseUrl, int connectTimeoutMs, int readTimeoutMs) {
        HttpClient http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofMillis(connectTimeoutMs))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .messageConverters(converters -> {
                    converters.removeIf(c -> c instanceof MappingJackson2HttpMessageConverter);
                    converters.add(new MappingJackson2HttpMessageConverter(MAPPER));
                })
                .build();
    }

    /**
     * Translates transport/HTTP failures of an internal service into a contract error code.
     *
     * @param unavailable code used when the service cannot be reached
     * @param failed      code used when the service answered with an error
     */
    public static BizException translate(Exception e, String service, ErrorCode unavailable, ErrorCode failed,
                                         ErrorCode notFound) {
        if (e instanceof BizException be) {
            return be;
        }
        if (e instanceof RestClientResponseException re) {
            int status = re.getStatusCode().value();
            String body = re.getResponseBodyAsString();
            if (body.length() > 300) {
                body = body.substring(0, 300);
            }
            if (status == 404 && notFound != null) {
                return new BizException(notFound, service + " resource not found: " + body);
            }
            if (status == 503) {
                return new BizException(unavailable == ErrorCode.AI_SERVICE_UNAVAILABLE ? ErrorCode.AI_MODEL_NOT_LOADED : unavailable,
                        service + " not ready (503): " + body);
            }
            return new BizException(failed, service + " error " + status + ": " + body);
        }
        if (e instanceof ResourceAccessException) {
            return new BizException(unavailable, service + " unavailable: " + rootMessage(e));
        }
        return new BizException(failed, service + " call failed: " + rootMessage(e));
    }

    private static String rootMessage(Throwable t) {
        Throwable c = t;
        while (c.getCause() != null && c.getCause() != c) {
            c = c.getCause();
        }
        return c.getClass().getSimpleName() + (c.getMessage() == null ? "" : " " + c.getMessage());
    }
}
