package com.myoguard.common;

import lombok.Getter;

@Getter
public class BizException extends RuntimeException {
    private final ErrorCode errorCode;

    public BizException(ErrorCode errorCode) {
        super(errorCode.getDefaultMessage());
        this.errorCode = errorCode;
    }

    public BizException(ErrorCode errorCode, String message) {
        super(message);
        this.errorCode = errorCode;
    }

    public BizException(ErrorCode errorCode, String message, Throwable cause) {
        super(message, cause);
        this.errorCode = errorCode;
    }

    public static BizException of(ErrorCode code, String message) {
        return new BizException(code, message);
    }

    public static BizException notFound(String what) {
        return new BizException(ErrorCode.RESOURCE_NOT_FOUND, what + " not found");
    }
}
