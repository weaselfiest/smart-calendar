"""Наполнение базы демо-данными для показа.

Запуск:  python seed_demo.py   (из каталога backend, с активным .venv)

Создаёт (или пересоздаёт содержимое) пользователя demo@test.ru / demo123456:
проекты, задачи на прошлую и ближайшие недели, повторы, чек-листы,
выполненные задачи для аналитики.
"""
from datetime import datetime, timedelta

from app.auth import hash_password
from app.database import Base, SessionLocal, engine, run_simple_migrations
from app.models import Project, Subtask, Task, User

EMAIL = "demo@test.ru"
PASSWORD = "demo123456"


def at(days: int, hour: int, minute: int = 0) -> datetime:
    d = datetime.now() + timedelta(days=days)
    return d.replace(hour=hour, minute=minute, second=0, microsecond=0)


def main() -> None:
    Base.metadata.create_all(bind=engine)
    run_simple_migrations()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == EMAIL).first()
        if user is None:
            user = User(email=EMAIL, password_hash=hash_password(PASSWORD))
            db.add(user)
            db.flush()
        # чистим старые данные пользователя
        db.query(Task).filter(Task.owner_id == user.id).delete()
        db.query(Project).filter(Project.owner_id == user.id).delete()
        db.flush()

        uni = Project(owner_id=user.id, name="универ", color="#8E9DFF")
        work = Project(owner_id=user.id, name="работа", color="#FF8A66")
        life = Project(owner_id=user.id, name="быт", color="#6FD3C7")
        db.add_all([uni, work, life])
        db.flush()

        tasks = [
            # просроченное — есть что разгребать
            Task(owner_id=user.id, project_id=uni.id, title="Сдать лабораторную по физике",
                 priority="high", due_at=at(-2, 23, 59)),
            # сегодня
            Task(owner_id=user.id, project_id=uni.id, title="Подготовиться к семинару по матану",
                 due_at=at(0, 16, 0)),
            Task(owner_id=user.id, project_id=work.id, title="Созвон с командой проекта",
                 due_at=at(0, 19, 0)),
            # завтра и ближайшая неделя
            Task(owner_id=user.id, project_id=uni.id, title="Сдать отчёт по ОПД",
                 priority="high", due_at=at(1, 15, 0),
                 description="Презентация + пояснительная записка"),
            Task(owner_id=user.id, project_id=life.id, title="Записаться к стоматологу",
                 priority="low", due_at=at(2, 12, 0)),
            Task(owner_id=user.id, project_id=work.id, title="Ревью кода стажёра",
                 due_at=at(3, 14, 0)),
            Task(owner_id=user.id, project_id=uni.id, title="Начать готовиться к зачёту по истории",
                 due_at=at(5, 18, 0)),
            # позже
            Task(owner_id=user.id, project_id=uni.id, title="Курсовая: финальная вычитка",
                 priority="high", due_at=at(12, 18, 0)),
            # без срока
            Task(owner_id=user.id, project_id=life.id, title="Разобрать фотографии с поездки"),
            # повторяющиеся
            Task(owner_id=user.id, project_id=life.id, title="Тренажёрный зал",
                 recurrence="weekly", due_at=at((0 - datetime.now().weekday()) % 7 or 7, 8, 0)),
            Task(owner_id=user.id, project_id=life.id, title="Оплатить квартиру и интернет",
                 recurrence="monthly", priority="high",
                 due_at=datetime.now().replace(day=25, hour=18, minute=0, second=0, microsecond=0)
                 + (timedelta(days=31) if datetime.now().day >= 25 else timedelta(0))),
            # выполненное за последнюю неделю — для аналитики
            Task(owner_id=user.id, project_id=uni.id, title="Эссе по философии",
                 due_at=at(-1, 18, 0), completed=True, completed_at=at(-1, 17, 30)),
            Task(owner_id=user.id, project_id=work.id, title="Обновить документацию API",
                 due_at=at(-3, 18, 0), completed=True, completed_at=at(-3, 16, 0)),
            Task(owner_id=user.id, project_id=life.id, title="Купить продукты на неделю",
                 due_at=at(-2, 20, 0), completed=True, completed_at=at(-2, 19, 40)),
        ]
        db.add_all(tasks)
        db.flush()

        # чек-листы
        report = next(t for t in tasks if t.title == "Сдать отчёт по ОПД")
        report.subtasks = [
            Subtask(title="Дописать раздел «Анализ рынка»", done=True, position=0),
            Subtask(title="Собрать презентацию", done=True, position=1),
            Subtask(title="Прогнать демо приложения", done=False, position=2),
            Subtask(title="Отправить на проверку руководителю", done=False, position=3),
        ]
        course = next(t for t in tasks if t.title.startswith("Курсовая"))
        course.subtasks = [
            Subtask(title="Перечитать главы 1–2", done=False, position=0),
            Subtask(title="Проверить список литературы", done=False, position=1),
            Subtask(title="Оформить титульник по ГОСТ", done=False, position=2),
        ]

        db.commit()
        print(f"Готово: {len(tasks)} задач, 3 проекта — {EMAIL} / {PASSWORD}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
