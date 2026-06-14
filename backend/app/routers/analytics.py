"""Эндпоинты аналитики: сводные показатели для дашборда + ИИ-итоги недели."""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Task, User
from ..schemas import AiSummaryOut, AnalyticsOut
from ..services.nlp.llm import chat, llm_enabled

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

_WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]


@router.get("/summary", response_model=AnalyticsOut)
def summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now()
    week_ago = now - timedelta(days=7)
    tasks = db.scalars(select(Task).where(Task.owner_id == user.id, Task.archived.is_(False))).all()

    active = [t for t in tasks if not t.completed]
    by_weekday = {d: 0 for d in _WEEKDAYS}
    for t in active:
        if t.due_at:
            by_weekday[_WEEKDAYS[t.due_at.weekday()]] += 1

    by_project: dict[str, int] = {}
    for t in active:
        name = t.project.name if t.project else "Без проекта"
        by_project[name] = by_project.get(name, 0) + 1

    return AnalyticsOut(
        total_active=len(active),
        overdue=sum(1 for t in active if t.due_at and t.due_at < now),
        completed_last_7_days=sum(1 for t in tasks if t.completed_at and t.completed_at >= week_ago),
        created_last_7_days=sum(1 for t in tasks if t.created_at >= week_ago),
        by_weekday=by_weekday,
        by_project=by_project,
    )


@router.post("/ai-summary", response_model=AiSummaryOut)
async def ai_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Итоги недели и рекомендации от нейросети (по явной кнопке, не на каждый заход)."""
    if not llm_enabled():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нейросеть не настроена (LLM_* в .env)")

    now = datetime.now()
    week_ago = now - timedelta(days=7)
    week_ahead = now + timedelta(days=7)
    tasks = db.scalars(select(Task).where(Task.owner_id == user.id, Task.archived.is_(False))).all()

    active = [t for t in tasks if not t.completed]
    done_week = [t for t in tasks if t.completed_at and t.completed_at >= week_ago]
    overdue = sorted((t for t in active if t.due_at and t.due_at < now), key=lambda t: t.due_at)
    upcoming = sorted((t for t in active if t.due_at and now <= t.due_at <= week_ahead), key=lambda t: t.due_at)

    def _fmt(items: list[Task], limit: int = 6) -> str:
        lines = [f"- {t.title} (срок {t.due_at:%d.%m %H:%M}{', важно' if t.priority == 'high' else ''})" for t in items[:limit]]
        if len(items) > limit:
            lines.append(f"- … и ещё {len(items) - limit}")
        return "\n".join(lines) or "- нет"

    facts = (
        f"Сегодня {now:%d.%m.%Y}.\n"
        f"Выполнено за 7 дней: {len(done_week)}.\n"
        f"Просрочено сейчас: {len(overdue)}.\n{_fmt(overdue)}\n"
        f"Дедлайны ближайших 7 дней: {len(upcoming)}.\n{_fmt(upcoming)}\n"
        f"Всего активных задач: {len(active)}."
    )
    system = (
        "Ты — ассистент планировщика задач. По фактам ниже напиши пользователю итоги недели: "
        "2–3 предложения о состоянии дел, затем 2–3 конкретные рекомендации, что сделать в первую очередь. "
        "Обращайся на «вы», пиши обычным текстом без markdown-заголовков, рекомендации начинай с «—». "
        "Опирайся только на факты, ничего не выдумывай."
    )
    text = await chat(system, facts, max_tokens=500)
    if not text:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Нейросеть не ответила, попробуйте ещё раз")
    return AiSummaryOut(text=text.strip())
