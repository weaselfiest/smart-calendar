"""Уровень 1 NLP: детерминированный парсер на правилах.

Из фразы вида «сдать отчёт по матану в пятницу к 15:00 #универ !важно»
извлекает: заголовок, срок, приоритет, проект. Работает офлайн, без LLM.

Особенность: dateparser может разбить «в пятницу к 15:00» на два отдельных
фрагмента (день и время), поэтому мы собираем ВСЕ найденные фрагменты,
объединяем дату из одного с временем из другого и вырезаем оба из заголовка.
"""
import re
from datetime import datetime

from dateparser.search import search_dates

# --- приоритет: !важно, !срочно, !высокий, !!, !низкий, !неважно ---
_HIGH_RE = re.compile(r"(?:^|\s)(!{2,}|!\s*(важно|срочно|высокий|высок\w*))(?=\s|$)", re.IGNORECASE)
_LOW_RE = re.compile(r"(?:^|\s)!\s*(низкий|неважно|потом|низк\w*)(?=\s|$)", re.IGNORECASE)

# --- проект: #универ, #работа ---
_PROJECT_RE = re.compile(r"(?:^|\s)#([\wа-яё-]+)", re.IGNORECASE)

# --- повторение: каждый день / каждую неделю / каждый месяц / каждый вторник ---
_EVERY_DAY_RE = re.compile(r"\b(каждый\s+день|ежедневно)\b", re.IGNORECASE)
_EVERY_WEEK_RE = re.compile(r"\b(каждую\s+неделю|еженедельно)\b", re.IGNORECASE)
_EVERY_MONTH_RE = re.compile(r"\b(каждый\s+месяц|ежемесячно)\b", re.IGNORECASE)
# винительный падеж после «каждый/каждую/каждое»; заменяем на «в <день>» для dateparser
_EVERY_WEEKDAY_RE = re.compile(
    r"\bкажд(?:ый|ую|ое)\s+(понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)\b",
    re.IGNORECASE,
)

# фрагмент содержит явное время?
_HAS_TIME_RE = re.compile(r"\d{1,2}[:.]\d{2}|\d{1,2}\s*час|полдень|полночь|утра|вечера|\bв\s?\d{1,2}\b", re.IGNORECASE)

# дательный падеж дней недели -> именительный (dateparser понимает только его)
_WEEKDAY_DATIVE = {
    "понедельнику": "понедельник", "вторнику": "вторник", "среде": "среда",
    "четвергу": "четверг", "пятнице": "пятница", "субботе": "суббота", "воскресенью": "воскресенье",
}
_WEEKDAY_DATIVE_RE = re.compile(r"\b(к|ко)\s+(" + "|".join(_WEEKDAY_DATIVE) + r")\b", re.IGNORECASE)

# «в 9 утра», «в 7 вечера», «в 14 часов» — dateparser такое без двоеточия не берёт
_TIME_WORD_RE = re.compile(r"\bв\s?(\d{1,2})\s*(утра|вечера|ночи|час(?:а|ов)?)\b", re.IGNORECASE)
# фрагмент содержит явную дату/день (а не только время)?
_HAS_DATE_RE = re.compile(
    r"завтра|послезавтра|сегодня|понедельник|вторник|сред[ауы]|четверг|пятниц|суббот|воскресень"
    r"|январ|феврал|март|апрел|ма[яйе]\b|июн|июл|август|сентябр|октябр|ноябр|декабр"
    r"|через|недел|месяц|\d{1,2}[./]\d{1,2}|\bчисл",
    re.IGNORECASE,
)

_DATEPARSER_SETTINGS = {
    "PREFER_DATES_FROM": "future",   # «в пятницу» => ближайшая будущая пятница
    "DATE_ORDER": "DMY",             # 05.06 => 5 июня, а не 6 мая
}

DEFAULT_HOUR = 18  # если время не указано — конец рабочего дня, а не полночь

# предлоги-хвосты, остающиеся после вырезания даты («сдать отчёт в» -> «сдать отчёт»)
_TRAILING_JUNK_RE = re.compile(r"\s+(в|во|к|ко|на|до|через|за)\s*$", re.IGNORECASE)


def _clean_title(text: str) -> str:
    text = re.sub(r"\s{2,}", " ", text).strip(" ,.;:-—\t")
    text = _TRAILING_JUNK_RE.sub("", text)
    return text.strip()


