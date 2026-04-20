#!/usr/bin/env python3
"""
MLX-backed LLM sidecar for the stock screening app.

Provides two subcommands invoked by the Node.js server:

    python3 mlx_analyzer.py analyze-pdf   < input.json   > output.json
    python3 mlx_analyzer.py ai-evaluate   < input.json   > output.json

Input/output is JSON on stdin/stdout so the Node side never has to
shell-escape large payloads.

Model: defaults to ``google/gemma-4-e4b-it`` (overridable with the
``MLX_MODEL`` environment variable) loaded through ``mlx_lm``. MLX is
Apple-silicon only; on any other platform (or when mlx/mlx_lm is not
installed) the script exits with ``{"ok": false, "error": "..."}`` so the
server can surface a clean 503 to the UI instead of crashing.
"""
from __future__ import annotations

import json
import os
import re
import sys
import traceback
from typing import Any

DEFAULT_MODEL = os.environ.get("MLX_MODEL", "google/gemma-4-e4b-it")
MAX_PDF_CHARS = int(os.environ.get("MLX_MAX_PDF_CHARS", "60000"))
MAX_TOKENS_ANALYZE = int(os.environ.get("MLX_MAX_TOKENS_ANALYZE", "2048"))
MAX_TOKENS_EVAL = int(os.environ.get("MLX_MAX_TOKENS_EVAL", "2048"))


# ─────────────────────────── MLX loader ────────────────────────────────────

_loaded: dict[str, Any] = {}


def _load_model() -> tuple[Any, Any, Any]:
    """Lazy-load mlx_lm and the Gemma model. Cached across calls."""
    if "model" in _loaded:
        return _loaded["model"], _loaded["tokenizer"], _loaded["generate"]
    try:
        from mlx_lm import load as mlx_load, generate as mlx_generate
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(
            "mlx_lm is not available. Install with `pip install mlx-lm` on "
            "Apple Silicon to enable local LLM analysis."
        ) from exc

    model, tokenizer = mlx_load(DEFAULT_MODEL)
    _loaded["model"] = model
    _loaded["tokenizer"] = tokenizer
    _loaded["generate"] = mlx_generate
    return model, tokenizer, mlx_generate


def _chat(prompt: str, system: str, max_tokens: int) -> str:
    """Run a chat-style completion through the loaded Gemma model."""
    model, tokenizer, generate = _load_model()

    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": prompt},
    ]

    if hasattr(tokenizer, "apply_chat_template"):
        full_prompt = tokenizer.apply_chat_template(
            messages, tokenize=False, add_generation_prompt=True
        )
    else:
        full_prompt = f"{system}\n\n{prompt}\n"

    return generate(
        model,
        tokenizer,
        prompt=full_prompt,
        max_tokens=max_tokens,
        verbose=False,
    )


# ─────────────────────────── JSON helpers ───────────────────────────────────

_JSON_BLOCK_RE = re.compile(r"\{[\s\S]*\}")


def _extract_json(text: str) -> Any:
    """Pull the first JSON object out of LLM output, tolerating prose/fences."""
    if not text:
        raise ValueError("empty LLM response")
    stripped = text.strip()
    # Remove ```json fences if present.
    if stripped.startswith("```"):
        stripped = re.sub(r"^```[a-zA-Z]*\n", "", stripped)
        stripped = re.sub(r"\n```\s*$", "", stripped)
        stripped = stripped.strip()
    try:
        return json.loads(stripped)
    except json.JSONDecodeError:
        match = _JSON_BLOCK_RE.search(stripped)
        if not match:
            raise
        return json.loads(match.group(0))


# ─────────────────────────── Prompts ────────────────────────────────────────

ANALYZE_SYSTEM = (
    "You are a financial analyst. You read company documents (annual reports, "
    "investor presentations, concalls, news releases) and extract structured "
    "insights. You always respond with a single JSON object and nothing else."
)


def _analyze_prompt(company: str, source: str, text: str) -> str:
    return (
        f"Company: {company}\n"
        f"Document source: {source}\n"
        f"Document text (may be truncated):\n"
        f"-----\n{text}\n-----\n\n"
        "Return a single JSON object with exactly this shape:\n"
        "{\n"
        '  "summary": "2-4 sentence executive summary",\n'
        '  "key_points": ["bullet 1", "bullet 2", ...],\n'
        '  "events": [\n'
        "     {\n"
        '        "date": "YYYY-MM-DD or YYYY-MM or YYYY",\n'
        '        "title": "short headline",\n'
        '        "description": "1-2 sentences of context",\n'
        '        "importance": "low|medium|high"\n'
        "     }\n"
        "  ],\n"
        '  "sentiment": "positive|neutral|negative",\n'
        '  "financial_highlights": ["metric: value", ...],\n'
        '  "risks": ["..."],\n'
        '  "opportunities": ["..."]\n'
        "}\n\n"
        "Only include events that have an explicit date in the document. If a "
        "field has no relevant content, return an empty array/string. Output JSON only."
    )


