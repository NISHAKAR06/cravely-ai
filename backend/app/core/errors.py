"""Structured domain exceptions mapped cleanly to HTTP and MCP error payloads."""

from __future__ import annotations

from typing import Any


class DomainError(Exception):
    def __init__(
        self,
        message: str,
        rule_code: str,
        status_code: int = 400,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.rule_code = rule_code
        self.status_code = status_code
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": self.rule_code,
            "message": self.message,
            "details": self.details,
        }


class GuardrailViolation(DomainError):
    def __init__(
        self,
        message: str,
        rule_code: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message=message, rule_code=rule_code, status_code=422, details=details)


class NotFoundError(DomainError):
    def __init__(self, message: str, rule_code: str = "NOT_FOUND") -> None:
        super().__init__(message=message, rule_code=rule_code, status_code=404)


class UnauthorizedError(DomainError):
    def __init__(self, message: str = "Invalid or missing bearer token.") -> None:
        super().__init__(message=message, rule_code="UNAUTHORIZED", status_code=401)


class ConflictError(DomainError):
    def __init__(
        self,
        message: str,
        rule_code: str = "CONFLICT",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message=message, rule_code=rule_code, status_code=409, details=details)

