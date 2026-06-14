"""Интеграционные тесты API (in-memory SQLite)."""
import os

os.environ["DATABASE_URL"] = "sqlite:///./test.db"
os.environ["LLM_API_URL"] = ""  # тесты герметичны: только парсер правил, без нейросети

import pytest
from fastapi.testclient import TestClient

from app.database import Base, engine
from app.main import app


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c


def auth_headers(client) -> dict:
    resp = client.post("/api/auth/register", json={"email": "test@test.ru", "password": "secret123"})
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_register_login_me(client):
    headers = auth_headers(client)
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "test@test.ru"
    # повторная регистрация запрещена
    assert client.post("/api/auth/register", json={"email": "test@test.ru", "password": "secret123"}).status_code == 409
    # логин
    login = client.post("/api/auth/login", data={"username": "test@test.ru", "password": "secret123"})
    assert login.status_code == 200


def test_task_crud(client):
    headers = auth_headers(client)
    created = client.post("/api/tasks", json={"title": "Тестовая задача", "priority": "high"}, headers=headers)
    assert created.status_code == 201
    task_id = created.json()["id"]

    tasks = client.get("/api/tasks", headers=headers).json()
    assert len(tasks) == 1

    updated = client.patch(f"/api/tasks/{task_id}", json={"completed": True}, headers=headers)
    assert updated.json()["completed"] is True
    assert updated.json()["completed_at"] is not None

    assert client.delete(f"/api/tasks/{task_id}", headers=headers).status_code == 204
    assert client.get("/api/tasks", headers=headers).json() == []


def test_smart_create(client):
    headers = auth_headers(client)
    resp = client.post("/api/tasks/smart", json={"text": "сдать отчёт в пятницу к 15:00 #универ !важно"}, headers=headers)
    assert resp.status_code == 201
    task = resp.json()
    assert task["title"] == "сдать отчёт"
    assert task["priority"] == "high"
    assert task["due_at"] is not None
    # проект создался автоматически
    projects = client.get("/api/projects", headers=headers).json()
    assert any(p["name"] == "универ" for p in projects)


