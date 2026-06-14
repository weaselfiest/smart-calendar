// Строка быстрого добавления: фраза → задача (живой предпросмотр),
// несколько строк или длинный текст → нейросеть разберёт на отдельные задачи.
// Enter — создать, Shift+Enter — новая строка.
import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { api } from "../api";
import { formatHuman, sameDay } from "../dates";
import { useStore } from "../store";
import { BUSY_DAY_THRESHOLD, ParseResult, SmartBatchResult } from "../types";

const PRIORITY_LABEL = { high: "важно", normal: "обычный", low: "неважно" } as const;
const RECURRENCE_LABEL = { daily: "каждый день", weekly: "каждую неделю", monthly: "каждый месяц" } as const;

// длинный или многострочный текст разбираем на несколько задач
const isBatchText = (text: string) => text.includes("\n") || text.trim().length > 120;

export function SmartInput({
  onCreate,
  onCreateBatch,
}: {
  onCreate: (text: string) => Promise<unknown>;
  onCreateBatch: (text: string) => Promise<SmartBatchResult>;
}) {
  const { tasks } = useStore();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ParseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [batchResult, setBatchResult] = useState<string | null>(null);
  const timer = useRef<number>();
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const batch = isBatchText(text);

  // прогноз перегрузки: сколько активных задач уже стоит на распознанный день
  const busyCount = useMemo(() => {
    if (!preview?.due_at) return 0;
    const due = new Date(preview.due_at);
    return tasks.filter((t) => !t.completed && t.due_at && sameDay(new Date(t.due_at), due)).length;
  }, [preview?.due_at, tasks]);

  // textarea растёт под содержимое (до ~6 строк)
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 150) + "px";
  }, [text]);

  // живой предпросмотр в две ступени: мгновенные правила, затем уточнение нейросетью
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (text.trim().length < 3 || batch) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    timer.current = window.setTimeout(async () => {
      try {
        const fast = await api<ParseResult>("/api/parse", { method: "POST", body: JSON.stringify({ text, fast: true }) });
        if (!cancelled) setPreview(fast);
        const full = await api<ParseResult>("/api/parse", { method: "POST", body: JSON.stringify({ text }) });
        if (!cancelled && full.source === "llm") setPreview(full);
      } catch {
        if (!cancelled) setPreview(null);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer.current);
    };
  }, [text, batch]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setBatchResult(null);
    try {
      if (batch) {
        const res = await onCreateBatch(text.trim());
        setBatchResult(`создано задач: ${res.tasks.length} [ ${res.source} ]`);
        window.setTimeout(() => setBatchResult(null), 6000);
      } else {
        await onCreate(text.trim());
      }
      setText("");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form className="smart" onSubmit={submit}>
      <div className="smart-row">
        <span className="smart-glyph" aria-hidden>⌁</span>
        <textarea
          ref={areaRef}
          className="smart-input"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="сдать отчёт в пятницу к 15:00 #универ !важно — или вставьте текст с несколькими делами"
          aria-label="Новая задача естественным языком"
        />
        <button className="btn btn-accent" type="submit" disabled={!text.trim() || busy}>
          {busy ? "…" : "Добавить"}
        </button>
      </div>

      {batch && !busy && (
        <div className="smart-preview" aria-live="polite">
          <span className="chip chip-source">текст будет разобран на отдельные задачи</span>
        </div>
      )}
      {busy && batch && (
        <div className="smart-preview" aria-live="polite">
          <span className="chip chip-source">нейросеть разбирает текст…</span>
        </div>
      )}
      {batchResult && (
        <div className="smart-preview" aria-live="polite">
          <span className="chip chip-date">{batchResult}</span>
        </div>
      )}

      {preview && !batch && (
        <div className="smart-preview" aria-live="polite">
          <span className="chip chip-title">{preview.title}</span>
          {preview.due_at && <span className="chip chip-date">{formatHuman(preview.due_at)}</span>}
          {preview.project_name && <span className="chip chip-project">#{preview.project_name}</span>}
          {preview.priority !== "normal" && (
            <span className={`chip chip-prio-${preview.priority}`}>!{PRIORITY_LABEL[preview.priority]}</span>
          )}
          {preview.recurrence && <span className="chip chip-project">⟳ {RECURRENCE_LABEL[preview.recurrence]}</span>}
          {busyCount >= BUSY_DAY_THRESHOLD && (
            <span className="chip chip-busy">⚠ на этот день уже {busyCount} задач</span>
          )}
          <span className="chip chip-source">[ {preview.source} ]</span>
        </div>
      )}
    </form>
  );
}
