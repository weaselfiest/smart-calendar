"""Тесты NLP-парсера на правилах."""
from datetime import datetime

import pytest

from app.services.nlp.rules import parse_with_rules

NOW = datetime(2026, 6, 10, 12, 0)  # среда


@pytest.mark.parametrize(
    "text, title, due, priority, project",
    [
        ("сдать отчёт по матану в пятницу к 15:00 #универ !важно",
         "сдать отчёт по матану", datetime(2026, 6, 12, 15, 0), "high", "универ"),
        ("купить продукты завтра", "купить продукты", datetime(2026, 6, 11, 18, 0), "normal", None),
        ("созвон с командой через 3 дня в 10:30 #работа",
         "созвон с командой", datetime(2026, 6, 13, 10, 30), "normal", "работа"),
        ("почитать книгу !низкий", "почитать книгу", None, "low", None),
        ("оплатить интернет до 25 июня", "оплатить интернет", datetime(2026, 6, 25, 18, 0), "normal", None),
        ("просто задача без даты", "просто задача без даты", None, "normal", None),
        ("встреча завтра в 9 утра", "встреча", datetime(2026, 6, 11, 9, 0), "normal", None),
        ("сделать презентацию к понедельнику !!",
         "сделать презентацию", datetime(2026, 6, 15, 18, 0), "high", None),
        ("позвонить маме в 7 вечера", "позвонить маме", datetime(2026, 6, 10, 19, 0), "normal", None),
        ("тренировка в субботу в 14 часов", "тренировка", datetime(2026, 6, 13, 14, 0), "normal", None),
    ],
)
def test_parse(text, title, due, priority, project):
    r = parse_with_rules(text, NOW)
    assert r["title"] == title
    assert r["due_at"] == due
    assert r["priority"] == priority
    assert r["project_name"] == project
