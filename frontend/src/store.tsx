// Хранилище данных: задачи и проекты + действия над ними.
// Для MVP достаточно одного React-контекста с перезагрузкой списков после мутаций.
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";

import { api } from "./api";
import { BoardColumn, Project, SmartBatchResult, Task, TaskChanges } from "./types";

interface Store {
  tasks: Task[];
  projects: Project[];
  boardColumns: BoardColumn[];
  loading: boolean;
  refresh: () => Promise<void>;
  addSmart: (text: string) => Promise<Task>;
  addSmartBatch: (text: string) => Promise<SmartBatchResult>;
  toggleComplete: (task: Task) => Promise<void>;
  removeTask: (id: number) => Promise<void>;
  archiveTask: (task: Task) => Promise<void>;
  updateTask: (id: number, changes: TaskChanges) => Promise<void>;
  moveTask: (task: Task, newDueISO: string) => Promise<void>;
  toggleSubtask: (taskId: number, subtaskId: number, done: boolean) => Promise<void>;
  saveSubtasks: (taskId: number, items: { title: string; done: boolean }[]) => Promise<void>;
  decomposeTask: (taskId: number) => Promise<Task>;
  addBoardColumn: (name: string) => Promise<void>;
  removeBoardColumn: (id: number) => Promise<void>;
  addProject: (name: string, color: string) => Promise<void>;
  updateProject: (id: number, name: string, color: string) => Promise<void>;
  removeProject: (id: number) => Promise<void>;
  /** последняя заархивированная задача — для undo-тоста */
  lastArchived: { id: number; title: string } | null;
  undoArchive: () => Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [boardColumns, setBoardColumns] = useState<BoardColumn[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [t, p, c] = await Promise.all([
      api<Task[]>("/api/tasks"),
      api<Project[]>("/api/projects"),
      api<BoardColumn[]>("/api/board-columns"),
    ]);
    setTasks(t);
    setProjects(p);
    setBoardColumns(c);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh().catch(() => setLoading(false));
  }, [refresh]);

  const addSmart = useCallback(
    async (text: string) => {
      const task = await api<Task>("/api/tasks/smart", { method: "POST", body: JSON.stringify({ text }) });
      await refresh();
      return task;
    },
    [refresh],
  );

  const addSmartBatch = useCallback(
    async (text: string) => {
      const result = await api<SmartBatchResult>("/api/tasks/smart-batch", {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      await refresh();
      return result;
    },
    [refresh],
  );

  const toggleComplete = useCallback(
    async (task: Task) => {
      // оптимистичное обновление: галочка ставится мгновенно
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: !t.completed } : t)));
      await api(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ completed: !task.completed }) });
      await refresh();
    },
    [refresh],
  );

  const removeTask = useCallback(
    async (id: number) => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      await api(`/api/tasks/${id}`, { method: "DELETE" });
      await refresh();
    },
    [refresh],
  );

  const updateTask = useCallback(
    async (id: number, changes: TaskChanges) => {
      // оптимистичное обновление, затем синхронизация с сервером;
      // отправленное в архив сразу исчезает из списка
      setTasks((prev) =>
        changes.archived ? prev.filter((t) => t.id !== id) : prev.map((t) => (t.id === id ? { ...t, ...changes } : t)),
      );
      await api(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
      await refresh();
    },
    [refresh],
  );

  const [lastArchived, setLastArchived] = useState<{ id: number; title: string } | null>(null);
  const undoTimer = useRef<number>();

  const archiveTask = useCallback(
    async (task: Task) => {
      await updateTask(task.id, { archived: true });
      setLastArchived({ id: task.id, title: task.title });
      window.clearTimeout(undoTimer.current);
      undoTimer.current = window.setTimeout(() => setLastArchived(null), 6000);
    },
    [updateTask],
  );

  const undoArchive = useCallback(async () => {
    if (!lastArchived) return;
    window.clearTimeout(undoTimer.current);
    const { id } = lastArchived;
    setLastArchived(null);
    await updateTask(id, { archived: false });
  }, [lastArchived, updateTask]);

  const moveTask = useCallback(
    (task: Task, newDueISO: string) => updateTask(task.id, { due_at: newDueISO }),
    [updateTask],
  );

  const toggleSubtask = useCallback(
    async (taskId: number, subtaskId: number, done: boolean) => {
      // оптимистично: галочка чек-листа ставится мгновенно
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subtaskId ? { ...s, done } : s)) }
            : t,
        ),
      );
      await api(`/api/tasks/${taskId}/subtasks/${subtaskId}`, { method: "PATCH", body: JSON.stringify({ done }) });
      await refresh();
    },
    [refresh],
  );

  const saveSubtasks = useCallback(
    async (taskId: number, items: { title: string; done: boolean }[]) => {
      await api(`/api/tasks/${taskId}/subtasks`, { method: "PUT", body: JSON.stringify(items) });
      await refresh();
    },
    [refresh],
  );

  const decomposeTask = useCallback(
    async (taskId: number) => {
      const task = await api<Task>(`/api/tasks/${taskId}/decompose`, { method: "POST" });
      await refresh();
      return task;
    },
    [refresh],
  );

  const addBoardColumn = useCallback(
    async (name: string) => {
      await api("/api/board-columns", { method: "POST", body: JSON.stringify({ name }) });
      await refresh();
    },
    [refresh],
  );

  const removeBoardColumn = useCallback(
    async (id: number) => {
      await api(`/api/board-columns/${id}`, { method: "DELETE" });
      await refresh();
    },
    [refresh],
  );

  const addProject = useCallback(
    async (name: string, color: string) => {
      await api("/api/projects", { method: "POST", body: JSON.stringify({ name, color }) });
      await refresh();
    },
    [refresh],
  );

  const updateProject = useCallback(
    async (id: number, name: string, color: string) => {
      await api(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify({ name, color }) });
      await refresh();
    },
    [refresh],
  );

  const removeProject = useCallback(
    async (id: number) => {
      await api(`/api/projects/${id}`, { method: "DELETE" });
      await refresh();
    },
    [refresh],
  );

  return (
    <StoreContext.Provider
      value={{ tasks, projects, boardColumns, loading, refresh, addSmart, addSmartBatch, toggleComplete, removeTask, archiveTask, updateTask, moveTask, toggleSubtask, saveSubtasks, decomposeTask, addBoardColumn, removeBoardColumn, addProject, updateProject, removeProject, lastArchived, undoArchive }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore вне StoreProvider");
  return store;
}
