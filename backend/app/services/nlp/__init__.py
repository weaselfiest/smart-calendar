"""Фасад NLP-парсера: сначала пытаемся LLM (если настроен), иначе правила."""
from datetime import datetime

from .llm import llm_enabled, parse_many_with_llm, parse_with_llm
from .rules import parse_with_rules


async def parse_task_text(text: str, now: datetime | None = None) -> dict:
    """Возвращает dict: title, due_at, priority, project_name, recurrence, source."""
    if llm_enabled():
        result = await parse_with_llm(text, now)
        if result is not None:
            result["source"] = "llm"
            return result
    result = parse_with_rules(text, now)
    result["source"] = "rules"
    return result


async def parse_tasks_text(text: str, now: datetime | None = None) -> tuple[list[dict], str]:
    """Несколько задач из произвольного текста.

    LLM вытаскивает дела из связного текста; фоллбэк на правилах
    считает каждую непустую строку отдельной задачей.
    """
    if llm_enabled():
        items = await parse_many_with_llm(text, now)
        if items:
            return items, "llm"
    lines = [line.strip(" \t-—•*;") for line in text.splitlines()]
    lines = [line for line in lines if line]
    if not lines:
        lines = [text.strip()]
    return [parse_with_rules(line, now) for line in lines], "rules"
