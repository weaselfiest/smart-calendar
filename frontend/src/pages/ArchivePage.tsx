// Архив: отправленные в архив задачи — можно вернуть или удалить навсегда.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api";
import { formatHuman } from "../dates";
import { Task } from "../types";

export function ArchivePage() {
  const [items, setItems] = useState<Task[] | null>(null);

  const load = () => api<Task[]>("/api/tasks?archived=true").then(setItems);

  useEffect(() => {
    load().catch(() => setItems([]));
  }, []);

  const restore = async (id: number) => {
    await api(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ archived: false }) });
    await load();
  };

  const removeForever = async (id: number) => {
    await api(`/api/tasks/${id}`, { method: "DELETE" });
    await load();
  };

  if (!items) return <p className="loading">Загрузка…</p>;

  return (
    <div className="analytics">
      <header className="analytics-head">
        <h1 className="analytics-title">Архив</h1>
        <Link to="/" className="btn">← к задачам</Link>
      </header>

      {items.length === 0 ? (
        <div className="empty">
          <p className="empty-title">Архив пуст</p>
          <p className="empty-hint">Задачи попадают сюда по кнопке «В архив» — вместо безвозвратного удаления</p>
        </div>
      ) : (
        <ul className="taskgroup-items">
          {items.map((t) => (
            <li key={t.id} className={`taskrow ${t.completed ? "taskrow--done" : ""}`}>
              <span className="taskrow-title">{t.title}</span>
              {t.due_at && <span className="taskrow-due">{formatHuman(t.due_at)}</span>}
              <button className="btn" onClick={() => restore(t.id)}>
                Вернуть
              </button>
              <button className="taskrow-delete taskrow-delete--always" onClick={() => removeForever(t.id)} title="Удалить навсегда">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
