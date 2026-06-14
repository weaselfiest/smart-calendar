// Доска: колонки по срокам + пользовательские колонки («В работе», «Ждёт ответа»),
// перетаскивание карточки меняет срок или колонку, «Готово» закрывает задачу.
import { FormEvent, useMemo, useState } from "react";

import { formatHuman, sameDay, startOfDay, toNaiveISO } from "../dates";
import { useStore } from "../store";
import { Project, Task, TaskChanges } from "../types";

type TimeColId = "today" | "tomorrow" | "week" | "later" | "nodate" | "done";
/** Ключ колонки: фиксированная по срокам или id пользовательской */
type ColKey = TimeColId | number;

const TIME_COLUMNS: { id: TimeColId; label: string }[] = [
  { id: "today", label: "Сегодня" },
  { id: "tomorrow", label: "Завтра" },
  { id: "week", label: "Неделя" },
  { id: "later", label: "Позже" },
  { id: "nodate", label: "Без срока" },
];

function columnOf(t: Task, now: Date, customIds: Set<number>): ColKey {
  if (t.completed) return "done";
  // задача, положенная в пользовательскую колонку, остаётся в ней независимо от срока
  if (t.board_column_id != null && customIds.has(t.board_column_id)) return t.board_column_id;
  if (!t.due_at) return "nodate";
  const due = new Date(t.due_at);
  // просроченные живут в «Сегодня» — их надо разгребать в первую очередь
  if (due < now || sameDay(due, now)) return "today";
  const day = startOfDay(now);
  const tomorrow = new Date(day);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(due, tomorrow)) return "tomorrow";
  const weekEnd = new Date(day);
  weekEnd.setDate(weekEnd.getDate() + 7);
  return due < weekEnd ? "week" : "later";
}

/** Что меняем у задачи при сбросе в колонку. Время суток сохраняем, по умолчанию 18:00. */
function dropChanges(col: ColKey, task: Task): TaskChanges {
  if (typeof col === "number") {
    return { completed: false, board_column_id: col };
  }
  const old = task.due_at ? new Date(task.due_at) : null;
  const at = (daysFromToday: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    d.setHours(old ? old.getHours() : 18, old ? old.getMinutes() : 0, 0, 0);
    return toNaiveISO(d);
  };
  switch (col) {
    case "today": return { completed: false, board_column_id: null, due_at: at(0) };
    case "tomorrow": return { completed: false, board_column_id: null, due_at: at(1) };
    case "week": return { completed: false, board_column_id: null, due_at: at(3) };
    case "later": return { completed: false, board_column_id: null, due_at: at(14) };
    case "nodate": return { completed: false, board_column_id: null, due_at: null };
    case "done": return { completed: true };
  }
}

