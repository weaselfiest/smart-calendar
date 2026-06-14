// Типы данных API (зеркало Pydantic-схем бэкенда)

export type Priority = "low" | "normal" | "high";
export type Recurrence = "daily" | "weekly" | "monthly";

/** Сколько активных задач в день считаем перегрузкой */
export const BUSY_DAY_THRESHOLD = 4;

export interface Subtask {
  id: number;
  title: string;
  done: boolean;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  priority: Priority;
  recurrence: Recurrence | null;
  project_id: number | null;
  board_column_id: number | null;
  due_at: string | null;
  remind_at: string | null;
  completed: boolean;
  completed_at: string | null;
  archived: boolean;
  created_at: string;
  subtasks: Subtask[];
}

export interface SmartBatchResult {
  tasks: Task[];
  source: "rules" | "llm";
}

/** Поля задачи, которые можно менять через PATCH /api/tasks/{id} */
export type TaskChanges = Partial<
  Pick<
    Task,
    | "title" | "description" | "priority" | "recurrence" | "project_id"
    | "board_column_id" | "due_at" | "remind_at" | "completed" | "archived"
  >
>;

export interface BoardColumn {
  id: number;
  name: string;
}

export interface ImportResult {
  created: number;
  skipped_duplicates: number;
  project_id: number | null;
  project_name: string | null;
}

export interface Project {
  id: number;
  name: string;
  color: string;
}

export interface ParseResult {
  title: string;
  due_at: string | null;
  priority: Priority;
  project_name: string | null;
  recurrence: Recurrence | null;
  source: "rules" | "llm";
}

export interface Analytics {
  total_active: number;
  overdue: number;
  completed_last_7_days: number;
  created_last_7_days: number;
  by_weekday: Record<string, number>;
  by_project: Record<string, number>;
}

export interface Me {
  id: number;
  email: string;
  calendar_token: string;
}
