import axios from "axios";

const defaultBase = import.meta.env.DEV ? "http://127.0.0.1:8000" : "/api";
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL?.trim() || defaultBase,
  allowAbsoluteUrls: false,
  timeout: 120_000,
});

const sessionChange = "codeforge:session";
let expired = false;

export function sessionExpired() {
  return expired;
}

export function getSession() {
  try {
    return localStorage.getItem("token") || null;
  } catch {
    return null;
  }
}

export function subscribeSession(callback: () => void) {
  // Storage events cover other windows. This window needs its own notification.
  window.addEventListener("storage", callback);
  window.addEventListener(sessionChange, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(sessionChange, callback);
  };
}

export function signIn(token: string) {
  if (typeof token !== "string" || !token.trim()) throw new Error("Missing access token");
  localStorage.setItem("token", token);
  expired = false;
  window.dispatchEvent(new Event(sessionChange));
}

function closeSession(wasExpired: boolean) {
  localStorage.removeItem("token");
  expired = wasExpired;
  window.dispatchEvent(new Event(sessionChange));
}

export function signOut() {
  closeSession(false);
}

api.interceptors.request.use((config) => {
  const token = getSession();
  if (token && !["/auth/login", "/auth/register"].includes(config.url || "")) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(undefined, (error: unknown) => {
  const token = getSession();
  // A late 401 from an earlier session must not sign out a new user.
  if (
    token &&
    axios.isAxiosError(error) &&
    error.response?.status === 401 &&
    error.config?.headers.Authorization === `Bearer ${token}`
  ) {
    closeSession(true);
  }
  return Promise.reject(error);
});

export function apiError(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) return fallback;
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return "The request timed out. Check your connection and try again.";
  }
  if (error.code === "ERR_NETWORK") return "Unable to reach the server. Check your connection.";
  const status = error.response?.status;
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status === 422) return "Check the required fields and try again.";
  if (status && status >= 500) return fallback;
  const detail: unknown = error.response?.data?.detail;
  if (typeof detail === "string" && detail.length <= 200) return detail;
  return fallback;
}

export default api;
