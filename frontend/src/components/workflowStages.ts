import { LuBraces, LuFileText, LuFlaskConical, LuNetwork, LuSearch } from "react-icons/lu";
import type { Project } from "../services/projects";

export const stages = [
  { name: "Research", agent: "Research Agent", Icon: LuSearch, detail: "Collects requirements and identifies constraints for the project." },
  { name: "Architecture", agent: "Architect Agent", Icon: LuNetwork, detail: "Plans the application structure, components and connections." },
  { name: "Coding", agent: "Coding Agent", Icon: LuBraces, detail: "Turns the research and architecture into project files." },
  { name: "Testing", agent: "Testing Agent", Icon: LuFlaskConical, detail: "Drafts a test plan based on the generated code." },
  { name: "Documentation", agent: "Documentation Agent", Icon: LuFileText, detail: "Explains how to set up, use and maintain the project." },
] as const;

export const providers = new Map([
  ["GEMINI", "Gemini"],
  ["GROQ", "Groq"],
  ["OPENROUTER", "OpenRouter"],
]);

export function stageState(project: Project | undefined, name: string) {
  // The first two agents run concurrently and can finish in either order.
  if (project?.status === "Completed" || project?.checkpoint_steps?.includes(name)) return "Completed";
  const step = project?.workflow_step;
  const current = step === name || (step === "Research + Architecture" && (name === "Research" || name === "Architecture"));
  if (current && (project?.status === "Running" || project?.status === "Failed")) return project.status;
  return "Waiting";
}
