"""Small helpers for numbers inside Arabic (right-to-left) text.

A signed percentage or an ISO date inside Arabic text gets reordered by the
browser ("+79%" shows as "79%+"). Wrapping it in a left-to-right isolate
(U+2066 ... U+2069) keeps it intact; the marks are invisible.
"""

from __future__ import annotations

LRI, PDI = "\u2066", "\u2069"


def ltr(text: str) -> str:
    return f"{LRI}{text}{PDI}"


def sp(value: float, digits: int = 0) -> str:
    """Signed percentage, e.g. +79% / -3.5%."""
    return ltr(f"{value:+.{digits}f}%")


def dt(iso: str | None) -> str:
    return ltr(iso) if iso else ""


def plain(text: str) -> str:
    """Removes the isolate marks (for text sent to the language model)."""
    return text.replace(LRI, "").replace(PDI, "")
