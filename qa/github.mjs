import assert from "node:assert/strict";

export async function checkGithub(page, { button, check, show }) {
  const pattern = "https://api.github.com/**";
  const token = "github_pat_fake_for_local_test";
  const repo = "/repos/alice/demo";
  const metadata = {
    id: 42, full_name: "alice/demo", owner: { login: "alice", type: "User" },
    default_branch: "main", private: false, archived: false, disabled: false,
  };
  const [parent, base, tree, commit] = ["a", "b", "c", "d"].map(c => c.repeat(40));
  const files = [{ path: "README.md", type: "blob" }, { path: "keep.txt", type: "blob" }];
  const requests = [];
  const respond = route => {
    const request = route.request();
    const target = new URL(request.url());
    const headers = {
      "access-control-allow-origin": new URL(page.url()).origin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "authorization, accept, content-type",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const key = request.method() + " " + target.pathname + target.search;
    const body = request.postDataJSON();
    requests.push({ key, body, authorized: request.headers().authorization === "Bearer " + token });
    const responses = {
      "GET /user": { login: "alice" },
      ["GET " + repo]: metadata,
      ["GET " + repo + "/branches/main"]: { commit: { sha: parent, commit: { tree: { sha: base } } } },
      ["GET " + repo + "/git/trees/" + base + "?recursive=1"]: { truncated: false, tree: files },
      ["POST " + repo + "/git/trees"]: { sha: tree },
      ["POST " + repo + "/git/commits"]: { sha: commit },
      ["POST " + repo + "/git/refs"]: { ref: body?.ref, object: { sha: commit } },
    };
    return route.fulfill({ headers, json: responses[key] ?? {} });
  };
  await page.route(pattern, respond);
  try {
    const dialog = page.getByRole("dialog");
    const password = dialog.getByLabel("GitHub token");
    const review = async () => {
      assert.equal(await password.inputValue(), "");
      await password.fill(token);
      await button("Review push").click();
    };
    await button("GitHub").click();
    assert.equal(await password.getAttribute("type"), "password");
    const field = dialog.getByLabel("GitHub repository");
    await field.fill("https://example.invalid/alice/demo");
    await review();
    await dialog.getByText(/Enter a GitHub repository/).waitFor();
    assert.equal(requests.length, 0);
    await field.fill("https://github.com/alice/demo.git");
    files.push({ path: ".github/workflows/build.yml", type: "blob" });
    await review();
    await dialog.getByText(/contains GitHub Actions workflows/).waitFor();
    files.pop();

    metadata.private = true;
    await review();
    await dialog.getByText(/Private repository/).waitFor();
    metadata.private = false;
    await button("Push to new branch").click();
    await dialog.getByText(/visibility changed/).waitFor();
    assert.ok(requests.every(({ key }) => key.startsWith("GET ")));

    await review();
    await dialog.getByText(/Public repository/).waitFor();
    const filesList = dialog.getByRole("list", { name: "Files to publish" });
    await filesList.getByText("Replace").waitFor();
    assert.equal(await filesList.getByText("New", { exact: true }).count(), 3);
    assert.ok(requests.every(({ key }) => key.startsWith("GET ")));
    await show("studio-github");
    await button("Push to new branch").click();
    const link = dialog.getByRole("link", { name: "View branch" });
    await link.waitFor();
    const writes = requests.filter(({ key }) => !key.startsWith("GET "));
    assert.deepEqual(writes.map(r => r.key), ["trees", "commits", "refs"].map(s => "POST " + repo + "/git/" + s));
    const [upload, snapshot, branch] = writes.map(r => r.body);
    assert.equal(upload.base_tree, base);
    assert.deepEqual(upload.tree.map(file => file.path).sort(), [
      "README.md", "backend/main.py", "frontend/src/App.jsx", "frontend/src/schedule.css",
    ]);
    assert.match(upload.tree.find(f => f.path.endsWith("App.jsx")).content, /Weekly meeting/);
    assert.equal(snapshot.tree, tree);
    assert.deepEqual(snapshot.parents, [parent]);
    assert.equal(branch.sha, commit);
    assert.match(branch.ref, /^refs\/heads\/codeforge\/v1-[\da-f-]+$/);
    assert.equal(await link.getAttribute("href"), "https://github.com/alice/demo/tree/" + branch.ref.slice(11));
    assert.ok(requests.every(r => r.authorized));
    assert.ok(!JSON.stringify(requests).includes(token));
    assert.ok(await page.evaluate(key => !JSON.stringify([localStorage, sessionStorage]).includes(key), token));
    await button("Close dialog").click();
    await check("mock GitHub push on a fresh branch with visibility and workflow checks");
  } finally {
    await page.unroute(pattern, respond);
  }
}