EVALUATE_SYSTEM = (
    "You are a long-term equity analyst. Given a company's financials and "
    "already-analyzed documents, you produce a rigorous investment evaluation "
    "as a single JSON object and nothing else."
)


def _evaluate_prompt(company: str, context_json: str) -> str:
    return (
        f"Company: {company}\n"
        "Context (financials + prior document analyses) in JSON:\n"
        "-----\n"
        f"{context_json}\n"
        "-----\n\n"
        "Return a single JSON object with exactly these keys. Each value is "
        "an object with `verdict` (short phrase) and `reasoning` (2-4 sentences):\n"
        "{\n"
        '  "good_entry_point": {"verdict": "...", "reasoning": "..."},\n'
        '  "good_exit_point": {"verdict": "...", "reasoning": "..."},\n'
        '  "risk": {"verdict": "...", "reasoning": "..."},\n'
        '  "reason_for_entry": {"verdict": "...", "reasoning": "..."},\n'
        '  "reason_for_exit": {"verdict": "...", "reasoning": "..."},\n'
        '  "moat": {"verdict": "...", "reasoning": "..."},\n'
        '  "management_quality": {"verdict": "...", "reasoning": "..."},\n'
        '  "financial_health": {"verdict": "...", "reasoning": "..."},\n'
        '  "growth_prospects": {"verdict": "...", "reasoning": "..."},\n'
        '  "valuation": {"verdict": "...", "reasoning": "..."},\n'
        '  "red_flags": {"verdict": "...", "reasoning": "..."},\n'
        '  "overall": {"verdict": "Buy|Hold|Avoid|Sell", "reasoning": "..."}\n'
        "}\n\n"
        "Base every conclusion strictly on the provided context. If the "
        "context is insufficient for a field, say so in the reasoning and set "
        'verdict to "Insufficient data". Output JSON only.'
    )


# ─────────────────────────── Commands ───────────────────────────────────────


def cmd_analyze_pdf(payload: dict[str, Any]) -> dict[str, Any]:
    company = payload.get("company") or payload.get("code") or "Unknown"
    source = payload.get("source") or payload.get("filename") or "document"
    text = (payload.get("text") or "").strip()
    if not text:
        raise ValueError("no text provided for analysis")
    truncated = len(text) > MAX_PDF_CHARS
    if truncated:
        text = text[:MAX_PDF_CHARS]

    raw = _chat(
        prompt=_analyze_prompt(company, source, text),
        system=ANALYZE_SYSTEM,
        max_tokens=MAX_TOKENS_ANALYZE,
    )
    data = _extract_json(raw)
    if not isinstance(data, dict):
        raise ValueError("model did not return a JSON object")

    data.setdefault("summary", "")
    data.setdefault("key_points", [])
    data.setdefault("events", [])
    data.setdefault("sentiment", "neutral")
    data.setdefault("financial_highlights", [])
    data.setdefault("risks", [])
    data.setdefault("opportunities", [])
    data["source"] = source
    data["truncated"] = truncated
    data["model"] = DEFAULT_MODEL
    return {"ok": True, "analysis": data}


def cmd_ai_evaluate(payload: dict[str, Any]) -> dict[str, Any]:
    company = payload.get("company") or payload.get("code") or "Unknown"
    context = payload.get("context")
    if context is None:
        raise ValueError("no context provided for evaluation")

    context_json = json.dumps(context, indent=2, default=str)
    if len(context_json) > MAX_PDF_CHARS:
        context_json = context_json[:MAX_PDF_CHARS] + "\n... (truncated)"

    raw = _chat(
        prompt=_evaluate_prompt(company, context_json),
        system=EVALUATE_SYSTEM,
        max_tokens=MAX_TOKENS_EVAL,
    )
    data = _extract_json(raw)
    if not isinstance(data, dict):
        raise ValueError("model did not return a JSON object")
    data["model"] = DEFAULT_MODEL
    return {"ok": True, "evaluation": data}


COMMANDS = {
    "analyze-pdf": cmd_analyze_pdf,
    "ai-evaluate": cmd_ai_evaluate,
}


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        json.dump(
            {"ok": False, "error": f"usage: {sys.argv[0]} <{'|'.join(COMMANDS)}>"},
            sys.stdout,
        )
        return 2

    cmd = COMMANDS[sys.argv[1]]
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except json.JSONDecodeError as exc:
        json.dump({"ok": False, "error": f"invalid JSON on stdin: {exc}"}, sys.stdout)
        return 2

    try:
        result = cmd(payload)
    except Exception as exc:  # noqa: BLE001
        json.dump(
            {
                "ok": False,
                "error": str(exc),
                "trace": traceback.format_exc(),
            },
            sys.stdout,
        )
        return 1

    json.dump(result, sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
