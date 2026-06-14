"""Напоминания: фоновая джоба (APScheduler) + доставка по WebSocket.

Раз в 30 секунд проверяем задачи, у которых наступило время напоминания,
и шлём событие во все открытые WebSocket-подключения пользователя.

Если remind_at не задан, время вычисляется от дедлайна по приоритету:
важные — за сутки, обычные — за час, неважные — в срок.
"""
import asyncio
from datetime import datetime, timedelta

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import WebSocket
from sqlalchemy import select

from ..database import SessionLocal
from ..models import Task


class ConnectionManager:
    """Хранит активные WebSocket-подключения по id пользователя."""

    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, user_id: int, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._connections.setdefault(user_id, set()).add(ws)

    async def disconnect(self, user_id: int, ws: WebSocket) -> None:
        async with self._lock:
            self._connections.get(user_id, set()).discard(ws)

    async def send_to_user(self, user_id: int, payload: dict) -> None:
        for ws in list(self._connections.get(user_id, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                await self.disconnect(user_id, ws)


manager = ConnectionManager()
scheduler = AsyncIOScheduler()


# «умное» время напоминания по умолчанию: отступ от дедлайна по приоритету
_DEFAULT_LEAD = {
    "high": timedelta(days=1),
    "normal": timedelta(hours=1),
    "low": timedelta(0),
}


def _effective_remind_at(task: Task) -> datetime | None:
    if task.remind_at is not None:
        return task.remind_at
    if task.due_at is not None:
        return task.due_at - _DEFAULT_LEAD.get(task.priority, timedelta(0))
    return None


async def check_reminders() -> None:
    """Находит задачи с наступившим временем напоминания и рассылает уведомления."""
    now = datetime.now()
    db = SessionLocal()
    try:
        # широкая выборка по SQL, точное время (с учётом приоритета) считаем в Python
        stmt = select(Task).where(
            Task.completed.is_(False),
            Task.archived.is_(False),
            Task.reminded.is_(False),
            ((Task.remind_at.is_not(None)) & (Task.remind_at <= now))
            | ((Task.remind_at.is_(None)) & (Task.due_at.is_not(None)) & (Task.due_at <= now + timedelta(days=1))),
        )
        for task in db.scalars(stmt):
            effective = _effective_remind_at(task)
            if effective is None or effective > now:
                continue
            task.reminded = True
            await manager.send_to_user(
                task.owner_id,
                {
                    "type": "reminder",
                    "task_id": task.id,
                    "title": task.title,
                    "due_at": task.due_at.isoformat() if task.due_at else None,
                },
            )
        db.commit()
    finally:
        db.close()


def start_scheduler() -> None:
    scheduler.add_job(check_reminders, "interval", seconds=30, id="reminders")
    scheduler.start()


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
