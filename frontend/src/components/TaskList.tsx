// Список задач, сгруппированный по срокам: просрочено / сегодня / неделя / позже / без срока.
import { useMemo } from "react";

import { formatHuman, startOfDay } from "../dates";
import { useStore } from "../store";
import { Project, Task } from "../types";

type GroupId = "overdue" | "today" | "week" | "later" | "nodate" | "done";

const GROUPS: { id: GroupId; label: string }[] = [
  { id: "overdue", label: "Просрочено" },
  { id: "today", label: "Сегодня" },
  { id: "week", label: "Ближайшие 7 дней" },
  { id: "later", label: "Позже" },
  { id: "nodate", label: "Без срока" },
  { id: "done", label: "Выполнено" },
];

function groupOf(t: Task, now: Date): GroupId {
  if (t.completed) return "done";
  if (!t.due_at) return "nodate";
  const due = new Date(t.due_at);
  const day = startOfDay(now);
  if (due < now && !t.completed) return "overdue";
  if (startOfDay(due).getTime() === day.getTime()) return "today";
  const weekEnd = new Date(day);
  weekEnd.setDate(weekEnd.getDate() + 7);
  return due < weekEnd ? "week" : "later";
}

export function TaskList({
  tasks,
  projects,
  onEdit,
}: {
  tasks: Task[];
  projects: Project[];
  onEdit: (task: Task) => void;
}) {
  const { toggleComplete, archiveTask } = useStore();
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const grouped = useMemo(() => {
    const now = new Date();
    const map = new Map<GroupId, Task[]>();
    for (const t of tasks) {
      const g = groupOf(t, now);
      map.set(g, [...(map.get(g) ?? []), t]);
    }
    return map;
  }, [tasks]);

  if (tasks.length === 0) {
    return (
      <div className="empty">
        <p className="empty-title">Пока пусто</p>
        <p className="empty-hint">Напишите задачу в строке сверху — например, «созвон завтра в 10:30 #работа»</p>
      </div>
    );
  }

  return (
    <div className="tasklist">
      {GROUPS.map(({ id, label }) => {
        const items = grouped.get(id);
        if (!items?.length) return null;
        return (
          <section key={id} className="taskgroup">
            <h3 className={`taskgroup-title taskgroup-title--${id}`}>
              {label} <span className="taskgroup-count">{items.length}</span>
            </h3>
            <ul className="taskgroup-items">
              {items.map((t) => {
                const project = t.project_id ? projectById.get(t.project_id) : null;
                return (
                  <li key={t.id} className={`taskrow ${t.completed ? "taskrow--done" : ""}`}>
                    <input
                      type="checkbox"
                      className="taskrow-check"
                      checked={t.completed}
                      onChange={() => toggleComplete(t)}
                      aria-label={`Выполнено: ${t.title}`}
                    />
                    <button type="button" className="taskrow-title" onClick={() => onEdit(t)} title="Редактировать">
                      {t.title}
                    </button>
                    {t.subtasks.length > 0 && (
                      <span className="badge badge-subtasks" title="чек-лист">
                        ☑ {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length}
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
                    {t.due_at && <span className={`taskrow-due ${id === "overdue" ? "taskrow-due--overdue" : ""}`}>{formatHuman(t.due_at)}</span>}
                    <button className="taskrow-delete" onClick={() => archiveTask(t)} aria-label={`В архив: ${t.title}`} title="В архив">
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
