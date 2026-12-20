import { isAxiosError } from "axios";
import api from "../services/api";
import type { Quota } from "../services/quota";
import { framePolicy } from "./framePolicy";
import { prepare, PreviewError, type PreviewFile } from "./preview";
import { renderDocument } from "./previewDocument";

const reasons = {
  unchanged: "The model returned the same code.",
  incomplete: "The response was incomplete.",
  format: "The response had invalid formatting.",
  syntax: "The replacement did not compile.",
  imports: "The replacement has a missing or unsupported dependency.",
  runtime: "The replacement failed in the preview.",
};
type Failure = keyof typeof reasons;

interface FixJob {
  endpoint: string;
  files: PreviewFile[];
  file: PreviewFile;
  page: string;
  diagnostic: string;
  buttonId?: string;
  signal: AbortSignal;
  progress: (message: string) => void;
}

// Never execute a proposed file in the host document. A result from the
// visible preview, a previous attempt or a published page cannot pass a check.
function checkStartup(srcDoc: string, channel: string, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<boolean>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", framePolicy.sandbox);
    frame.referrerPolicy = framePolicy.referrerPolicy;
    frame.allow = framePolicy.allow;
    frame.title = "Checking proposed fix";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.inert = true;
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:100vw;height:100vh;visibility:hidden;pointer-events:none";
    let settle: number | undefined;
    const deadline = window.setTimeout(() => {
      cleanup();
      reject(new Error("Preview did not start"));
    }, 8000);
    function cleanup() {
      window.clearTimeout(deadline);
      window.clearTimeout(settle);
      signal.removeEventListener("abort", cancel);
      window.removeEventListener("message", receive);
      frame.remove();
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }
    function receive(event: MessageEvent) {
      if (event.origin !== "null" || event.source !== frame.contentWindow ||
          event.data?.channel !== channel) return;
      if (event.data.type === "codeforge:console" && event.data.level === "error") {
        cleanup();
        resolve(false);
      } else if (event.data.type === "codeforge:ready" && settle === undefined) {
        // Also catch immediate React renders, promise rejections and timers.
        settle = window.setTimeout(() => { cleanup(); resolve(true); }, 650);
      }
    }
    window.addEventListener("message", receive);
    signal.addEventListener("abort", cancel, { once: true });
    frame.srcdoc = srcDoc;
    document.body.append(frame);
  });
}

async function validate(job: FixJob, content: string): Promise<Failure | undefined> {
  const { file, page, signal, buttonId } = job;
  if (!content?.trim()) return "incomplete";
  if (content.trim() === file.content.trim()) return "unchanged";
  if (/^\s*(?:`{3}|~~~|FILE:\s)/i.test(content) || content.includes("\0")) return "format";
  if (file.content.includes("\n") && !content.includes("\n") &&
      content.includes("\\n") && content.includes('\\"')) return "format";
  const files = job.files.map(item => item === file ? { ...item, content } : item);
  if (files.reduce((size, item) => size + Array.from(item.content).length, 0) > 1_000_000) return "format";
  let prepared;
  try {
    prepared = prepare(files, page);
  } catch (error) {
    if (!(error instanceof PreviewError)) throw error;
    return error.cause ? "syntax" : "imports";
  }
  const { entry, bundle } = prepared;
  if (entry !== file.path && !bundle.modules.some(module => module.path === file.path)) return "imports";
  if (/\.html?$/i.test(file.path) && /<script\b/i.test(file.content) && !bundle.scripts.length) return "incomplete";
  const channel = crypto.getRandomValues(new Uint32Array(4)).join("-");
  const doc = await renderDocument(bundle, channel, buttonId);
  return await checkStartup(doc, channel, signal) ? undefined : "runtime";
}

export async function validatedFix(job: FixJob) {
  const { endpoint, file, diagnostic, signal, progress } = job;
  let failure: Failure | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    signal.throwIfAborted();
    if (failure) {
      progress(reasons[failure] + " Checking remaining requests…");
      const { data } = await api.get<Quota>("/quota", { signal, timeout: 10000 });
      if (data.remaining === 0) {
        return { error: "No AI requests left for a retry. Your files are unchanged." };
      }
      signal.throwIfAborted();
      progress(reasons[failure] + " Retrying once with the original file…");
    }
    let content: string;
    try {
      // Only the category travels back. Never send another file, a failed
      // response, the replay button or messages from the validation frame.
      const { data } = await api.post<{ content: string }>(endpoint, {
        ...file, diagnostic, validation_error: failure,
      }, { signal });
      content = data.content;
    } catch (error) {
      if (!isAxiosError(error) || error.response?.status !== 503 ||
          error.response.data?.code !== "ai_incomplete") throw error;
      failure = "incomplete";
      continue;
    }
    signal.throwIfAborted();
    progress(attempt === 1 ? "Checking the proposed fix in a private preview…" : "Checking the second fix…");
    failure = await validate(job, content);
    if (!failure) return { content, attempt };
  }
  return { error: "Studio couldn’t validate the fix after two attempts. " +
    (failure ? reasons[failure] : "") + " Your files are unchanged. Try a specific AI edit." };
}