def test_parse_preview(client):
    headers = auth_headers(client)
    resp = client.post("/api/parse", json={"text": "купить продукты завтра"}, headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["title"] == "купить продукты"
    assert body["source"] in ("rules", "llm")


def test_analytics_and_ics(client):
    headers = auth_headers(client)
    client.post("/api/tasks/smart", json={"text": "задача один завтра"}, headers=headers)
    client.post("/api/tasks/smart", json={"text": "задача два завтра"}, headers=headers)

    summary = client.get("/api/analytics/summary", headers=headers).json()
    assert summary["total_active"] == 2

    token = client.get("/api/auth/me", headers=headers).json()["calendar_token"]
    ics = client.get(f"/api/calendar/{token}.ics")
    assert ics.status_code == 200
    assert ics.text.count("BEGIN:VEVENT") == 2


def test_archive(client):
    headers = auth_headers(client)
    task_id = client.post("/api/tasks", json={"title": "В архив"}, headers=headers).json()["id"]
    keep_id = client.post("/api/tasks", json={"title": "Остаётся"}, headers=headers).json()["id"]

    archived = client.patch(f"/api/tasks/{task_id}", json={"archived": True}, headers=headers)
    assert archived.status_code == 200 and archived.json()["archived"] is True

    # активный список архив не показывает, archived=true — только архив
    assert [t["id"] for t in client.get("/api/tasks", headers=headers).json()] == [keep_id]
    assert [t["id"] for t in client.get("/api/tasks?archived=true", headers=headers).json()] == [task_id]
    # аналитика архив не считает
    assert client.get("/api/analytics/summary", headers=headers).json()["total_active"] == 1

    # вернуть из архива
    client.patch(f"/api/tasks/{task_id}", json={"archived": False}, headers=headers)
    assert len(client.get("/api/tasks", headers=headers).json()) == 2


def _urfu_ics() -> bytes:
    """Календарь в духе расписания УрФУ: TZID=Asia/Yekaterinburg + недельный RRULE."""
    from datetime import datetime, timedelta

    start = (datetime.now() + timedelta(days=14)).replace(hour=10, minute=0, second=0, microsecond=0)
    second = start + timedelta(days=1, hours=2)
    fmt = "%Y%m%dT%H%M%S"
    return (
        "BEGIN:VCALENDAR\r\n"
        "VERSION:2.0\r\n"
        "PRODID:-//UrFU//Schedule//RU\r\n"
        "X-WR-CALNAME:Расписание УрФУ\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:lesson-1@urfu.ru\r\n"
        f"DTSTART;TZID=Asia/Yekaterinburg:{start.strftime(fmt)}\r\n"
        f"DTEND;TZID=Asia/Yekaterinburg:{(start + timedelta(minutes=90)).strftime(fmt)}\r\n"
        "SUMMARY:Математический анализ\r\n"
        "LOCATION:Тургенева 4\\, ауд. 150\r\n"
        "RRULE:FREQ=WEEKLY;COUNT=3\r\n"
        "END:VEVENT\r\n"
        "BEGIN:VEVENT\r\n"
        "UID:lesson-2@urfu.ru\r\n"
        f"DTSTART;TZID=Asia/Yekaterinburg:{second.strftime(fmt)}\r\n"
        f"DTEND;TZID=Asia/Yekaterinburg:{(second + timedelta(minutes=90)).strftime(fmt)}\r\n"
        "SUMMARY:Основы проектной деятельности\r\n"
        "END:VEVENT\r\n"
        "END:VCALENDAR\r\n"
    ).encode("utf-8")


def test_import_ics(client):
    headers = auth_headers(client)
    ics = _urfu_ics()

    resp = client.post("/api/import/ics", files={"file": ("schedule.ics", ics, "text/calendar")}, headers=headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["created"] == 4  # 3 повтора RRULE + 1 обычное событие
    assert body["skipped_duplicates"] == 0
    assert body["project_name"] == "Расписание УрФУ"

    tasks = client.get("/api/tasks", headers=headers).json()
    assert len(tasks) == 4
    lesson = next(t for t in tasks if "анализ" in t["title"])
    assert lesson["due_at"] is not None
    assert "Тургенева 4, ауд. 150" in lesson["description"]

    # повторный импорт того же файла дублей не создаёт
    again = client.post("/api/import/ics", files={"file": ("schedule.ics", ics, "text/calendar")}, headers=headers).json()
    assert again["created"] == 0
    assert again["skipped_duplicates"] == 4

    # без файла и ссылки — ошибка
    assert client.post("/api/import/ics", data={}, headers=headers).status_code == 400


def test_recurrence_parse_and_spawn(client):
    headers = auth_headers(client)

    # NLP-правила распознают повторение
    parsed = client.post("/api/parse", json={"text": "зарядка каждый день в 9 утра", "fast": True}, headers=headers).json()
    assert parsed["recurrence"] == "daily"
    assert parsed["title"] == "зарядка"
    parsed = client.post("/api/parse", json={"text": "созвон каждый понедельник", "fast": True}, headers=headers).json()
    assert parsed["recurrence"] == "weekly"
    assert parsed["due_at"] is not None

    # выполнение повторяющейся задачи создаёт следующий экземпляр
    from datetime import datetime, timedelta

    due = (datetime.now() + timedelta(days=1)).replace(hour=18, minute=0, second=0, microsecond=0)
    created = client.post(
        "/api/tasks",
        json={"title": "Еженедельный отчёт", "recurrence": "weekly", "due_at": due.isoformat()},
        headers=headers,
    ).json()
    client.patch(f"/api/tasks/{created['id']}", json={"completed": True}, headers=headers)

    active = client.get("/api/tasks?completed=false", headers=headers).json()
    assert len(active) == 1
    assert active[0]["title"] == "Еженедельный отчёт"
    assert active[0]["recurrence"] == "weekly"
    assert active[0]["due_at"] == (due + timedelta(weeks=1)).isoformat()

    # повторное выполнение того же экземпляра второй раз не плодит копий
    client.patch(f"/api/tasks/{created['id']}", json={"completed": True}, headers=headers)
    assert len(client.get("/api/tasks?completed=false", headers=headers).json()) == 1


def test_subtasks(client):
    headers = auth_headers(client)
    task_id = client.post("/api/tasks", json={"title": "Курсовая"}, headers=headers).json()["id"]

    resp = client.put(
        f"/api/tasks/{task_id}/subtasks",
        json=[{"title": "Введение"}, {"title": "Глава 1", "done": True}, {"title": "Заключение"}],
        headers=headers,
    )
    assert resp.status_code == 200
    subs = resp.json()["subtasks"]
    assert [s["title"] for s in subs] == ["Введение", "Глава 1", "Заключение"]
    assert [s["done"] for s in subs] == [False, True, False]

    # отметка одного пункта
    toggled = client.patch(f"/api/tasks/{task_id}/subtasks/{subs[0]['id']}", json={"done": True}, headers=headers)
    assert toggled.json()["subtasks"][0]["done"] is True

    # подзадачи приходят и в общем списке задач
    listed = client.get("/api/tasks", headers=headers).json()
    assert len(listed[0]["subtasks"]) == 3


def test_smart_batch_rules_fallback(client):
    headers = auth_headers(client)
    text = "сдать отчёт завтра к 15:00 #универ !важно\nкупить продукты\nсозвон в пятницу в 10:00 #работа"
    resp = client.post("/api/tasks/smart-batch", json={"text": text}, headers=headers)
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["source"] == "rules"  # LLM в тестах не настроен
    titles = [t["title"] for t in body["tasks"]]
    assert titles == ["сдать отчёт", "купить продукты", "созвон"]
    assert body["tasks"][0]["priority"] == "high"
    assert body["tasks"][0]["due_at"] is not None
    # проекты создались автоматически
    projects = {p["name"] for p in client.get("/api/projects", headers=headers).json()}
    assert {"универ", "работа"} <= projects


def test_board_columns(client):
    headers = auth_headers(client)
    col = client.post("/api/board-columns", json={"name": "В работе"}, headers=headers)
    assert col.status_code == 201
    col_id = col.json()["id"]
    assert [c["name"] for c in client.get("/api/board-columns", headers=headers).json()] == ["В работе"]

    # задача переезжает в пользовательскую колонку
    task_id = client.post("/api/tasks", json={"title": "Тикет"}, headers=headers).json()["id"]
    moved = client.patch(f"/api/tasks/{task_id}", json={"board_column_id": col_id}, headers=headers)
    assert moved.json()["board_column_id"] == col_id

    # удаление колонки возвращает задачу в колонки по срокам
    assert client.delete(f"/api/board-columns/{col_id}", headers=headers).status_code == 204
    assert client.get("/api/tasks", headers=headers).json()[0]["board_column_id"] is None


def test_decompose_requires_llm(client):
    headers = auth_headers(client)
    task_id = client.post("/api/tasks", json={"title": "Курсовая"}, headers=headers).json()["id"]
    resp = client.post(f"/api/tasks/{task_id}/decompose", headers=headers)
    assert resp.status_code == 400  # LLM в тестах выключена


def test_auth_required(client):
    assert client.get("/api/tasks").status_code == 401
