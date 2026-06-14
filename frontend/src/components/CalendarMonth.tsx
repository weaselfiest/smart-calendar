// Календарь месяца: CSS grid 7×6, задачи-чипы по дням,
// перетаскивание чипа на другой день меняет срок (native HTML5 DnD),
// клик по чипу открывает редактор задачи.
import { useMemo, useState } from "react";

import { dayKey, MONTHS, monthGrid, sameDay, toNaiveISO, WEEKDAYS } from "../dates";
import { useStore } from "../store";
import { BUSY_DAY_THRESHOLD, Project, Task } from "../types";

export function CalendarMonth({
  tasks,
  projects,
  onEdit,
}: {
  tasks: Task[];
  projects: Project[];
  onEdit: (task: Task) => void;
}) {
  const { moveTask } = useStore();
  const today = new Date();
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [dragOver, setDragOver] = useState<string | null>(null);

  const projectColor = useMemo(() => {
    const map = new Map<number, string>();
    projects.forEach((p) => map.set(p.id, p.color));
    return map;
  }, [projects]);

  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.due_at) continue;
      const key = dayKey(new Date(t.due_at));
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return map;
  }, [tasks]);

  const days = monthGrid(cursor.getFullYear(), cursor.getMonth());

  const onDrop = (day: Date, e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const id = Number(e.dataTransfer.getData("text/task-id"));
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    // сохраняем время, меняем дату
    const old = task.due_at ? new Date(task.due_at) : new Date();
    const next = new Date(day);
    next.setHours(old.getHours(), old.getMinutes(), 0, 0);
    moveTask(task, toNaiveISO(next));
  };

  return (
    <section className="calendar" aria-label="Календарь месяца">
      <header className="calendar-head">
        <h2 className="calendar-title">
          {MONTHS[cursor.getMonth()]} <span className="calendar-year">{cursor.getFullYear()}</span>
        </h2>
        <div className="calendar-nav">
          <button className="btn" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} aria-label="Предыдущий месяц">←</button>
          <button className="btn" onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}>Сегодня</button>
          <button className="btn" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} aria-label="Следующий месяц">→</button>
        </div>
      </header>

      <div className="calendar-grid" role="grid">
        {WEEKDAYS.map((d) => (
          <div key={d} className="calendar-weekday">{d}</div>
        ))}
        {days.map((day) => {
          const key = dayKey(day);
          const inMonth = day.getMonth() === cursor.getMonth();
          const isToday = sameDay(day, today);
          const dayTasks = byDay.get(key) ?? [];
          const activeCount = dayTasks.filter((t) => !t.completed).length;
          const busy = activeCount >= BUSY_DAY_THRESHOLD;
          return (
            <div
              key={key}
              role="gridcell"
              className={[
                "calendar-cell",
                inMonth ? "" : "calendar-cell--out",
                isToday ? "calendar-cell--today" : "",
                busy ? "calendar-cell--busy" : "",
                dragOver === key ? "calendar-cell--over" : "",
              ].join(" ")}
              onDragOver={(e) => { e.preventDefault(); setDragOver(key); }}
              onDragLeave={() => setDragOver((cur) => (cur === key ? null : cur))}
              onDrop={(e) => onDrop(day, e)}
              title={busy ? `${activeCount} активных задач — день перегружен` : undefined}
            >
              <span className="calendar-daynum">
                {day.getDate()}
                {busy && <span className="busy-mark" aria-label="день перегружен"> ⚠</span>}
              </span>
              <div className="calendar-chips">
                {dayTasks.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/task-id", String(t.id))}
                    onClick={() => onEdit(t)}
                    title={`${t.title} — нажмите, чтобы редактировать; перетащите на другой день, чтобы перенести`}
                    className={[
                      "task-chip",
                      t.completed ? "task-chip--done" : "",
                      t.priority === "high" ? "task-chip--high" : "",
                    ].join(" ")}
                    style={t.project_id ? { borderLeftColor: projectColor.get(t.project_id) } : undefined}
                  >
                    {t.recurrence ? "⟳ " : ""}{t.title}
                  </button>
                ))}
                {dayTasks.length > 4 && <span className="calendar-more">ещё {dayTasks.length - 4}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
