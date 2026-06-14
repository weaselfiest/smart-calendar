"""Эндпоинт NLP-разбора: фронт показывает предпросмотр перед созданием задачи."""
from fastapi import APIRouter, Depends

from ..auth import get_current_user
from ..models import User
from ..schemas import ParseIn, ParseOut
from ..services.nlp import parse_task_text
from ..services.nlp.rules import parse_with_rules

router = APIRouter(prefix="/api/parse", tags=["nlp"])


@router.post("", response_model=ParseOut)
async def parse(data: ParseIn, _: User = Depends(get_current_user)):
    if data.fast:
        # предпросмотр при наборе: мгновенные правила, LLM не дёргаем
        return ParseOut(**parse_with_rules(data.text), source="rules")
    return ParseOut(**await parse_task_text(data.text))
