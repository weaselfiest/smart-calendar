// Боковая панель: «Фокус дня», список проектов-фильтров, добавление проекта,
// импорт ICS и переключатель темы.
import { FormEvent, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { clearToken } from "../api";
import { sameDay } from "../dates";
import { useStore } from "../store";
import { Project } from "../types";
import { ImportIcsModal } from "./ImportIcsModal";
import { ProjectEditModal } from "./ProjectEditModal";

const PALETTE = ["#FF8A66", "#8E9DFF", "#E5F4A1", "#6FD3C7", "#F2A9C4"];

function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "dark");
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("deadliner_theme", next);
    setTheme(next);
  };
  return (
    <button className="theme-toggle" onClick={toggle}>
      {theme === "dark" ? "☀ светлая тема" : "☾ тёмная тема"}
    </button>
  );
}

export function Sidebar({
  selectedProject,
  onSelectProject,
}: {
  selectedProject: number | null;
  onSelectProject: (id: number | null) => void;
}) {
  const { tasks, projects, addProject, removeProject } = useStore();
  const location = useLocation();
  const [newName, setNewName] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  const focus = useMemo(() => {
    const today = new Date();
    const active = tasks.filter((t) => !t.completed);
    return {
      today: active.filter((t) => t.due_at && sameDay(new Date(t.due_at), today)),
      overdue: active.filter((t) => t.due_at && new Date(t.due_at) < today && !sameDay(new Date(t.due_at), today)).length,
    };
  }, [tasks]);

  const countByProject = useMemo(() => {
    const map = new Map<number, number>();
    tasks.filter((t) => !t.completed).forEach((t) => {
      if (t.project_id) map.set(t.project_id, (map.get(t.project_id) ?? 0) + 1);
    });
    return map;
  }, [tasks]);

  const submitProject = async (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    await addProject(name, PALETTE[projects.length % PALETTE.length]);
    setNewName("");
  };

  return (
    <aside className="sidebar">
      <div className="logo">
        Deadliner<span className="logo-dot">.</span>
      </div>

      <nav className="nav">
        <Link className={`nav-link ${location.pathname === "/" ? "nav-link--active" : ""}`} to="/">
          Задачи
        </Link>
        <Link className={`nav-link ${location.pathname === "/analytics" ? "nav-link--active" : ""}`} to="/analytics">
          Аналитика
        </Link>
        <Link className={`nav-link ${location.pathname === "/archive" ? "nav-link--active" : ""}`} to="/archive">
          Архив
        </Link>
      </nav>

      <section className="focus">
        <h3 className="side-title">[ фокус дня ]</h3>
        <p className="focus-line">
          <span className="focus-num">{focus.today.length}</span> на сегодня
          {focus.overdue > 0 && <span className="focus-overdue"> · {focus.overdue} просрочено</span>}
        </p>
        <ul className="focus-list">
          {focus.today.slice(0, 3).map((t) => (
            <li key={t.id} className="focus-item">{t.title}</li>
          ))}
        </ul>
      </section>

      <section className="projects">
        <h3 className="side-title">[ проекты ]</h3>
        <button
          className={`project-row ${selectedProject === null ? "project-row--active" : ""}`}
          onClick={() => onSelectProject(null)}
        >
          <span className="project-dot" style={{ background: "var(--text-muted)" }} />
          Все задачи
        </button>
        {projects.map((p) => (
          <div key={p.id} className={`project-row ${selectedProject === p.id ? "project-row--active" : ""}`}>
            <button className="project-pick" onClick={() => onSelectProject(selectedProject === p.id ? null : p.id)}>
              <span className="project-dot" style={{ background: p.color }} />
              {p.name}
              <span className="project-count">{countByProject.get(p.id) ?? 0}</span>
            </button>
            <button className="project-delete" onClick={() => setEditingProject(p)} aria-label={`Редактировать проект ${p.name}`} title="Редактировать">
              ✎
            </button>
            <button className="project-delete" onClick={() => removeProject(p.id)} aria-label={`Удалить проект ${p.name}`} title="Удалить">
              ✕
            </button>
          </div>
        ))}
        <form className="project-add" onSubmit={submitProject}>
          <input
            className="project-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Новый проект"
            aria-label="Название нового проекта"
          />
        </form>
      </section>

      <button className="theme-toggle" onClick={() => setImportOpen(true)}>
        ⤓ импорт .ics
      </button>
      <ThemeToggle />

      <button
        className="logout"
        onClick={() => {
          clearToken();
          window.location.href = "/login";
        }}
      >
        Выйти
      </button>

      {importOpen && <ImportIcsModal onClose={() => setImportOpen(false)} />}
      {editingProject && <ProjectEditModal project={editingProject} onClose={() => setEditingProject(null)} />}
    </aside>
  );
}
