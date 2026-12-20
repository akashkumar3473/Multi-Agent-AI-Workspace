// Keep GitHub credentials outside the workspace API and its session interceptors.
export type SourceFile = { path: string; content: string };
interface Repository {
  id: number;
  full_name: string;
  default_branch: string;
  private: boolean;
  owner: { login: string; type: string };
  archived: boolean;
  disabled: boolean;
}

interface Branch {
  commit: { sha: string; commit: { tree: { sha: string } } };
}

type TreeEntry = { path: string; type: string; mode?: string };
type Tree = { truncated: boolean; tree: TreeEntry[] };
type GitRef = { ref: string; object: { sha: string } };

export interface PushPlan {
  repository: Repository;
  branch: string;
  parent: string;
  baseTree: string;
  files: (SourceFile & { mode: string; exists: boolean })[];
  message: string;
}

class GitHubError extends Error {}

export function githubError(error: unknown) {
  return error instanceof GitHubError
    ? error.message
    : "Could not reach GitHub. Check your connection and try again.";
}

const privatePath = /(^|\/)(?:\.git(?:hub)?|node_modules|\.env(?:rc|\..*)?|\.aws|\.ssh|\.kube|\.netrc|\.npmrc|\.pypirc|\.git-credentials|id_(?:rsa|ed25519|dsa|ecdsa).*|credentials(?:\..+)?|secrets?(?:\..+)?|.*service[-_]?account.*\.json|.*\.(?:pem|key|p12|pfx|jks|db|sqlite3?))(?:\/|$)/i;
const secret = /-----BEGIN [A-Z ]*PRIVATE KEY-----|github_pat_[a-z0-9_]{10,}|gh[pousr]_[a-z0-9]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[a-z0-9_-]{30,}|(?:sk-|gsk_)[a-z0-9_-]{20,}|:\/\/[^\s/:]+:[^\s/@]+@|(?:api[_-]?key|password|secret|access[_-]?token)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i;

export function blockedFiles(files: SourceFile[]) {
  return files.filter(file => privatePath.test(file.path) || secret.test(file.content) || secret.test(file.path));
}

function repositoryName(value: string) {
  const name = value.trim().replace(/^https:\/\/github\.com\//i, "").replace(/\/$/, "").replace(/\.git$/i, "");
  if (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(name) || /\/\.{1,2}$/.test(name)) {
    throw new GitHubError("Enter a GitHub repository URL or an owner/repository name.");
  }
  return name;
}

// Never follow redirects or display an upstream response body. A failed POST
// may already have succeeded, so no write is retried automatically.
function client(token: string, signal: AbortSignal) {
  return async function request<T>(path: string, body?: object): Promise<T> {
    const response = await fetch("https://api.github.com" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    });
    if (response.ok) return response.json() as Promise<T>;
    if (response.status === 401) throw new GitHubError("GitHub rejected the token. Check whether it has expired.");
    if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0") {
      throw new GitHubError("GitHub’s request limit was reached. Wait before trying again.");
    }
    if (response.status === 403) {
      throw new GitHubError("Check that this token has Contents read and write access to the repository.");
    }
    if (response.status === 404 || response.status === 409) {
      throw new GitHubError("Check the repository name and token access. An empty repository needs an initial commit, such as a README.");
    }
    if (response.status === 422) {
      throw new GitHubError("GitHub rejected the upload. Review branch rules and check the files for sensitive information.");
    }
    throw new GitHubError("GitHub couldn’t complete this request. Try again later.");
  };
}

function validateTarget(repository: Repository, name: string, login: string) {
  if (!repository.id || repository.full_name?.toLowerCase() !== name.toLowerCase() ||
      repository.owner?.type !== "User" || repository.owner.login.toLowerCase() !== login.toLowerCase()) {
    throw new GitHubError("Choose a personal repository owned by the account that issued this token.");
  }
  if (repository.archived || repository.disabled || typeof repository.private !== "boolean") {
    throw new GitHubError("Choose an active public or private repository.");
  }
  if (!repository.default_branch) throw new GitHubError("Add a README on GitHub to initialize this repository.");
}

