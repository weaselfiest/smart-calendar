"""Pydantic-схемы (валидация входных данных и форма ответов API)."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

Priority = Literal["low", "normal", "high"]
Recurrence = Literal["daily", "weekly", "monthly"]


# ---------- auth ----------
class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: EmailStr
    calendar_token: str


# ---------- projects ----------
class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    color: str = "#6C7CFF"


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    color: str


# ---------- tasks ----------
class SubtaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    done: bool = False


class SubtaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    done: bool


class SubtaskToggle(BaseModel):
    done: bool



class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    description: str = ""
    priority: Priority = "normal"
    recurrence: Recurrence | None = None
    project_id: int | None = None
    due_at: datetime | None = None
    remind_at: datetime | None = None


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    priority: Priority | None = None
    recurrence: Recurrence | None = None
    project_id: int | None = None
    board_column_id: int | None = None
    due_at: datetime | None = None
    remind_at: datetime | None = None
    completed: bool | None = None
    archived: bool | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: str
    priority: Priority
    recurrence: Recurrence | None
    project_id: int | None
    board_column_id: int | None
    due_at: datetime | None
    remind_at: datetime | None
    completed: bool
    completed_at: datetime | None
    archived: bool
    created_at: datetime
    subtasks: list[SubtaskOut] = []


# ---------- NLP ----------
class ParseIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    # fast=true — только парсер правил, без LLM (живой предпросмотр при наборе)
    fast: bool = False


class ParseOut(BaseModel):
    """Результат разбора фразы. source показывает, кто распарсил: rules или llm."""
    title: str
    due_at: datetime | None = None
    priority: Priority = "normal"
    project_name: str | None = None
    recurrence: Recurrence | None = None
    source: Literal["rules", "llm"] = "rules"


# ---------- колонки доски ----------
class BoardColumnCreate(BaseModel):
    name: str = Field(min_length=1, max_length=50)


class BoardColumnOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str


# ---------- пакетное создание из текста ----------
class SmartBatchOut(BaseModel):
    tasks: list["TaskOut"]
    source: Literal["rules", "llm"]


# ---------- ИИ-сводка ----------
class AiSummaryOut(BaseModel):
    text: str


# ---------- импорт ICS ----------
class ImportResult(BaseModel):
    created: int
    skipped_duplicates: int
    project_id: int | None
    project_name: str | None


# ---------- analytics ----------
class AnalyticsOut(BaseModel):
    total_active: int
    overdue: int
    completed_last_7_days: int
    created_last_7_days: int
    by_weekday: dict[str, int]  # распределение активных задач по дням недели (нагрузка)
    by_project: dict[str, int]  # активные задачи по проектам
