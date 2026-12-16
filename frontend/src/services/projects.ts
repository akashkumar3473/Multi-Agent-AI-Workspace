import { useEffect, useRef, useState } from "react";
import api, { apiError } from "./api";

export interface Project {
  id: number;
  title: string;
  description: string | null;
  status: string;
  workflow_step: string;
  checkpoint_steps: string[];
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
  const [latest, setLatest] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const lock = useRef(false);
  const serial = useRef(0);
  const previous = useRef(new Map<number, string>());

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
    async function load() {
      try {
        const { data } = await api.get<Project[]>("/projects/all", { signal });
        if (signal.aborted) return;
        for (const p of data) {
          const old = previous.current.get(p.id);
          if (old && old !== p.workflow_step && isRunning(p)) {
            notify(p.title + " · " + p.workflow_step);
          }
        }
        previous.current = new Map(data.map((p) => [p.id, p.workflow_step]));
        setProjects(data);
        setError("");
        if (currentRun !== null || data.some(isRunning)) {
          timer = window.setTimeout(load, 2500);
        }
      } catch (cause) {
        if (signal.aborted) return;
        setError(apiError(cause, "Projects could not be loaded."));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    timer = window.setTimeout(load, 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [revision, currentRun]);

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
    if (deleting !== null || isRunning(project) || currentRun === project.id) return;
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
    if (lock.current || isRunning(project)) return;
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
      notify(project.title + " completed", "success");
    } catch (cause) {
      const message = apiError(cause, "Could not verify the workflow result. Refresh before retrying.");
      notify(project.title + " · " + message, "error");
    } finally {
      lock.current = false;
      setCurrentRun(null);
      refresh();
    }
  }
  return {
    projects,
    loading,
    error,
    events,
    currentRun,
    latest,
    deleting,
    refresh,
    create,
    remove,
    run,
  };
}
