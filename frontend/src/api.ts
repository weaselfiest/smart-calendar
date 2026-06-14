// Тонкая обёртка над fetch: токен, JSON, ошибки

const TOKEN_KEY = "deadliner_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const resp = await fetch(path, { ...options, headers });
  if (resp.status === 401) {
    clearToken();
    window.location.href = "/login";
    throw new ApiError(401, "Требуется вход");
  }
  if (!resp.ok) {
    let detail = resp.statusText;
    try {
      const body = await resp.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* тело не JSON — оставляем statusText */
    }
    throw new ApiError(resp.status, detail);
  }
  if (resp.status === 204) return undefined as T;
  return resp.json();
}

// Импорт ICS шлём как multipart (файл), поэтому без JSON-обёртки api()
export async function importIcs(form: FormData): Promise<import("./types").ImportResult> {
  const token = getToken();
  const resp = await fetch("/api/import/ics", {
    method: "POST",
    body: form,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    throw new ApiError(resp.status, typeof data.detail === "string" ? data.detail : "Не удалось импортировать");
  }
  return resp.json();
}

// Логин у FastAPI OAuth2 принимает form-data, а не JSON
export async function login(email: string, password: string): Promise<string> {
  const body = new URLSearchParams({ username: email, password });
  const resp = await fetch("/api/auth/login", { method: "POST", body });
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    throw new ApiError(resp.status, data.detail ?? "Не удалось войти");
  }
  return (await resp.json()).access_token;
}

export async function register(email: string, password: string): Promise<string> {
  const data = await api<{ access_token: string }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return data.access_token;
}
