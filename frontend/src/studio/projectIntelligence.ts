import { isAxiosError } from "axios";
import api from "../services/api";
import type { Quota } from "../services/quota";
import { blockedFiles } from "./github";
import { pathError } from "./filePath";
import { prepare, PreviewError, type PreviewFile } from "./preview";
import { runPreparedTests, runProjectTests, type TestResult, type TestStep } from "./projectTests";

export type Action = "chat" | "edit" | "fix" | "review" | "tests";
export type Message = { role: "assistant" | "user"; content: string };
export type Diagnostic = { path: string; message: string; buttonId?: string };
export type Finding = { path: string; line: number; severity: "high" | "medium" | "low"; message: string };
interface Reply {
  message: string;
  changes: PreviewFile[];
  findings: Finding[];
  tests: TestStep[];
}
export interface ProjectResult extends Reply {
  check?: TestResult;
  proposal?: PreviewFile[];
  retried?: boolean;
}

export const limits = { files: 12, size: 60000 };
const size = (content: string) => Array.from(content).length;
function permitted(file: PreviewFile) {
  const path = file.path;
  return /\.(?:[jt]sx?|mjs|css|html?|json|md)$/i.test(path)
    && !/(?:^|\/)(?:\.|(?:backend|server|node_modules|credentials|secrets?)(?:[./]|$))/i.test(path)
    && !/(?:^|\/)(?:package-lock|npm-shrinkwrap|.*\.lock)\.json$/i.test(path)
    && !blockedFiles([file]).length && size(file.content) <= 40000;
}

// Prioritize the failing file and actual import graph rather than alphabetical
// order when the current project is larger than the model's context budget.
export function projectContext(files: PreviewFile[], page: string, focus: string) {
  const related = new Set([focus, page]);
  try {
    const { entry, bundle } = prepare(files, page);
    related.add(entry);
    for (const module of bundle.modules) related.add(module.path);
  } catch (error) {
    if (error instanceof PreviewError) related.add(error.path);
  }
  const order = [...related];
  const list = files.filter(permitted).map(file => ({
    file, length: size(file.content), rank: related.has(file.path) ? order.indexOf(file.path) : order.length,
  })).sort((a, b) => a.rank - b.rank);
  let remaining = limits.size;
  const selected: string[] = [];
  for (const { file, length } of list) {
    if (length > remaining || selected.length === limits.files) continue;
    selected.push(file.path);
    remaining -= length;
  }
  return { list, selected, related };
}

type Failure = NonNullable<TestResult["failure"]> | "format" | "unchanged";
function refuse(message: string, failure: Failure): never {
  throw new InvalidProposal(message, failure);
}
class InvalidProposal extends Error {
  failure: Failure;
  constructor(message: string, failure: Failure) {
    super(message);
    this.failure = failure;
  }
}

// Maintain a complete candidate in memory. A model cannot overwrite an
// unselected file by labelling it as a new one, including case-only aliases.
function candidate(files: PreviewFile[], selected: PreviewFile[], changes: PreviewFile[]) {
  if (!changes.length) refuse("The model proposed no changes.", "unchanged");
  const next = [...files];
  const seen = new Set<string>();
  for (const file of changes) {
    const { path, content } = file;
    if (seen.has(path) || !permitted(file) || !content.trim() || content.includes("\0") ||
        pathError(path, next, path)) refuse("A proposed file is invalid or has a conflicting name.", "format");
    seen.add(path);
    const index = next.findIndex(item => item.path === path);
    if (index !== -1 && !selected.some(item => item.path === path)) {
      throw new Error("The suggestion would overwrite an unselected file. Check the file selection.");
    }
    if (index === -1) next.push(file);
    else next[index] = file;
    if (path.toLowerCase().endsWith(".json")) {
      try { JSON.parse(content); } catch { refuse("A JSON file could not be parsed.", "syntax"); }
    }
  }
  if (next.length > 100 || next.reduce((sum, file) => sum + size(file.content), 0) > 1000000) {
    throw new Error("The proposed project exceeds the Studio file or size limit.");
  }
  return next;
}