function sha(value: string | undefined) {
  if (!value || !/^[a-f0-9]{40}$/i.test(value)) throw new GitHubError("GitHub did not return a valid commit or tree.");
  return value;
}

export async function reviewPush(
  target: string, token: string, files: SourceFile[], revision: number, signal: AbortSignal,
): Promise<PushPlan> {
  const name = repositoryName(target);
  if (!/^github_pat_[a-z0-9_]+$/i.test(token)) throw new GitHubError("Use a fine-grained personal access token.");
  if (!files.length || blockedFiles(files).length || files.some(file => file.content.includes(token))) {
    throw new GitHubError("Check the file list and remove sensitive content before publishing.");
  }
  const request = client(token, signal);
  const path = "/repos/" + name;
  const user = await request<{ login: string }>("/user");
  const repository = await request<Repository>(path);
  validateTarget(repository, name, user.login);
  const base = await request<Branch>(path + "/branches/" + encodeURIComponent(repository.default_branch));
  const parent = sha(base.commit?.sha);
  const baseTree = sha(base.commit?.commit?.tree?.sha);
  const tree = await request<Tree>(path + "/git/trees/" + baseTree + "?recursive=1");
  if (tree.truncated !== false || !Array.isArray(tree.tree)) {
    throw new GitHubError("The repository is too large to review safely. Choose a smaller repository.");
  }
  // A new branch inherits the default branch's workflows. Never copy those
  // into a push that could run paid automation or expose generated code.
  if (tree.tree.some(item => /^\.github\/workflows(\/|$)/i.test(item.path))) {
    throw new GitHubError("This repository contains GitHub Actions workflows. Choose a repository without workflows to avoid running automation.");
  }
  const existing = new Map(tree.tree.map(item => [item.path, item]));
  const changes = files.map(file => {
    const item = existing.get(file.path);
    const segments = file.path.split("/");
    while (segments.length > 1) {
      segments.pop();
      const directory = existing.get(segments.join("/"));
      if (directory && directory.type !== "tree") throw new GitHubError("A file on GitHub conflicts with a project folder. Rename the folder first.");
    }
    if (item && (item.type !== "blob" || item.mode === "120000")) {
      throw new GitHubError("A project path conflicts with a GitHub folder or link. Rename the file first.");
    }
    return { ...file, mode: item?.mode === "100755" ? "100755" : "100644", exists: !!item };
  });
  const suffix = crypto.randomUUID().slice(0, 12);
  return {
    repository,
    parent,
    baseTree,
    branch: "codeforge/" + (revision ? "v" + revision : "generated") + "-" + suffix,
    message: revision ? "Publish Studio version " + revision : "Publish generated Studio files",
    files: changes,
  };
}

export async function pushBranch(plan: PushPlan, token: string, signal: AbortSignal) {
  const request = client(token, signal);
  const { repository, branch, parent, baseTree, message } = plan;
  const path = "/repos/" + repository.full_name;
  const current = await request<Repository>(path);
  validateTarget(current, repository.full_name, repository.owner.login);
  if (repository.id !== current.id || repository.private !== current.private || current.default_branch !== repository.default_branch) {
    throw new GitHubError("The repository or its visibility changed. Review the destination again.");
  }
  const tree = await request<{ sha: string }>(path + "/git/trees", {
    base_tree: baseTree,
    tree: plan.files.map(({ path, mode, content }) => ({ path, mode, type: "blob", content })),
  });
  const commit = await request<{ sha: string }>(path + "/git/commits", {
    message, tree: sha(tree.sha), parents: [parent],
  });
  const ref = "refs/heads/" + branch;
  const created = await request<GitRef>(path + "/git/refs", { ref, sha: sha(commit.sha) });
  if (created.ref !== ref || created.object?.sha !== commit.sha) {
    throw new GitHubError("GitHub did not confirm the new branch. Check your repository before trying again.");
  }
  return "https://github.com/" + repository.full_name + "/tree/" + branch;
}
