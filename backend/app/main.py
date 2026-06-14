"""Точка входа Deadliner API.

Запуск:  uvicorn app.main:app --reload
Swagger: http://localhost:8000/docs
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .auth import decode_token
from .config import settings
from .database import Base, engine, run_simple_migrations
from .routers import analytics, auth, board, calendar, import_ics, parse, projects, tasks
from .services.reminders import manager, start_scheduler, stop_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)  # для MVP достаточно; при росте — Alembic
    run_simple_migrations()
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(title=settings.app_name, lifespan=lifespan)

# CORS: фронтенд на Vite крутится на другом порту
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in (auth.router, projects.router, tasks.router, parse.router, analytics.router, calendar.router, import_ics.router, board.router):
    app.include_router(router)


@app.get("/api/health", tags=["service"])
def health():
    return {"status": "ok"}


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str = Query(...)):
    """Канал напоминаний. Подключение: ws://host/ws?token=<JWT>."""
    try:
        user_id = decode_token(token)
    except Exception:
        await ws.close(code=4401)
        return
    await manager.connect(user_id, ws)
    try:
        while True:
            await ws.receive_text()  # держим соединение; входящие сообщения игнорируем
    except WebSocketDisconnect:
        await manager.disconnect(user_id, ws)
