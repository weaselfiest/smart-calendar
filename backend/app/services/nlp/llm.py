"""Уровень 2 NLP (опционально): разбор фраз и тексты через LLM.

Используется любой OpenAI-совместимый chat-completions API (Ollama локально,
VseGPT, ProxyAPI, OpenRouter и т.п.). Включается заполнением
LLM_API_URL / LLM_API_KEY / LLM_MODEL в .env. Если переменные пусты или запрос
упал — вызывающий код тихо откатывается на парсер правил.
"""
import json
import re
from datetime import datetime, timedelta

import httpx

from ...config import settings

_WEEKDAYS_RU = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]

_RECURRENCES = ("daily", "weekly", "monthly")

_TASK_SCHEMA = (
    '{"title": str, "due_at": str|null, "priority": "low"|"normal"|"high", '
    '"project_name": str|null, "recurrence": "daily"|"weekly"|"monthly"|null}'
)

_TASK_RULES = """Правила:
- title — суть задачи без даты, приоритета и названия проекта;
- due_at — срок в формате ISO 8601 (YYYY-MM-DDTHH:MM:SS) или null, если срока нет;
  если время не указано, используй 18:00; даты бери ТОЛЬКО из календаря ниже, не вычисляй сам;
  если назван день недели («в пятницу»), найди строку этого дня в календаре и скопируй дату из неё;
- priority — high, если есть слова вроде «важно/срочно»; low — «неважно/потом»; иначе normal;
- project_name — если упомянут контекст/проект (учёба, работа, конкретный курс), иначе null;
- recurrence — daily для «каждый день», weekly для «каждую неделю / каждый понедельник»,
  monthly для «каждый месяц»; иначе null. Для «каждый вторник» поставь due_at на ближайший вторник."""


def llm_enabled() -> bool:
    return bool(settings.llm_api_url and settings.llm_api_key and settings.llm_model)


def _calendar_hint(now: datetime) -> str:
    """Календарик ближайших двух недель, чтобы модель не считала дни недели сама."""
    lines = []
    for i in range(15):
        d = now + timedelta(days=i)
        mark = " — сегодня" if i == 0 else " — завтра" if i == 1 else ""
        lines.append(f"{_WEEKDAYS_RU[d.weekday()]} = {d.strftime('%Y-%m-%d')}{mark}")
    return "Календарь ближайших дней:\n" + "\n".join(lines)


async def chat(system: str, user: str, max_tokens: int = 400) -> str | None:
    """Один запрос к chat-completions API. None при любой ошибке."""
    if not llm_enabled():
        return None
    body = {
        "model": settings.llm_model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0,
        "max_tokens": max_tokens,
    }
    try:
        async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
            resp = await client.post(
                settings.llm_api_url,
                headers={"Authorization": f"Bearer {settings.llm_api_key}"},
                json=body,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]
    except Exception:
        return None


def _normalize_task(data: dict, fallback_title: str) -> dict | None:
    """Приводит ответ модели к формату parse_with_rules; None, если совсем мусор."""
    try:
        due_at = datetime.fromisoformat(data["due_at"]) if data.get("due_at") else None
    except (ValueError, TypeError):
        due_at = None
    title = str(data.get("title") or "").strip() or fallback_title
    if not title:
        return None
    priority = data.get("priority") if data.get("priority") in ("low", "normal", "high") else "normal"
    return {
        "title": title[:500],
        "due_at": due_at,
        "priority": priority,
        "project_name": (str(data["project_name"]).strip() or None) if data.get("project_name") else None,
        "recurrence": data.get("recurrence") if data.get("recurrence") in _RECURRENCES else None,
    }


async def parse_with_llm(text: str, now: datetime | None = None) -> dict | None:
    """Одна задача из фразы. Возвращает dict как у parse_with_rules или None."""
    now = now or datetime.now()
    system = (
        "Ты — парсер задач для приложения-планировщика. Получаешь фразу на русском языке.\n"
        f"Верни ТОЛЬКО JSON без пояснений и markdown, со схемой:\n{_TASK_SCHEMA}\n\n"
        f"{_TASK_RULES}\n"
        f"Сейчас: {now.strftime('%Y-%m-%d %H:%M')}.\n{_calendar_hint(now)}"
    )
    content = await chat(system, text, max_tokens=300)
    if content is None:
        return None
    match = re.search(r"\{.*\}", content, re.DOTALL)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    return _normalize_task(data, text.strip())


async def parse_many_with_llm(text: str, now: datetime | None = None) -> list[dict] | None:
    """Все задачи из произвольного текста (письмо, заметка). None при ошибке."""
    now = now or datetime.now()
    system = (
        "Ты — парсер задач для приложения-планировщика. Получаешь текст на русском языке "
        "(письмо, сообщение, заметку), в котором может быть несколько дел.\n"
        "Извлеки ВСЕ задачи и верни ТОЛЬКО JSON-массив без пояснений и markdown, "
        f"каждый элемент со схемой:\n{_TASK_SCHEMA}\n\n"
        f"{_TASK_RULES}\n"
        "- не выдумывай задачи, которых нет в тексте; обычно их 1–7.\n"
        f"Сейчас: {now.strftime('%Y-%m-%d %H:%M')}.\n{_calendar_hint(now)}"
    )
    content = await chat(system, text, max_tokens=1500)
    if content is None:
        return None
    match = re.search(r"\[.*\]", content, re.DOTALL)
    if not match:
        return None
    try:
        items = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    if not isinstance(items, list):
        return None
    tasks = [t for t in (_normalize_task(i, "") for i in items if isinstance(i, dict)) if t]
    return tasks or None
