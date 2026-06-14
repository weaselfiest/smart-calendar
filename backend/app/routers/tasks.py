"""Эндпоинты задач: CRUD, фильтры, «умное» создание из фразы, повторы."""
from datetime import datetime, timedelta

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

import json
import re

from ..auth import get_current_user
from ..database import get_db
from ..models import BoardColumn, Project, Subtask, Task, User
from ..schemas import ParseIn, SmartBatchOut, SubtaskIn, SubtaskToggle, TaskCreate, TaskOut, TaskUpdate
from ..services.nlp import parse_task_text, parse_tasks_text
from ..services.nlp.llm import chat, llm_enabled

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


def _get_owned(task_id: int, user: User, db: Session) -> Task:
    task = db.get(Task, task_id)
    if task is None or task.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Задача не найдена")
    return task


_RECURRENCE_STEP = {
    "daily": timedelta(days=1),
    "weekly": timedelta(weeks=1),
    "monthly": relativedelta(months=1),
}


def _spawn_next_occurrence(task: Task, db: Session) -> None:
    """Выполнили повторяющуюся задачу — создаём следующий экземпляр.

    Если задача была сильно просрочена, прокручиваем срок до ближайшего будущего,
    чтобы не плодить уже просроченные повторы.
    """
    step = _RECURRENCE_STEP.get(task.recurrence or "")
    if step is None or task.due_at is None:
        return
    now = datetime.now()
    next_due = task.due_at + step
    while next_due <= now:
        next_due = next_due + step
    remind_at = None
    if task.remind_at is not None:
        remind_at = next_due - (task.due_at - task.remind_at)  # тот же отступ от срока
    db.add(Task(
        owner_id=task.owner_id,
        project_id=task.project_id,
        title=task.title,
        description=task.description,
        priority=task.priority,
        recurrence=task.recurrence,
        due_at=next_due,
        remind_at=remind_at,
    ))


@router.get("", response_model=list[TaskOut])
def list_tasks(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    project_id: int | None = None,
    completed: bool | None = None,
    archived: bool = Query(False, description="Показать архив вместо активных задач"),
    due_from: datetime | None = Query(None, description="Срок от (для календарной сетки)"),
    due_to: datetime | None = Query(None, description="Срок до"),
):
    stmt = select(Task).where(Task.owner_id == user.id, Task.archived.is_(archived))
    if project_id is not None:
        stmt = stmt.where(Task.project_id == project_id)
    if completed is not None:
        stmt = stmt.where(Task.completed.is_(completed))
    if due_from is not None:
        stmt = stmt.where(Task.due_at >= due_from)
    if due_to is not None:
        stmt = stmt.where(Task.due_at <= due_to)
    return db.scalars(stmt.order_by(Task.due_at.is_(None), Task.due_at)).all()


