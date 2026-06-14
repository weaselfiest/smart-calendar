// Аналитика: сводные показатели, нагрузка по дням недели (CSS-бары),
// распределение по проектам и ссылка ICS-подписки на календарь.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api";
import { Analytics, Me } from "../types";

export function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [copied, setCopied] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");

  const askAi = async () => {
    setAiBusy(true);
    setAiError("");
    try {
      const res = await api<{ text: string }>("/api/analytics/ai-summary", { method: "POST" });
      setAiText(res.text);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Не удалось получить ответ");
    } finally {
      setAiBusy(false);
    }
  };

  useEffect(() => {
    api<Analytics>("/api/analytics/summary").then(setData).catch(() => {});
    api<Me>("/api/auth/me").then(setMe).catch(() => {});
  }, []);

  if (!data) return <p className="loading">Загрузка…</p>;

  const maxWeekday = Math.max(1, ...Object.values(data.by_weekday));
  const icsUrl = me ? `${window.location.origin}/api/calendar/${me.calendar_token}.ics` : "";

  const copy = async () => {
    await navigator.clipboard.writeText(icsUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="analytics">
      <header className="analytics-head">
        <h1 className="analytics-title">Аналитика</h1>
        <Link to="/" className="btn">← к задачам</Link>
      </header>

      <div className="stats">
        <div className="stat">
          <span className="stat-num">{data.total_active}</span>
          <span className="stat-label">активных задач</span>
        </div>
        <div className={`stat ${data.overdue > 0 ? "stat--alert" : ""}`}>
          <span className="stat-num">{data.overdue}</span>
          <span className="stat-label">просрочено</span>
        </div>
        <div className="stat">
          <span className="stat-num">{data.completed_last_7_days}</span>
          <span className="stat-label">выполнено за 7 дней</span>
        </div>
        <div className="stat">
          <span className="stat-num">{data.created_last_7_days}</span>
          <span className="stat-label">создано за 7 дней</span>
        </div>
      </div>

      <section className="panel">
        <h3 className="side-title">[ нагрузка по дням недели ]</h3>
        <div className="bars">
          {Object.entries(data.by_weekday).map(([day, count]) => (
            <div key={day} className="bar-col">
              <span className="bar-value">{count > 0 ? count : ""}</span>
              <div className="bar" style={{ height: `${(count / maxWeekday) * 100}%` }} />
              <span className="bar-label">{day}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3 className="side-title">[ итоги недели от нейросети ]</h3>
        {aiText ? (
          <p className="ai-summary">{aiText}</p>
        ) : (
          <p className="ics-hint">
            Нейросеть посмотрит на выполненное, просроченное и ближайшие дедлайны и подскажет, за что взяться.
          </p>
        )}
        {aiError && <p className="auth-error">{aiError}</p>}
        <button className="btn" onClick={askAi} disabled={aiBusy}>
          {aiBusy ? "Нейросеть думает…" : aiText ? "Обновить" : "Спросить нейросеть"}
        </button>
      </section>

      <section className="panel">
        <h3 className="side-title">[ активные задачи по проектам ]</h3>
        {Object.keys(data.by_project).length === 0 ? (
          <p className="empty-hint">Нет активных задач</p>
        ) : (
          <ul className="proj-stats">
            {Object.entries(data.by_project)
              .sort((a, b) => b[1] - a[1])
              .map(([name, count]) => (
                <li key={name} className="proj-stat">
                  <span>{name}</span>
                  <span className="proj-stat-count">{count}</span>
                </li>
              ))}
          </ul>
        )}
      </section>

      {me && (
        <section className="panel">
          <h3 className="side-title">[ подписка на календарь ]</h3>
          <p className="ics-hint">
            Добавьте эту ссылку в Google Calendar («Добавить календарь → По URL») или Apple Calendar — задачи со сроком
            появятся как события и будут обновляться автоматически.
          </p>
          <div className="ics-row">
            <code className="ics-url">{icsUrl}</code>
            <button className="btn" onClick={copy}>{copied ? "Скопировано" : "Копировать"}</button>
          </div>
        </section>
      )}
    </div>
  );
}
