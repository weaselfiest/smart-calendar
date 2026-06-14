"""Пользовательские колонки канбан-доски.

Стандартные колонки (сегодня/завтра/…/готово) считаются на фронтенде по срокам;
здесь — только дополнительные, созданные пользователем («В работе», «Ждёт ответа»).
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import BoardColumn, Task, User
from ..schemas import BoardColumnCreate, BoardColumnOut

router = APIRouter(prefix="/api/board-columns", tags=["board"])


@router.get("", response_model=list[BoardColumnOut])
def list_columns(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(BoardColumn).where(BoardColumn.owner_id == user.id).order_by(BoardColumn.position, BoardColumn.id)
    ).all()


@router.post("", response_model=BoardColumnOut, status_code=201)
def create_column(data: BoardColumnCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    position = db.scalar(select(func.count()).where(BoardColumn.owner_id == user.id)) or 0
    column = BoardColumn(owner_id=user.id, name=data.name, position=position)
    db.add(column)
    db.commit()
    db.refresh(column)
    return column


@router.delete("/{column_id}", status_code=204)
def delete_column(column_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    column = db.get(BoardColumn, column_id)
    if column is None or column.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Колонка не найдена")
    # задачи не пропадают — возвращаются в колонки по срокам
    for task in db.scalars(select(Task).where(Task.board_column_id == column.id)):
        task.board_column_id = None
    db.delete(column)
    db.commit()