async function verify(next: PreviewFile[], reply: Reply, job: Job) {
  const { page, issue, signal, suite } = job;
  const pages = new Set([page, ...reply.changes.map(f => f.path).filter(p => /\.html?$/i.test(p))]);
  const reached = new Set<string>();
  const entries = new Set<string>();
  let main: TestResult | undefined;
  for (const path of pages) {
    signal.throwIfAborted();
    let prepared;
    try { prepared = prepare(next, path); }
    catch (error) {
      if (!(error instanceof PreviewError)) throw error;
      refuse(error.message, error.cause ? "syntax" : "imports");
    }
    const { entry, bundle } = prepared;
    if (entries.has(entry)) continue;
    entries.add(entry);
    reached.add(entry);
    for (const module of bundle.modules) reached.add(module.path);
    const original = job.files.find(file => file.path === entry);
    if (original && /\.html?$/i.test(entry) && /<script\b/i.test(original.content) && !bundle.scripts.length) {
      refuse("The proposal removes the page’s scripts.", "incomplete");
    }
    const result = await runPreparedTests(bundle, main ? [] : suite, signal, main ? undefined : issue?.buttonId);
    if (!result.passed) refuse(result.message, result.failure ?? "runtime");
    main ??= result;
  }
  const missing = reply.changes.find(f => /\.(?:[jt]sx?|mjs)$/i.test(f.path) && !reached.has(f.path));
  if (missing) refuse("The preview does not load " + missing.path + ".", "imports");
  if (reply.tests.length) {
    const result = await runProjectTests(next, page, reply.tests, signal);
    if (!result.passed) refuse(result.message, result.failure ?? "tests");
    return { ...result, completed: (main?.completed ?? 0) + result.completed };
  }
  return main;
}

interface Job {
  url: string;
  files: PreviewFile[];
  page: string;
  action: Action;
  selected: PreviewFile[];
  instruction: string;
  issue?: Diagnostic;
  history: Message[];
  suite: TestStep[];
  progress: (status: string) => void;
  signal: AbortSignal;
}

export async function askProject(job: Job): Promise<ProjectResult> {
  const { url, action, selected, history, instruction, issue, signal, progress } = job;
  const editing = action === "edit" || action === "fix";
  const focus = issue?.path || job.page;
  const request = {
    action, instruction: instruction.trim() || undefined, files: selected,
    active: selected.some(file => file.path === focus) ? focus : selected[0]?.path,
    diagnostic: issue?.message,
    history: action === "chat" ? history.slice(-6).map(({ role, content }) => ({
      role, content: Array.from(content).slice(0, 2000).join(""),
    })) : undefined,
  };
  let failure: Failure | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted();
    if (attempt) {
      const { data } = await api.get<Quota>("/quota", { signal, timeout: 10000 });
      if (data.remaining === 0) throw new Error("No requests left for a retry. Your files are unchanged.");
      signal.throwIfAborted();
      progress("The first proposal failed validation. Retrying once with the original files…");
    }
    try {
      const { data } = await api.post<Reply>(url + "/intelligence", {
        ...request, validation_error: failure,
      }, { signal });
      signal.throwIfAborted();
      if (action === "chat") return data;
      if (action === "review") {
        const priority = { high: 0, medium: 1, low: 2 };
        return { ...data, findings: data.findings.toSorted((a, b) => priority[a.severity] - priority[b.severity]) };
      }
      progress("Running checks in an isolated preview…");
      if (action === "tests") {
        const check = await runProjectTests(job.files, job.page, data.tests, signal);
        return { ...data, check };
      }
      const changes = data.changes.filter(file =>
        !job.files.some(old => old.path === file.path && old.content === file.content));
      const proposal = candidate(job.files, selected, changes);
      const check = await verify(proposal, { ...data, changes }, job);
      return { ...data, changes, proposal, check, retried: !!attempt };
    } catch (error) {
      if (!editing || signal.aborted) throw error;
      if (error instanceof InvalidProposal) failure = error.failure;
      else if (isAxiosError(error) && error.response?.status === 503 &&
          error.response.data?.code === "ai_incomplete") failure = "incomplete";
      else throw error;
      if (attempt) {
        const reason = error instanceof InvalidProposal ? error.message : "Incomplete model response.";
        throw new Error("Both proposals failed checks. " + reason + " Your files are unchanged.", { cause: error });
      }
    }
  }
  throw new Error("Unable to validate the proposal.");
}