def _extract_due(text: str, now: datetime) -> tuple[datetime | None, str]:
    """Возвращает (срок, текст без фрагментов даты)."""
    # «к понедельнику» -> «в понедельник», чтобы dateparser распознал
    text = _WEEKDAY_DATIVE_RE.sub(lambda m: "в " + _WEEKDAY_DATIVE[m.group(2).lower()], text)

    # своё извлечение «в 9 утра / в 7 вечера / в 14 часов»
    word_time: tuple[int, int] | None = None
    m = _TIME_WORD_RE.search(text)
    if m:
        hour = int(m.group(1)) % 24
        marker = m.group(2).lower()
        if marker == "вечера" and hour < 12:
            hour += 12
        word_time = (hour, 0)
        text = _TIME_WORD_RE.sub(" ", text, count=1)

    found = search_dates(text, languages=["ru"], settings={**_DATEPARSER_SETTINGS, "RELATIVE_BASE": now})
    if not found:
        if word_time is None:
            return None, text
        # есть только время — значит, сегодня
        return now.replace(hour=word_time[0], minute=word_time[1], second=0, microsecond=0), text

    date_part: datetime | None = None
    time_part: datetime | None = None
    for fragment, dt in found:
        has_date = bool(_HAS_DATE_RE.search(fragment))
        has_time = bool(_HAS_TIME_RE.search(fragment))
        if has_date:
            date_part = dt
        if has_time:
            time_part = dt
        if not has_date and not has_time and date_part is None:
            # фрагмент без явных признаков (редкость) считаем датой
            date_part = dt
        text = text.replace(fragment, " ", 1)

    base = date_part if date_part is not None else time_part
    if base is None:
        return None, text
    # после вырезания «завтра в 9» может остаться висячее «утра»/«вечера»
    text = re.sub(r"(?:^|\s)(утра|вечера)(?=\s|$)", " ", text, flags=re.IGNORECASE)
    due = base
    if word_time is not None:
        due = base.replace(hour=word_time[0], minute=word_time[1], second=0, microsecond=0)
    elif date_part is not None and time_part is not None:
        due = date_part.replace(hour=time_part.hour, minute=time_part.minute, second=0, microsecond=0)
    elif time_part is None:
        due = due.replace(hour=DEFAULT_HOUR, minute=0, second=0, microsecond=0)
    return due, text


def parse_with_rules(text: str, now: datetime | None = None) -> dict:
    """Возвращает dict с ключами title, due_at, priority, project_name."""
    now = now or datetime.now()
    working = text

    # 1. приоритет
    priority = "normal"
    if _HIGH_RE.search(working):
        priority = "high"
        working = _HIGH_RE.sub(" ", working)
    elif _LOW_RE.search(working):
        priority = "low"
        working = _LOW_RE.sub(" ", working)

    # 2. проект
    project_name = None
    m = _PROJECT_RE.search(working)
    if m:
        project_name = m.group(1)
        working = _PROJECT_RE.sub(" ", working)

    # 3. повторение («каждый вторник» дополнительно даёт дату — ближайший вторник)
    recurrence = None
    if _EVERY_DAY_RE.search(working):
        recurrence = "daily"
        working = _EVERY_DAY_RE.sub(" ", working)
    elif _EVERY_MONTH_RE.search(working):
        recurrence = "monthly"
        working = _EVERY_MONTH_RE.sub(" ", working)
    elif _EVERY_WEEK_RE.search(working):
        recurrence = "weekly"
        working = _EVERY_WEEK_RE.sub(" ", working)
    elif (m := _EVERY_WEEKDAY_RE.search(working)) is not None:
        recurrence = "weekly"
        working = _EVERY_WEEKDAY_RE.sub("в " + m.group(1), working, count=1)

    # 4. дата/время
    due_at, working = _extract_due(working, now)
    if recurrence is not None and due_at is None:
        # повторяющаяся задача без явной даты — стартуем с сегодняшнего дня
        due_at = now.replace(hour=DEFAULT_HOUR, minute=0, second=0, microsecond=0)

    title = _clean_title(working)
    if not title:  # вся фраза оказалась датой — оставим исходный текст
        title = text.strip()

    return {
        "title": title,
        "due_at": due_at,
        "priority": priority,
        "project_name": project_name,
        "recurrence": recurrence,
    }
