// Импорт расписания/календаря из ICS: файл или ссылка (например, из личного
// кабинета УрФУ — скачайте .ics или вставьте ссылку на подписной календарь).
import { FormEvent, useEffect, useState } from "react";

import { importIcs } from "../api";
import { useStore } from "../store";
import { ImportResult } from "../types";

export function ImportIcsModal({ onClose }: { onClose: () => void }) {
  const { projects, refresh } = useStore();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || (!file && !url.trim())) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      else form.append("url", url.trim());
      if (projectId) form.append("project_id", projectId);
      const res = await importIcs(form);
      setResult(res);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось импортировать");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Импорт календаря"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h3 className="modal-title">[ импорт .ics ]</h3>
        <p className="ics-hint">
          Подойдёт любой календарь в формате iCalendar: экспорт расписания из личного кабинета УрФУ (Модеус),
          Google Calendar и т.д. Повторный импорт дублей не создаёт.
        </p>

        <div className="field">
          <label className="field-label" htmlFor="import-file">файл .ics</label>
          <input
            id="import-file"
            type="file"
            accept=".ics,text/calendar"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="import-url">или ссылка на календарь</label>
          <input
            id="import-url"
            type="url"
            placeholder="https://… или webcal://…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={file !== null}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="import-project">проект</label>
          <select id="import-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">автоматически — по названию календаря</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        {error && <p className="auth-error">{error}</p>}
        {result && (
          <p className="import-result">
            Импортировано задач: <b>{result.created}</b>
            {result.skipped_duplicates > 0 && <> (пропущено дубликатов: {result.skipped_duplicates})</>}
            {result.project_name && <> → проект «{result.project_name}»</>}
          </p>
        )}

        <footer className="modal-footer">
          <span />
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              {result ? "Готово" : "Отмена"}
            </button>
            <button type="submit" className="btn btn-accent" disabled={busy || (!file && !url.trim())}>
              {busy ? "Импортирую…" : "Импортировать"}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
