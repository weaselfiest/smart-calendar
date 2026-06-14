// Корень приложения: маршруты, защита авторизацией, тосты напоминаний и undo.
import { useCallback } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { api, getToken } from "./api";
import { toNaiveISO } from "./dates";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { ArchivePage } from "./pages/ArchivePage";
import { LoginPage } from "./pages/LoginPage";
import { MainPage } from "./pages/MainPage";
import { StoreProvider, useStore } from "./store";
import { Reminder, useReminders } from "./useReminders";

function Reminders() {
  const { refresh } = useStore();
  const onReminder = useCallback(() => {
    refresh();
  }, [refresh]);
  const { toasts, dismiss } = useReminders(onReminder);

  // отложить напоминание: minutes или «завтра в 9:00»
  const snooze = async (t: Reminder, minutes: number | "tomorrow") => {
    const d = new Date();
    if (minutes === "tomorrow") {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else {
      d.setMinutes(d.getMinutes() + minutes);
    }
    dismiss(t.id);
    await api(`/api/tasks/${t.id}`, { method: "PATCH", body: JSON.stringify({ remind_at: toNaiveISO(d) }) });
  };

  return (
    <div className="toasts" aria-live="assertive">
      {toasts.map((t, i) => (
        <div key={`${t.id}-${i}`} className="toast">
          <span className="toast-tag">напоминание</span>
          <span className="toast-title">{t.title}</span>
          <div className="toast-snooze">
            <button className="toast-snooze-btn" onClick={() => snooze(t, 10)}>+10 мин</button>
            <button className="toast-snooze-btn" onClick={() => snooze(t, 60)}>+1 час</button>
            <button className="toast-snooze-btn" onClick={() => snooze(t, "tomorrow")}>завтра</button>
            <button className="toast-snooze-btn toast-snooze-btn--close" onClick={() => dismiss(t.id)} aria-label="Закрыть">✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function UndoToast() {
  const { lastArchived, undoArchive } = useStore();
  if (!lastArchived) return null;
  return (
    <div className="toasts toasts--left" aria-live="polite">
      <div className="toast toast--undo">
        <span className="toast-title">«{lastArchived.title}» — в архиве</span>
        <button className="toast-undo-btn" onClick={undoArchive}>Вернуть</button>
      </div>
    </div>
  );
}

function Protected({ children }: { children: JSX.Element }) {
  if (!getToken()) return <Navigate to="/login" replace />;
  return (
    <StoreProvider>
      {children}
      <Reminders />
      <UndoToast />
    </StoreProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<Protected><MainPage /></Protected>} />
        <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
        <Route path="/archive" element={<Protected><ArchivePage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
