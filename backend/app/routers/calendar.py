"""ICS-экспорт: подписка на задачи из Google Calendar / Apple Calendar.

Ссылка содержит секретный calendar_token пользователя, поэтому логин не нужен —
именно так работают подписные календари (webcal).
"""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Task, User

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


@router.get("/{token}.ics")
def export_ics(token: str, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.calendar_token == token))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND)

    tasks = db.scalars(
        select(Task).where(
            Task.owner_id == user.id,
            Task.completed.is_(False),
            Task.archived.is_(False),
            Task.due_at.is_not(None),
        )
    ).all()

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Deadliner//RU",
        "X-WR-CALNAME:Deadliner",
    ]
    for t in tasks:
        start = t.due_at
        end = start + timedelta(minutes=30)
        lines += [
            "BEGIN:VEVENT",
            f"UID:deadliner-task-{t.id}@deadliner",
            f"DTSTART:{start.strftime('%Y%m%dT%H%M%S')}",
            f"DTEND:{end.strftime('%Y%m%dT%H%M%S')}",
            f"SUMMARY:{_escape(t.title)}",
            f"DESCRIPTION:{_escape(t.description or '')}",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return Response("\r\n".join(lines), media_type="text/calendar; charset=utf-8")
