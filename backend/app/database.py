"""Подключение к базе данных (SQLAlchemy). По умолчанию — SQLite-файл."""
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

# check_same_thread=False нужен только для SQLite (FastAPI работает в нескольких потоках)
connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def run_simple_migrations() -> None:
    """Дозаливка колонок в существующую SQLite-базу (create_all не меняет таблицы).

    Для MVP достаточно; при росте — Alembic.
    """
    if engine.dialect.name != "sqlite":
        return
    with engine.begin() as conn:
        cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(tasks)")}
        if cols and "archived" not in cols:
            conn.exec_driver_sql("ALTER TABLE tasks ADD COLUMN archived BOOLEAN NOT NULL DEFAULT 0")
        if cols and "ics_uid" not in cols:
            conn.exec_driver_sql("ALTER TABLE tasks ADD COLUMN ics_uid VARCHAR(255)")
        if cols and "recurrence" not in cols:
            conn.exec_driver_sql("ALTER TABLE tasks ADD COLUMN recurrence VARCHAR(10)")
        if cols and "board_column_id" not in cols:
            conn.exec_driver_sql("ALTER TABLE tasks ADD COLUMN board_column_id INTEGER REFERENCES board_columns(id)")


def get_db():
    """FastAPI-зависимость: выдаёт сессию БД и закрывает её после запроса."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
