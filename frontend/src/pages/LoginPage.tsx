// Страница входа и регистрации.
import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError, login, register, setToken } from "../api";

export function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const token = mode === "login" ? await login(email, password) : await register(email, password);
      setToken(token);
      navigate("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Сервер недоступен — проверьте, что бэкенд запущен");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="logo logo--big">
          Deadliner<span className="logo-dot">.</span>
        </div>
        <p className="auth-sub">умный календарь, который понимает русский язык</p>

        <label className="field">
          <span className="field-label">Email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="field">
          <span className="field-label">Пароль</span>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button className="btn btn-accent btn-wide" type="submit" disabled={busy}>
          {busy ? "…" : mode === "login" ? "Войти" : "Создать аккаунт"}
        </button>
        <button
          type="button"
          className="auth-switch"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
          }}
        >
          {mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}
        </button>
      </form>
    </div>
  );
}