function KanbanCard({
  task: t,
  project,
  now,
  onEdit,
}: {
  task: Task;
  project: Project | null;
  now: Date;
  onEdit: (task: Task) => void;
}) {
  const { toggleComplete, toggleSubtask } = useStore();
  const isOverdue = !t.completed && t.due_at != null && new Date(t.due_at) < now && !sameDay(new Date(t.due_at), now);
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/task-id", String(t.id))}
      onClick={() => onEdit(t)}
      onKeyDown={(e) => { if (e.key === "Enter") onEdit(t); }}
      className={`kanban-card ${t.completed ? "kanban-card--done" : ""}`}
      style={project ? { borderLeftColor: project.color } : undefined}
      title="Нажмите, чтобы редактировать; перетащите в другую колонку, чтобы перенести"
    >
      <div className="kanban-card-top">
        <input
          type="checkbox"
          className="taskrow-check"
          checked={t.completed}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleComplete(t)}
          aria-label={`Выполнено: ${t.title}`}
        />
        <span className="kanban-card-title">{t.title}</span>
      </div>
      {t.subtasks.length > 0 && (
        <ul className="kanban-subtasks" onClick={(e) => e.stopPropagation()}>
          {t.subtasks.slice(0, 3).map((s) => (
            <li key={s.id} className={`kanban-subtask ${s.done ? "kanban-subtask--done" : ""}`}>
              <input
                type="checkbox"
                className="kanban-subtask-check"
                checked={s.done}
                onChange={() => toggleSubtask(t.id, s.id, !s.done)}
                aria-label={`Подзадача: ${s.title}`}
              />
              <span className="kanban-subtask-title">{s.title}</span>
            </li>
          ))}
          {t.subtasks.length > 3 && (
            <li className="kanban-subtask kanban-subtask--more">
              ещё {t.subtasks.length - 3} · {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length}
            </li>
          )}
        </ul>
      )}
      {(t.due_at || t.priority !== "normal" || project) && (
        <div className="kanban-card-meta">
          {t.due_at && (
            <span className={`kanban-card-due ${isOverdue ? "kanban-card-due--overdue" : ""}`}>
              {formatHuman(t.due_at)}
            </span>
          )}
          {t.recurrence && <span className="badge badge-repeat" title="повторяющаяся задача">⟳</span>}
          {t.priority === "high" && <span className="badge badge-high">важно</span>}
          {t.priority === "low" && <span className="badge badge-low">неважно</span>}
          {project && (
            <span className="badge badge-project" style={{ color: project.color, borderColor: project.color }}>
              #{project.name}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function KanbanBoard({
  tasks,
  projects,
  onEdit,
}: {
  tasks: Task[];
  projects: Project[];
  onEdit: (task: Task) => void;
}) {
  const { updateTask, boardColumns, addBoardColumn, removeBoardColumn } = useStore();
  const [dragOver, setDragOver] = useState<ColKey | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const customIds = useMemo(() => new Set(boardColumns.map((c) => c.id)), [boardColumns]);

  const byColumn = useMemo(() => {
    const now = new Date();
    const map = new Map<ColKey, Task[]>();
    for (const t of tasks) {
      const col = columnOf(t, now, customIds);
      map.set(col, [...(map.get(col) ?? []), t]);
    }
    return map;
  }, [tasks, customIds]);

  const onDrop = (col: ColKey, e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const id = Number(e.dataTransfer.getData("text/task-id"));
    const task = tasks.find((t) => t.id === id);
    if (!task || columnOf(task, new Date(), customIds) === col) return;
    updateTask(task.id, dropChanges(col, task));
  };

  const submitColumn = async (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    await addBoardColumn(name);
    setNewName("");
    setAdding(false);
  };

  const now = new Date();

  // порядок: колонки по срокам, пользовательские, «Готово»
  const allColumns: { key: ColKey; label: string; custom: boolean }[] = [
    ...TIME_COLUMNS.map((c) => ({ key: c.id as ColKey, label: c.label, custom: false })),
    ...boardColumns.map((c) => ({ key: c.id as ColKey, label: c.name, custom: true })),
    { key: "done" as ColKey, label: "Готово", custom: false },
  ];

  return (
    <section className="kanban" aria-label="Доска задач">
      {allColumns.map(({ key, label, custom }) => {
        const items = byColumn.get(key) ?? [];
        const overdue = key === "today" ? items.filter((t) => t.due_at && new Date(t.due_at) < now && !sameDay(new Date(t.due_at), now)).length : 0;
        return (
          <div
            key={key}
            className={`kanban-col ${dragOver === key ? "kanban-col--over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(key); }}
            onDragLeave={() => setDragOver((cur) => (cur === key ? null : cur))}
            onDrop={(e) => onDrop(key, e)}
          >
            <h3 className="kanban-col-title">
              {label} <span className="kanban-col-count">{items.length}</span>
              {overdue > 0 && <span className="kanban-col-overdue">· {overdue} просрочено</span>}
              {custom && (
                <button
                  className="kanban-col-delete"
                  onClick={() => removeBoardColumn(key as number)}
                  title="Удалить колонку (задачи вернутся в колонки по срокам)"
                  aria-label={`Удалить колонку ${label}`}
                >
                  ✕
                </button>
              )}
            </h3>

            {items.map((t) => (
              <KanbanCard
                key={t.id}
                task={t}
                project={t.project_id ? projectById.get(t.project_id) ?? null : null}
                now={now}
                onEdit={onEdit}
              />
            ))}

            {items.length === 0 && <p className="kanban-empty">перетащите сюда</p>}
          </div>
        );
      })}

      <div className="kanban-add">
        {adding ? (
          <form onSubmit={submitColumn}>
            <input
              className="kanban-add-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onBlur={() => { if (!newName.trim()) setAdding(false); }}
              onKeyDown={(e) => { if (e.key === "Escape") { setAdding(false); setNewName(""); } }}
              placeholder="Название колонки"
              aria-label="Название новой колонки"
              autoFocus
            />
          </form>
        ) : (
          <button className="kanban-add-btn" onClick={() => setAdding(true)}>
            + колонка
          </button>
        )}
      </div>
    </section>
  );
}
