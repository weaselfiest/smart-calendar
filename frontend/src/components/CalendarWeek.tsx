// Неделя: 7 колонок-дней, задачи отсортированы по времени,
// перетаскивание на другой день меняет срок, клик — редактор.
import { useMemo, useState } from "react";

import { dayKey, formatTime, MONTHS_GEN, sameDay, toNaiveISO, WEEKDAYS, weekDays } from "../dates";
import { useStore } from "../store";
import { BUSY_DAY_THRESHOLD, Project, Task } from "../types";

export function CalendarWeek({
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
  const [anchor, setAnchor] = useState(() => new Date());
  const [dragOver, setDragOver] = useState<string | null>(null);

  const projectColor = useMemo(() => {
    const map = new Map<number, string>();
    projects.forEach((p) => map.set(p.id, p.color));
    return map;
  }, [projects]);

  const days = weekDays(anchor);

  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.due_at) continue;
      const key = dayKey(new Date(t.due_at));
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.due_at! < b.due_at! ? -1 : 1));
    }
    return map;
  }, [tasks]);

  const shift = (weeks: number) => {
    const next = new Date(anchor);
    next.setDate(next.getDate() + weeks * 7);
    setAnchor(next);
  };

  const onDrop = (day: Date, e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const id = Number(e.dataTransfer.getData("text/task-id"));
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    const old = task.due_at ? new Date(task.due_at) : new Date();
    const next = new Date(day);
    next.setHours(old.getHours(), old.getMinutes(), 0, 0);
    moveTask(task, toNaiveISO(next));
  };

  // заголовок: «9 – 15 июня 2026» или «29 июня – 5 июля 2026»
  const first = days[0];
  const last = days[6];
  const title =
    first.getMonth() === last.getMonth()
      ? `${first.getDate()} – ${last.getDate()} ${MONTHS_GEN[first.getMonth()]}`
      : `${first.getDate()} ${MONTHS_GEN[first.getMonth()]} – ${last.getDate()} ${MONTHS_GEN[last.getMonth()]}`;

  return (
    <section className="calendar" aria-label="Календарь недели">
      <header className="calendar-head">
        <h2 className="calendar-title">
          {title} <span className="calendar-year">{last.getFullYear()}</span>
        </h2>
        <div className="calendar-nav">
          <button className="btn" onClick={() => shift(-1)} aria-label="Предыдущая неделя">←</button>
          <button className="btn" onClick={() => setAnchor(new Date())}>Сегодня</button>
          <button className="btn" onClick={() => shift(1)} aria-label="Следующая неделя">→</button>
        </div>
      </header>

      <div className="week-grid" role="grid">
        {days.map((day, i) => {
          const key = dayKey(day);
          const isToday = sameDay(day, today);
          const dayTasks = byDay.get(key) ?? [];
          const activeCount = dayTasks.filter((t) => !t.completed).length;
          const busy = activeCount >= BUSY_DAY_THRESHOLD;
          return (
            <div
              key={key}
              role="gridcell"
              className={[
                "week-col",
                isToday ? "week-col--today" : "",
                dragOver === key ? "calendar-cell--over" : "",
              ].join(" ")}
              onDragOver={(e) => { e.preventDefault(); setDragOver(key); }}
              onDragLeave={() => setDragOver((cur) => (cur === key ? null : cur))}
              onDrop={(e) => onDrop(day, e)}
            >
              <div className="week-col-head" title={busy ? `${activeCount} активных задач — день перегружен` : undefined}>
                <span className="calendar-weekday">{WEEKDAYS[i].toLowerCase()}</span>
                <span className={`week-daynum ${isToday ? "week-daynum--today" : ""}`}>{day.getDate()}</span>
                {busy && <span className="busy-mark">⚠ {activeCount}</span>}
              </div>
              <div className="calendar-chips">
                {dayTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/task-id", String(t.id))}
                    onClick={() => onEdit(t)}
                    title={`${t.title} — нажмите, чтобы редактировать; перетащите на другой день, чтобы перенести`}
                    className={[
                      "task-chip",
                      "task-chip--week",
                      t.completed ? "task-chip--done" : "",
                      t.priority === "high" ? "task-chip--high" : "",
                    ].join(" ")}
                    style={t.project_id ? { borderLeftColor: projectColor.get(t.project_id) } : undefined}
                  >
                    <span className="task-chip-time">{formatTime(t.due_at!)}</span>
                    {t.recurrence ? "⟳ " : ""}{t.title}
                  </button>
                ))}
                {dayTasks.length === 0 && <span className="week-empty">—</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
