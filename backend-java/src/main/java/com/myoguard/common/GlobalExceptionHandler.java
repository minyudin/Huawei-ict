package com.myoguard.common;

import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.stream.Collectors;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    private ResponseEntity<ApiResponse<Void>> build(ErrorCode code, String msg) {
        return ResponseEntity.status(code.getHttpStatus()).body(ApiResponse.fail(code, msg));
    }

    @ExceptionHandler(BizException.class)
    public ResponseEntity<ApiResponse<Void>> handleBiz(BizException e) {
        if (e.getErrorCode().getCode() >= 6000) {
            log.warn("[{}] {}", e.getErrorCode().getCode(), e.getMessage());
        } else {
            log.debug("[{}] {}", e.getErrorCode().getCode(), e.getMessage());
        }
        return build(e.getErrorCode(), e.getMessage());
    }

    @ExceptionHandler(BindException.class)
    public ResponseEntity<ApiResponse<Void>> handleBind(BindException e) {
        String msg = e.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getField).map(f -> f + " invalid").collect(Collectors.joining("; "));
        if (msg.isEmpty()) {
            msg = e.getMessage();
        }
        StringBuilder sb = new StringBuilder();
        for (FieldError fe : e.getBindingResult().getFieldErrors()) {
            if (!sb.isEmpty()) sb.append("; ");
            sb.append(fe.getField()).append(": ").append(fe.getDefaultMessage());
        }
        return build(ErrorCode.INVALID_PARAM, sb.isEmpty() ? msg : sb.toString());
    }

    @ExceptionHandler({ConstraintViolationException.class, MissingServletRequestParameterException.class,
            MethodArgumentTypeMismatchException.class, MissingServletRequestPartException.class,
            MissingRequestHeaderException.class, IllegalArgumentException.class})
    public ResponseEntity<ApiResponse<Void>> handleParam(Exception e) {
        return build(ErrorCode.INVALID_PARAM, e.getMessage());
    }

    /** Unique-key races (two concurrent registrations, re-creating a soft-deleted code) are conflicts, not 9001. */
    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<ApiResponse<Void>> handleDuplicate(org.springframework.dao.DuplicateKeyException e) {
        log.debug("duplicate key: {}", e.getMostSpecificCause().getMessage());
        return build(ErrorCode.RESOURCE_CONFLICT, "resource already exists (unique key conflict)");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> handleNotReadable(HttpMessageNotReadableException e) {
        return build(ErrorCode.INVALID_PARAM, "request body is not valid JSON or has wrong field types");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Void>> handleUpload(MaxUploadSizeExceededException e) {
        return build(ErrorCode.INVALID_PARAM, "uploaded file too large");
    }

    @ExceptionHandler({NoHandlerFoundException.class, NoResourceFoundException.class})
    public ResponseEntity<ApiResponse<Void>> handleNoHandler(Exception e) {
        return build(ErrorCode.RESOURCE_NOT_FOUND, "endpoint not found");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiResponse<Void>> handleMethod(HttpRequestMethodNotSupportedException e) {
        return ResponseEntity.status(405).body(ApiResponse.fail(ErrorCode.INVALID_PARAM, e.getMessage()));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiResponse<Void>> handleMedia(HttpMediaTypeNotSupportedException e) {
        return ResponseEntity.status(415).body(ApiResponse.fail(ErrorCode.INVALID_PARAM, e.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleOther(Exception e) {
        log.error("Unhandled error", e);
        return build(ErrorCode.INTERNAL_ERROR, "internal error: " + e.getClass().getSimpleName());
    }
}
