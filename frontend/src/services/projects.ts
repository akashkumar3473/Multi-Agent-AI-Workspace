import { useEffect, useRef, useState } from "react";
import axios from "axios";
import api, { apiError, providerMessage } from "./api";
import { useQuota, type Quota } from "./quota";

interface Attempt {
  step: string;
  provider: string;
  retries: number;
  retry_at: string | null;
}

export interface Project {
  id: number;
  title: string;
  description: string | null;
  status: string;
  workflow_step: string;
  checkpoint_steps: string[];
  error_code: string | null;
  retry_at: string | null;
  attempts: Attempt[];
}

export interface Output {
  id: number;
  agent_name: string;
  output: string | null;
}

export interface Notice {
  id: number;
  type: "success" | "error" | "info";
  message: string;
  time: string;
}

export function isRunning(project: Project) {
  return project.status?.toLowerCase() === "running";
}

export function canResume(project: Project) {
  return project.status === "Failed" && Boolean(project.checkpoint_steps?.length);
}

export function openStudio(id: number) {
  // A separate history entry lets the browser warn about unsaved edits on Back.
  window.location.assign(`/dashboard?view=studio&project=${id}`);
}

export function workflowError(project: Project, quota?: Quota | null) {
  if (project.status !== "Failed") return "";
  if (project.error_code === "ai_quota_exceeded" && quota && quota.remaining !== 0) {
    return "This run reached your daily request limit. Requests are available again.";
  }
  return providerMessage(project.error_code, project.retry_at) || "The workflow stopped. Try again.";
}

// A dropped connection or gateway timeout doesn't tell us whether a run started.
// Reconcile with the server before offering a second POST.
function uncertain(error: unknown) {
  if (!axios.isAxiosError(error)) return false;
  const response = error.response;
  return !response || response.status === 408 || response.status === 409 ||
    (response.status >= 500 && !response.data?.code);
}

export async function downloadProject(id: number, kind: "report" | "export") {
  const { data } = await api.get<Blob>(`/${kind}/${id}`, { responseType: "blob" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = `project_${id}.${kind === "report" ? "pdf" : "zip"}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [events, setEvents] = useState<Notice[]>([]);
  const [revision, setRevision] = useState(0);
  const [currentRun, setCurrentRun] = useState<number | null>(null);
  const [verifying, setVerifying] = useState<number | null>(null);
  const [latest, setLatest] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const lock = useRef(false);
  const serial = useRef(0);
  const previous = useRef(new Map<number, Project>());
  const usage = useQuota(currentRun !== null || projects.some(isRunning));

  function notify(message: string, type: Notice["type"] = "info") {
    const event = {
      id: ++serial.current,
      message,
      type,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setEvents((old) => [event, ...old.slice(0, 29)]);
  }

  function refresh() {
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    let failures = 0;
    async function load() {
      try {
        const { data } = await api.get<Project[]>("/projects/all", { signal, timeout: 20000 });
        if (signal.aborted) return;
        if (!Array.isArray(data)) throw new Error("Invalid projects response");
        failures = 0;
        for (const p of data) {
          const old = previous.current.get(p.id);
          if (old && old.workflow_step !== p.workflow_step && isRunning(p)) {
            notify(p.title + " · " + p.workflow_step);
          } else if (p.id !== currentRun && old && isRunning(old) && !isRunning(p)) {
            if (p.status === "Completed") notify(p.title + " completed", "success");
            if (p.status === "Failed") notify(p.title + " · " + workflowError(p), "error");
          } else if (p.id === verifying) {
            notify(p.title + (isRunning(p)
              ? " is still running."
              : " · Check the latest status and outputs before starting another run."));
          }
        }
        if (verifying !== null) setVerifying(null);
        previous.current = new Map(data.map((p) => [p.id, p]));
        setProjects(data);
        setError("");
        if (currentRun !== null || data.some(isRunning)) {
          timer = window.setTimeout(load, 2500);
        }
      } catch (cause) {
        if (signal.aborted) return;
        const pending = currentRun !== null || verifying !== null ||
          Array.from(previous.current.values()).some(isRunning);
        const retry = uncertain(cause) && (pending || failures < 3);
        setError(retry
          ? "Project updates paused. Reconnecting automatically…"
          : apiError(cause, "Projects could not be loaded."));
        if (retry) timer = window.setTimeout(load, 2500 * 2 ** Math.min(failures++, 3));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    timer = window.setTimeout(load, 0);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [revision, currentRun, verifying]);

  async function create(title: string, description: string) {
    const { data } = await api.post<{ project_id: number }>("/projects/create", {
      title,
      description,
    });
    setLatest(data.project_id);
    notify(title + " created", "success");
    refresh();
  }

  async function remove(project: Project) {
    if (deleting !== null || isRunning(project) || currentRun === project.id || verifying === project.id) return;
    if (!window.confirm(`Delete “${project.title}” and all its outputs? This cannot be undone.`))
      return;
    setDeleting(project.id);
    try {
      await api.delete(`/projects/delete/${project.id}`);
      notify(project.title + " deleted", "success");
      setProjects((list) => list.filter((p) => p.id !== project.id));
      refresh();
    } catch (cause) {
      notify(apiError(cause, "Could not delete this project."), "error");
    } finally {
      setDeleting(null);
    }
  }

  async function run(project: Project) {
    if (lock.current || verifying !== null || error || usage.exhausted || isRunning(project)) return;
    lock.current = true;
    setCurrentRun(project.id);
    setLatest(project.id);
    notify(
      canResume(project)
        ? `Resuming ${project.title} at ${project.workflow_step}…`
        : `Starting workflow for ${project.title}…`,
    );
    try {
      await api.post(`/workflow/run/${project.id}`, {}, { timeout: 480000 });
      previous.current.delete(project.id);
      notify(project.title + " completed", "success");
    } catch (cause) {
      if (uncertain(cause)) {
        setVerifying(project.id);
        notify(project.title + " · Checking workflow status…");
      } else {
        previous.current.delete(project.id);
        const message = apiError(cause, "Could not verify the workflow result. Check project status.");
        notify(project.title + " · " + message, "error");
      }
    } finally {
      lock.current = false;
      setCurrentRun(null);
      refresh();
    }
  }
  return {
    ...usage,
    projects,
    loading,
    error,
    events,
    currentRun,
    verifying,
    latest,
    deleting,
    refresh,
    create,
    remove,
    run,
  };
}