@router.post("", response_model=TaskOut, status_code=201)
def create_task(data: TaskCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if data.project_id is not None:
        project = db.get(Project, data.project_id)
        if project is None or project.owner_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Проект не найден")
    task = Task(owner_id=user.id, **data.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


def _resolve_project(name: str | None, user: User, db: Session) -> int | None:
    """id проекта по имени; несуществующий создаётся автоматически."""
    if not name:
        return None
    project = db.scalar(select(Project).where(Project.owner_id == user.id, Project.name.ilike(name)))
    if project is None:
        project = Project(owner_id=user.id, name=name)
        db.add(project)
        db.flush()
    return project.id


def _task_from_parsed(parsed: dict, user: User, db: Session) -> Task:
    return Task(
        owner_id=user.id,
        title=parsed["title"],
        priority=parsed["priority"],
        recurrence=parsed.get("recurrence"),
        due_at=parsed["due_at"],
        project_id=_resolve_project(parsed.get("project_name"), user, db),
    )


@router.post("/smart", response_model=TaskOut, status_code=201)
async def create_task_smart(data: ParseIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Создание задачи из фразы естественным языком (NLP).

    Пример: «сдать отчёт по матану в пятницу к 15:00 #универ !важно».
    Если упомянут несуществующий проект — он создаётся автоматически.
    """
    parsed = await parse_task_text(data.text)
    task = _task_from_parsed(parsed, user, db)
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.post("/smart-batch", response_model=SmartBatchOut, status_code=201)
async def create_tasks_batch(data: ParseIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Разбор произвольного текста (письмо, заметка) на несколько задач.

    LLM вытаскивает дела из связного текста; без LLM каждая строка — задача.
    """
    parsed_list, source = await parse_tasks_text(data.text)
    tasks = [_task_from_parsed(parsed, user, db) for parsed in parsed_list[:20]]
    db.add_all(tasks)
    db.commit()
    for task in tasks:
        db.refresh(task)
    return SmartBatchOut(tasks=tasks, source=source)


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, data: TaskUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = _get_owned(task_id, user, db)
    changes = data.model_dump(exclude_unset=True)
    if changes.get("project_id") is not None:
        project = db.get(Project, changes["project_id"])
        if project is None or project.owner_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Проект не найден")
    if changes.get("board_column_id") is not None:
        column = db.get(BoardColumn, changes["board_column_id"])
        if column is None or column.owner_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Колонка не найдена")
    if "completed" in changes:
        task.completed_at = datetime.now() if changes["completed"] else None
        if changes["completed"] and not task.completed:
            _spawn_next_occurrence(task, db)  # повтор: следующий экземпляр
    if "remind_at" in changes and changes["remind_at"] is not None:
        task.reminded = False  # перенесли напоминание — оно снова активно
    for field, value in changes.items():
        setattr(task, field, value)
    db.commit()
    db.refresh(task)
    return task


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_get_owned(task_id, user, db))
    db.commit()


@router.post("/{task_id}/decompose", response_model=TaskOut)
async def decompose_task(task_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """ИИ-декомпозиция: нейросеть разбивает задачу на шаги и дописывает их в чек-лист."""
    if not llm_enabled():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нейросеть не настроена (LLM_* в .env)")
    task = _get_owned(task_id, user, db)

    system = (
        "Ты — ассистент планировщика задач. Разбей задачу пользователя на 3–6 коротких конкретных шагов.\n"
        "Верни ТОЛЬКО JSON-массив строк без пояснений и markdown, например: "
        '["Составить план", "Написать черновик"].\n'
        "Каждый шаг — глагол + что сделать, не длиннее 60 символов, на русском языке. "
        "Не повторяй шаги, которые уже есть в чек-листе."
    )
    parts = [f"Задача: {task.title}"]
    if task.description:
        parts.append(f"Описание: {task.description}")
    if task.due_at:
        parts.append(f"Срок: {task.due_at:%d.%m.%Y %H:%M}")
    if task.subtasks:
        parts.append("Уже в чек-листе: " + "; ".join(s.title for s in task.subtasks))

    content = await chat(system, "\n".join(parts), max_tokens=400)
    match = re.search(r"\[.*\]", content or "", re.DOTALL)
    if not match:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Нейросеть не ответила, попробуйте ещё раз")
    try:
        steps = json.loads(match.group(0))
    except json.JSONDecodeError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Нейросеть вернула некорректный ответ")

    existing = {s.title.lower() for s in task.subtasks}
    position = len(task.subtasks)
    for step in steps[:8]:
        title = str(step).strip()[:300]
        if title and title.lower() not in existing:
            task.subtasks.append(Subtask(title=title, done=False, position=position))
            position += 1
    db.commit()
    db.refresh(task)
    return task


# ---------- подзадачи (чек-лист) ----------

@router.put("/{task_id}/subtasks", response_model=TaskOut)
def replace_subtasks(
    task_id: int,
    data: list[SubtaskIn],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Полная замена чек-листа (редактор задачи сохраняет список целиком)."""
    task = _get_owned(task_id, user, db)
    task.subtasks.clear()
    for i, item in enumerate(data[:50]):
        task.subtasks.append(Subtask(title=item.title, done=item.done, position=i))
    db.commit()
    db.refresh(task)
    return task


@router.patch("/{task_id}/subtasks/{subtask_id}", response_model=TaskOut)
def toggle_subtask(
    task_id: int,
    subtask_id: int,
    data: SubtaskToggle,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Отметка одного пункта чек-листа (галочки на карточках доски/списка)."""
    task = _get_owned(task_id, user, db)
    subtask = next((s for s in task.subtasks if s.id == subtask_id), None)
    if subtask is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Подзадача не найдена")
    subtask.done = data.done
    db.commit()
    db.refresh(task)
    return task
