// Главный экран: сайдбар + строка умного ввода + поиск
// + переключаемый вид «месяц/неделя/список/доска».
import { useMemo, useState } from "react";

import { CalendarMonth } from "../components/CalendarMonth";
import { CalendarWeek } from "../components/CalendarWeek";
import { KanbanBoard } from "../components/KanbanBoard";
import { SmartInput } from "../components/SmartInput";
import { Sidebar } from "../components/Sidebar";
import { TaskEditModal } from "../components/TaskEditModal";
import { TaskList } from "../components/TaskList";
import { useStore } from "../store";
import { Task } from "../types";

type View = "month" | "week" | "list" | "board";

const VIEWS: { id: View; label: string }[] = [
  { id: "month", label: "Месяц" },
  { id: "week", label: "Неделя" },
  { id: "list", label: "Список" },
  { id: "board", label: "Доска" },
];

export function MainPage() {
  const { tasks, projects, loading, addSmart, addSmartBatch } = useStore();
  const [view, setView] = useState<View>("month");
  const [selectedProject, setSelectedProject] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Task | null>(null);

  const visible = useMemo(() => {
    let list = selectedProject === null ? tasks : tasks.filter((t) => t.project_id === selectedProject);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q));
    }
    return list;
  }, [tasks, selectedProject, query]);

  return (
    <div className="layout">
      <Sidebar selectedProject={selectedProject} onSelectProject={setSelectedProject} />

      <main className="content">
        <SmartInput onCreate={addSmart} onCreateBatch={addSmartBatch} />

        <div className="viewbar">
          <div className="view-toggle" role="tablist" aria-label="Вид">
            {VIEWS.map(({ id, label }) => (
              <button
                key={id}
                role="tab"
                aria-selected={view === id}
                className={`view-tab ${view === id ? "view-tab--active" : ""}`}
                onClick={() => setView(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {selectedProject !== null && (
            <button className="filter-clear" onClick={() => setSelectedProject(null)}>
              фильтр по проекту ✕
            </button>
          )}
          <div className="search">
            <input
              className="search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="поиск по задачам…"
              aria-label="Поиск по задачам"
            />
            {query && (
              <button className="search-clear" onClick={() => setQuery("")} aria-label="Очистить поиск">
                ✕
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <p className="loading">Загрузка…</p>
        ) : view === "month" ? (
          <CalendarMonth tasks={visible} projects={projects} onEdit={setEditing} />
        ) : view === "week" ? (
          <CalendarWeek tasks={visible} projects={projects} onEdit={setEditing} />
        ) : view === "list" ? (
          <TaskList tasks={visible} projects={projects} onEdit={setEditing} />
        ) : (
          <KanbanBoard tasks={visible} projects={projects} onEdit={setEditing} />
        )}
      </main>

      {editing && <TaskEditModal task={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
