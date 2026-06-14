"""Импорт задач из ICS-календаря: файл или URL.

Рассчитан на университетские расписания (УрФУ: личный кабинет / Модеус отдают
iCalendar): таймзоны вида Asia/Yekaterinburg, переносы длинных строк,
повторяющиеся события (RRULE) — всё это берёт на себя библиотека icalendar
+ recurring-ical-events. Дубли отсекаются по UID события.
"""
from datetime import date, datetime, timedelta

import httpx
import icalendar
import recurring_ical_events
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Project, Task, User
from ..schemas import ImportResult

router = APIRouter(prefix="/api/import", tags=["import"])

MAX_SIZE = 5 * 1024 * 1024  # 5 МБ — расписание на семестр весит на порядки меньше
MAX_EVENTS = 500
HORIZON_DAYS = 730  # докуда разворачивать повторяющиеся события (окно нужно конечное)


def _to_local_naive(value) -> datetime:
    """DTSTART бывает датой (весь день) или датой-временем с таймзоной."""
    if isinstance(value, datetime):
        if value.tzinfo is not None:
            return value.astimezone().replace(tzinfo=None)
        return value
    # событие «весь день» — считаем дедлайном конец дня
    return datetime(value.year, value.month, value.day, 23, 59)


async def _fetch_url(url: str) -> bytes:
    if url.startswith("webcal://"):  # так оформляют подписные календари
        url = "https://" + url[len("webcal://"):]
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Ссылка должна начинаться с http(s):// или webcal://")
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=20) as http:
            resp = await http.get(url)
            resp.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Не удалось скачать календарь: {exc}") from exc
    if len(resp.content) > MAX_SIZE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Файл календаря слишком большой")
    return resp.content


@router.post("/ics", response_model=ImportResult)
async def import_ics(
    file: UploadFile | None = File(None),
    url: str | None = Form(None),
    project_id: int | None = Form(None),
    only_future: bool = Form(True),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Создаёт задачи из событий ICS. Повторный импорт того же файла дублей не плодит."""
    if file is None and not url:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Передайте файл .ics или ссылку на календарь")

    raw = await file.read() if file is not None else await _fetch_url(url)
    if len(raw) > MAX_SIZE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Файл календаря слишком большой")

    try:
        cal = icalendar.Calendar.from_ical(raw)
    except Exception as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Не удалось разобрать ICS: {exc}") from exc

    # проект: указанный пользователем или создаём по названию календаря
    if project_id is not None:
        project = db.get(Project, project_id)
        if project is None or project.owner_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Проект не найден")
    else:
        name = str(cal.get("X-WR-CALNAME") or "Расписание").strip()[:100]
        project = db.scalar(select(Project).where(Project.owner_id == user.id, Project.name.ilike(name)))
        if project is None:
            project = Project(owner_id=user.id, name=name, color="#6FD3C7")
            db.add(project)
            db.flush()

    now = datetime.now()
    window_start = now if only_future else now - timedelta(days=365)
    window_end = now + timedelta(days=HORIZON_DAYS)
    # разворачивает RRULE/EXDATE в конкретные события внутри окна
    events = recurring_ical_events.of(cal).between(window_start, window_end)

    existing_uids = set(
        db.scalars(select(Task.ics_uid).where(Task.owner_id == user.id, Task.ics_uid.is_not(None))).all()
    )

    created = skipped = 0
    for event in events[:MAX_EVENTS]:
        title = str(event.get("SUMMARY") or "").strip()
        dtstart = event.get("DTSTART")
        if not title or dtstart is None:
            continue
        due_at = _to_local_naive(dtstart.dt)
        # UID + дата начала: у повторяющихся событий UID общий на всю серию
        uid = f"{event.get('UID') or title}:{due_at.isoformat()}"[:255]
        if uid in existing_uids:
            skipped += 1
            continue
        existing_uids.add(uid)

        location = str(event.get("LOCATION") or "").strip()
        description = str(event.get("DESCRIPTION") or "").strip()
        db.add(Task(
            owner_id=user.id,
            project_id=project.id,
            title=title[:500],
            description="\n".join(part for part in (location, description) if part),
            due_at=due_at,
            ics_uid=uid,
        ))
        created += 1

    db.commit()
    return ImportResult(created=created, skipped_duplicates=skipped, project_id=project.id, project_name=project.name)
