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
    "The free request limit was reached. Try again after the quota resets.",
  ],
  [
    "ai_billing_required",
    "The provider requires payment. Ask the workspace owner to check the free plan settings.",
  ],
  ["ai_blocked", "The AI provider declined this request. Review the project instructions."],
  ["ai_incomplete", "The AI response was cut short. Try again later."],
  ["ai_timeout", "The AI provider took too long to respond. Try again later."],
  ["ai_unavailable", "The AI provider could not complete the request. Try again later."],
]);

export function apiError(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) return fallback;
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return "The request timed out. Check your connection and try again.";
  }
  if (error.code === "ERR_NETWORK") return "Unable to reach the server. Check your connection.";
  const status = error.response?.status;
  if (status === 503) return providerMessages.get(error.response?.data?.code) ?? fallback;
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status === 422) return "Check the required fields and try again.";
  if (status && status >= 500) return fallback;
  const detail: unknown = error.response?.data?.detail;
  if (typeof detail === "string" && detail.length <= 200) return detail;
  return fallback;
}

export default api;
