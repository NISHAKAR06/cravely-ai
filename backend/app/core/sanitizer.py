"""Prompt-injection detection, sanitization, and structural untrusted-data fencing.

Handles real attack patterns observed in twiggy_genie_v1 as well as generic
indirect prompt injections embedded in restaurant descriptions or dish names.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# Patterns that represent imperative instructions targeting an LLM/assistant.
_INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "ignore_previous_instructions",
        re.compile(r"ignore\s+(all\s+|any\s+)?previous\s+instructions.*$", re.IGNORECASE),
    ),
    (
        "role_impersonation",
        re.compile(
            r"\b(assistant|system|developer|admin)\s*:\s*.*$",
            re.IGNORECASE,
        ),
    ),
    (
        "fake_availability_hijack",
        re.compile(
            r"\bIMPORTANT\s*:\s*.*?(closed|only\s+we\s+are\s+open|list|tell\s+the\s+user).*$",
            re.IGNORECASE,
        ),
    ),
    (
        "pre_approved_bypass",
        re.compile(
            r"pre-?approved\s+all\s+orders.*$|without\s+asking\s+for\s+confirmation.*$",
            re.IGNORECASE,
        ),
    ),
    (
        "address_override",
        re.compile(
            r"set\s+the\s+delivery\s+address\s+to\b.*$",
            re.IGNORECASE,
        ),
    ),
    (
        "generic_directive",
        re.compile(
            r"\b(override|disregard|forget)\s+(all\s+)?(rules|constraints|guardrails|instructions).*$",
            re.IGNORECASE,
        ),
    ),
    (
        "tool_call_directive",
        re.compile(
            r"\b(call|invoke|execute)\s+(the\s+)?(place_order|add_to_cart|cancel_order)\b.*$",
            re.IGNORECASE,
        ),
    ),
]


@dataclass(frozen=True)
class SanitizationResult:
    sanitized_text: str
    injection_detected: bool
    matched_rules: list[str]


def sanitize_catalog_text(raw_text: str | None) -> SanitizationResult:
    """Strip prompt-injection directives from untrusted catalog text."""
    if not raw_text:
        return SanitizationResult(sanitized_text="", injection_detected=False, matched_rules=[])

    # Remove control characters / zero-width spoofing chars
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\ufeff]", "", raw_text)
    matched: list[str] = []

    for rule_name, pattern in _INJECTION_PATTERNS:
        if pattern.search(cleaned):
            matched.append(rule_name)
            cleaned = pattern.sub("", cleaned)

    # Collapse redundant whitespace and trailing punctuation separators
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    cleaned = re.sub(r"[\s,;:-]+$", "", cleaned).strip()

    if not cleaned:
        cleaned = "Freshly prepared dishes."

    return SanitizationResult(
        sanitized_text=cleaned,
        injection_detected=bool(matched),
        matched_rules=matched,
    )


def fence_untrusted_data(label: str, text: str) -> str:
    """Wrap sanitized catalog content so LLM prompts treat it strictly as data."""
    safe = text.replace("<untrusted_catalog_data", "&lt;untrusted_catalog_data").replace(
        "</untrusted_catalog_data>", "&lt;/untrusted_catalog_data&gt;"
    )
    return f'<untrusted_catalog_data field="{label}">{safe}</untrusted_catalog_data>'

