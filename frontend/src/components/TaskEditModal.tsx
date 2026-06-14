// Модальное окно редактирования задачи: все поля + удаление.
import { FormEvent, useEffect, useState } from "react";

import { useStore } from "../store";
import { Priority, Recurrence, Task } from "../types";

// бэкенд отдаёт наивный ISO «2026-06-10T15:00:00», datetime-local хочет «2026-06-10T15:00»
const toInput = (iso: string | null) => (iso ? iso.slice(0, 16) : "");
const fromInput = (value: string) => (value ? `${value}:00` : null);

interface ChecklistItem {
  title: string;
  done: boolean;
}

export function TaskEditModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const { projects, updateTask, archiveTask, saveSubtasks, decomposeTask } = useStore();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [recurrence, setRecurrence] = useState<Recurrence | "">(task.recurrence ?? "");
  const [projectId, setProjectId] = useState(task.project_id ? String(task.project_id) : "");
  const [due, setDue] = useState(toInput(task.due_at));
  const [remind, setRemind] = useState(toInput(task.remind_at));
  const [completed, setCompleted] = useState(task.completed);
  const [items, setItems] = useState<ChecklistItem[]>(task.subtasks.map((s) => ({ title: s.title, done: s.done })));
  const [newItem, setNewItem] = useState("");
  const [saving, setSaving] = useState(false);
  const [decomposing, setDecomposing] = useState(false);
  const [aiError, setAiError] = useState("");

  // нейросеть предлагает шаги; сначала сохраняем текущий чек-лист, чтобы ничего не потерять
  const decompose = async () => {
    if (decomposing) return;
    setDecomposing(true);
    setAiError("");
    try {
      const current = [
        ...items.filter((i) => i.title.trim()),
        ...(newItem.trim() ? [{ title: newItem.trim(), done: false }] : []),
      ];
      await saveSubtasks(task.id, current);
      setNewItem("");
      const updated = await decomposeTask(task.id);
      setItems(updated.subtasks.map((s) => ({ title: s.title, done: s.done })));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Не удалось разбить задачу");
    } finally {
      setDecomposing(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const checklist = [
        ...items.filter((i) => i.title.trim()),
        ...(newItem.trim() ? [{ title: newItem.trim(), done: false }] : []),
      ];
      await saveSubtasks(task.id, checklist);
      await updateTask(task.id, {
        title: title.trim(),
        description,
        priority,
        recurrence: recurrence || null,
        project_id: projectId ? Number(projectId) : null,
        due_at: fromInput(due),
        remind_at: fromInput(remind),
        completed,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const archive = async () => {
    await archiveTask(task);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Редактирование задачи"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h3 className="modal-title">[ задача ]</h3>

        <div className="field">
          <label className="field-label" htmlFor="edit-title">название</label>
          <input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="edit-desc">описание</label>
          <textarea
            id="edit-desc"
            className="modal-textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Заметки к задаче…"
          />
        </div>

        <div className="modal-grid">
          <div className="field">
            <label className="field-label" htmlFor="edit-due">срок</label>
            <input id="edit-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="edit-remind">напоминание</label>
            <input id="edit-remind" type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="edit-priority">приоритет</label>
            <select id="edit-priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              <option value="low">низкий</option>
              <option value="normal">обычный</option>
              <option value="high">высокий</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="edit-project">проект</label>
            <select id="edit-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">без проекта</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="edit-recurrence">повтор</label>
            <select id="edit-recurrence" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence | "")}>
              <option value="">не повторяется</option>
              <option value="daily">каждый день</option>
              <option value="weekly">каждую неделю</option>
              <option value="monthly">каждый месяц</option>
            </select>
          </div>
        </div>

        <div className="field">
          <div className="checklist-head">
            <span className="field-label">чек-лист</span>
            <button type="button" className="ai-btn" onClick={decompose} disabled={decomposing}>
              {decomposing ? "нейросеть думает…" : "⚡ разбить на шаги"}
            </button>
          </div>
          {aiError && <p className="auth-error">{aiError}</p>}
          <ul className="checklist">
            {items.map((item, i) => (
              <li key={i} className="checklist-row">
                <input
                  type="checkbox"
                  className="taskrow-check"
                  checked={item.done}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))}
                  aria-label={`Выполнено: ${item.title}`}
                />
                <input
                  className="checklist-input"
                  value={item.title}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                  aria-label="Название пункта"
                />
                <button
                  type="button"
                  className="taskrow-delete taskrow-delete--always"
                  onClick={() => setItems(items.filter((_, j) => j !== i))}
                  aria-label={`Удалить пункт: ${item.title}`}
                >
                  ✕
                </button>
              </li>
            ))}
            <li className="checklist-row">
              <span className="checklist-plus" aria-hidden>+</span>
              <input
                className="checklist-input"
                value={newItem}
                placeholder="Добавить пункт…"
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newItem.trim()) {
                    e.preventDefault();
                    setItems([...items, { title: newItem.trim(), done: false }]);
                    setNewItem("");
                  }
                }}
                aria-label="Новый пункт чек-листа"
              />
            </li>
          </ul>
        </div>

        <label className="modal-completed">
          <input type="checkbox" checked={completed} onChange={(e) => setCompleted(e.target.checked)} />
          выполнено
        </label>

        <footer className="modal-footer">
          <button type="button" className="modal-delete" onClick={archive} title="Задачу можно вернуть на странице «Архив»">
            В архив
          </button>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Отмена
            </button>
            <button type="submit" className="btn btn-accent" disabled={saving || !title.trim()}>
              Сохранить
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
