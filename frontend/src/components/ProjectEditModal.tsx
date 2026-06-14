// Редактирование проекта: имя и цвет из палитры.
import { FormEvent, useEffect, useState } from "react";

import { useStore } from "../store";
import { Project } from "../types";

const PALETTE = ["#FF8A66", "#8E9DFF", "#E5F4A1", "#6FD3C7", "#F2A9C4", "#FFD166", "#B5A8FF"];

export function ProjectEditModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const { updateProject } = useStore();
  const [name, setName] = useState(project.name);
  const [color, setColor] = useState(project.color);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await updateProject(project.id, name.trim(), color);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal modal--small"
        role="dialog"
        aria-modal="true"
        aria-label="Редактирование проекта"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h3 className="modal-title">[ проект ]</h3>

        <div className="field">
          <label className="field-label" htmlFor="project-name">название</label>
          <input id="project-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
        </div>

        <div className="field">
          <span className="field-label">цвет</span>
          <div className="palette" role="radiogroup" aria-label="Цвет проекта">
            {(PALETTE.includes(color) ? PALETTE : [color, ...PALETTE]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                className={`palette-dot ${color === c ? "palette-dot--active" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Цвет ${c}`}
              />
            ))}
          </div>
        </div>

        <footer className="modal-footer">
          <span />
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>Отмена</button>
            <button type="submit" className="btn btn-accent" disabled={saving || !name.trim()}>Сохранить</button>
          </div>
        </footer>
      </form>
    </div>
  );
}
