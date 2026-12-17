import { useEffect, useState } from "react";
import api from "./api";

export interface Quota {
  used: number;
  limit: number | null;
  remaining: number | null;
  resets_at: string;
}

// These are account request counts. Each retry or provider switch also uses a request.
export function useQuota(active: boolean) {
  const [quota, setQuota] = useState<Quota | null>();
  const [revision, setRevision] = useState(0);

  function refreshQuota() {
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    async function load() {
      try {
        const { data } = await api.get<Quota>("/quota", { signal, timeout: 10000 });
        if (signal.aborted) return;
        const reset = Date.parse(data.resets_at) - Date.now();
        if (!Number.isFinite(reset) || reset <= 0) throw new Error("Invalid quota reset");
        setQuota(data);
        timer = window.setTimeout(load, active ? Math.min(5000, reset) : reset);
      } catch {
        // The server enforces the limit. An unavailable counter must not block a new run.
        if (!signal.aborted) {
          setQuota(null);
          timer = window.setTimeout(load, 30000);
        }
      }
    }
    timer = window.setTimeout(load, 0);
    window.addEventListener("focus", refreshQuota);
    return () => {
      window.removeEventListener("focus", refreshQuota);
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [active, revision]);

  return { quota, refreshQuota, exhausted: quota?.remaining === 0 };
}
