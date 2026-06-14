// Напоминания в реальном времени: WebSocket-канал бэкенда + Notification API.
import { useEffect, useState } from "react";

import { getToken } from "./api";

export interface Reminder {
  id: number; // task_id; используется и как ключ тоста
  title: string;
  due_at: string | null;
}

export function useReminders(onReminder: () => void): { toasts: Reminder[]; dismiss: (id: number) => void } {
  const [toasts, setToasts] = useState<Reminder[]>([]);

  const dismiss = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }

    let ws: WebSocket | null = null;
    let retry: number | undefined;
    let closed = false;

    const connect = () => {
      const token = getToken();
      if (!token) return;
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${window.location.host}/ws?token=${token}`);

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type !== "reminder") return;
        const reminder: Reminder = { id: data.task_id, title: data.title, due_at: data.due_at };
        setToasts((prev) => [...prev, reminder]);
        // полминуты, чтобы успеть нажать снуз; крестик закрывает раньше
        setTimeout(() => setToasts((prev) => prev.filter((t) => t !== reminder)), 30000);
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("Deadliner: напоминание", { body: reminder.title });
        }
        onReminder(); // обновить списки (reminded поменялся)
      };
      ws.onclose = () => {
        if (!closed) retry = window.setTimeout(connect, 3000); // переподключение
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      ws?.close();
    };
    // onReminder стабилен (useCallback в вызывающем коде)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { toasts, dismiss };
}
