import axios from "axios";

const defaultBase = import.meta.env.DEV ? "http://127.0.0.1:8000" : "/api";
export const apiBase = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "") || defaultBase;
const api = axios.create({
  baseURL: apiBase,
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

// Render only known provider messages. A proxy or provider can return sensitive error bodies.
const providerMessages = new Map([
  [
    "ai_not_configured",
    "AI is not set up. Ask the workspace owner to configure a free Gemini, Groq, or OpenRouter key.",
  ],
  [
    "ai_free_tier_unconfirmed",
    "The workspace owner must confirm a free Gemini or Groq plan on the server or add an OpenRouter key.",
  ],
  [
    "ai_access_denied",
    "The AI provider denied access. Ask the workspace owner to check the API key and model permissions.",
  ],
  [
    "ai_model_unavailable",
    "The selected AI model is unavailable. Ask the workspace owner to check the model name.",
  ],
  [
    "ai_rate_limited",
    "The AI provider reached its request limit.",
  ],
  ["ai_quota_exceeded", "You reached your daily AI request limit."],
  ["workflow_interrupted", "The workflow was interrupted. Retry to continue."],
  ["workflow_failed", "The workflow stopped unexpectedly. Try again."],
  [
    "ai_billing_required",
    "The provider requires payment. Ask the workspace owner to check the free plan settings.",
  ],
  ["ai_blocked", "The AI provider declined this request. Review the project instructions."],
  ["ai_incomplete", "The AI response was cut short. Try again later."],
  ["ai_timeout", "The AI provider took too long to respond. Try again later."],
  ["ai_unavailable", "The AI provider could not complete the request. Try again later."],
]);

export function localTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function providerMessage(code: string | null, retryAt?: string | null) {
  const message = code && providerMessages.get(code);
  if (!message) return "";
  if (retryAt && Date.parse(retryAt) > Date.now()) {
    return message + " Try again after " + localTime(retryAt) + ".";
  }
  if (retryAt && code === "ai_rate_limited") return message + " You can try again now.";
  if (code === "ai_rate_limited") return message + " Wait a moment and try again.";
  if (code === "ai_quota_exceeded") return message + " Requests reset at midnight UTC.";
  return message;
}

export function apiError(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) return fallback;
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return "The request timed out. Check your connection and try again.";
  }
  if (error.code === "ERR_NETWORK") return "Unable to reach the server. Check your connection.";
  const status = error.response?.status;
  if (status === 429 || (status && status >= 500)) {
    const { code, retry_after } = error.response?.data ?? {};
    const retry = typeof retry_after === "number" && retry_after > 0 && retry_after <= 86400
      ? new Date(Date.now() + retry_after * 1000).toISOString()
      : null;
    const message = providerMessage(code, retry);
    if (message) return message;
  }
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status === 422) return "Check the required fields and try again.";
  if (status && status >= 500) return fallback;
  const detail: unknown = error.response?.data?.detail;
  if (typeof detail === "string" && detail.length <= 200) return detail;
  return fallback;
}

export default api;
