import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { checkGithub } from "./github.mjs";
import { checkPublishing } from "./publishing.mjs";
import { checkConsole } from "./console.mjs";
import { checkValidation } from "./validation.mjs";
import { checkProjectAI } from "./project-ai.mjs";

async function checkIsolation(page, preview) {
  const frame = page.locator('iframe[title="Live preview"]');
  assert.equal(await frame.getAttribute("sandbox"), "allow-scripts");
  const body = preview.locator("body");
  // The frame has its own temporary storage. Neither reads nor writes may
  // cross the boundary to the signed-in account.
  const key = "studio-isolation-probe";
  await page.evaluate((key) => {
    localStorage.setItem(key, "account");
    sessionStorage.setItem(key, "session");
  }, key);
  const isolated = await body.evaluate((_, key) => {
    if (localStorage.getItem("token") !== null ||
        localStorage.getItem(key) !== null || sessionStorage.getItem(key) !== null) return false;
    localStorage.setItem(key, "preview");
    sessionStorage.setItem(key, "temporary");
    try {
      parent.localStorage.getItem(key);
      return false;
    } catch (error) {
      return error.name === "SecurityError" &&
        localStorage.getItem(key) === "preview" && sessionStorage.getItem(key) === "temporary";
    }
  }, key);
  const original = await page.evaluate((key) => {
    const values = [localStorage.getItem(key), sessionStorage.getItem(key)];
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
    return values;
  }, key);
  assert.ok(isolated, "The preview must not have access to account storage");
  assert.deepEqual(original, ["account", "session"]);
  // CORS alone can block reads while still sending the request.
  const probe = new URL("/studio-network-probe", page.url()).href;
  let sent = false;
  const intercept = (route) => {
    sent = true;
    return route.abort();
  };
  await page.route(probe, intercept);
  const blocked = await body.evaluate(async (_, url) => {
    try {
      await fetch(url);
      return false;
    } catch {
      return true;
    }
  }, probe);
  await page.unroute(probe, intercept);
  assert.ok(blocked && !sent, "The preview must prevent network requests");
}

async function checkGamePreview(page, preview, { button, check, show }) {
  // Recreate a previously generated project without changing the saved calendar.
  const id = new URL(page.url()).searchParams.get("project");
  const routeURL = new URL("/api/studio/" + id, page.url()).href;
  const html = {
    path: "frontend/index.html",
    content: `<!DOCTYPE html><html><head>
      <script src="https://cdn.tailwindcss.com"></script>
      <script>tailwind.config = { darkMode: "class" }</script>
      <script src="https://untrusted.invalid/extra.js"></script>
      </head><body><div id="root"></div>
      <script type="module" src="/src/main.jsx"></script></body></html>`,
  };
  const files = [
    html,
    {
      path: "frontend/src/main.jsx",
      content: `import { createRoot } from "react-dom/client";
        import App from "./App.jsx";
        createRoot(document.getElementById("root")).render(<App />);`,
    },
    {
      path: "frontend/src/App.jsx",
      content: `import { useState } from "react";
        export default function App() {
          const [dark, setDark] = useState(() =>
            JSON.parse(localStorage.getItem("tictactoe_theme") ?? "true"));
          const [move, setMove] = useState(() => sessionStorage.getItem("move"));
          function play() {
            localStorage.setItem("tictactoe_theme", JSON.stringify(!dark));
            sessionStorage.setItem("move", "X");
            setDark(!dark);
            setMove("X");
          }
          return <main className="grid grid-cols-3 gap-2">
            <button className={move ? "rounded-lg opacity-75" : "rounded-none"} onClick={play}>
              {dark ? "Dark" : "Light"} {move || "empty"}
            </button>
          </main>;
        }`,
    },
  ];
  const snapshot = (route) => route.fulfill({
    json: { title: "Tic Tac Toe", files, revision: 1, source_id: 1, latest_id: 1 },
  });
  const external = [];
  const record = (request) => {
    if (request.url().startsWith("https://")) external.push(request.url());
  };
  await page.route(routeURL, snapshot);
  page.on("request", record);
  try {
    await page.reload();
    const initial = preview.getByRole("button", { name: "Dark empty" });
    await initial.click();
    const played = preview.getByRole("button", { name: "Light X" });
    await played.waitFor();
    assert.equal(await played.evaluate((el) => getComputedStyle(el).opacity), "0.75");
    assert.deepEqual(await played.evaluate(() => [
      localStorage.getItem("tictactoe_theme"), sessionStorage.getItem("move"),
    ]), ["false", "X"]);
    const board = preview.locator("main");
    assert.equal(await board.evaluate((el) => getComputedStyle(el).display), "grid");
    assert.equal(await board.evaluate((el) =>
      getComputedStyle(el).gridTemplateColumns.split(" ").length), 3);
    await show("studio-game");
    await button("Refresh preview").click();
    await initial.waitFor();
    assert.deepEqual(external, [], "Remote scripts must not be fetched");
    await check("offline Tailwind, React game interaction and temporary storage reset");

    html.content = '<script src="./missing.js"></script>';
    await page.reload();
    await page.locator(".live-problem").filter({ hasText: "missing.js" }).waitFor();
    await check("missing local script still reported");
  } finally {
    page.off("request", record);
    await page.unroute(routeURL, snapshot);
  }
}

export async function checkStudio(page, { button, check, show }) {
  const preview = page.frameLocator('iframe[title="Live preview"]');
  const heading = (name) => preview.getByRole("heading", { name, exact: true });
  const editor = page.locator('.cm-content[contenteditable="true"]');
  await button("Open studio").click();
  await page.waitForURL("**/dashboard?view=studio&project=*");
  const title = heading("Team calendar");
  await title.waitFor();
  assert.equal(
    await title.evaluate((el) => getComputedStyle(el).color),
    "rgb(22, 95, 68)",
  );
  await preview.getByRole("button", { name: "Meetings: 0" }).click();
  await preview.getByRole("button", { name: "Meetings: 1" }).waitFor();
  await checkIsolation(page, preview);
  await check("interactive React preview, imported CSS and browser isolation");
  await show("studio");

  const split = page.getByRole("separator", { name: "Resize editor and preview" });
  await split.press("ArrowRight");
  await page.waitForFunction(() => Number(document.querySelector(".split-handle").ariaValueNow) > 50);
  await split.press("Enter");
  await page.waitForFunction(() => document.querySelector(".split-handle").ariaValueNow === "50");
  await page.setViewportSize({ width: 901, height: 900 });
  await split.press("Home");
  await check("minimum split width at tablet breakpoint");
  const bounds = await split.evaluate(el => {
    const left = el.previousElementSibling.clientWidth;
    const right = el.nextElementSibling.clientWidth;
    return {left, right, percent: Number(el.ariaValueNow)};
  });
  assert.ok(bounds.left >= 288 && bounds.right >= 283);
  assert.ok(Math.abs(bounds.percent - 100 * bounds.left / (bounds.left + bounds.right)) < 1);
  await split.press("Enter");
  await page.setViewportSize({ width: 1440, height: 930 });
  await button("README.md").click();
  await editor.filter({ hasText: "# Team calendar" }).waitFor();
  await page.getByLabel("Find a file").fill("App.jsx");
  assert.ok(await button("Delete file").isDisabled());
  assert.ok(await button("Rename file").isDisabled());
  await button("Clear file search").click();
  await button("Close tab README.md").click();
  await button("README.md").click();
  await check("file search, tab restore and keyboard resizing");
  const path = page.getByRole("dialog").getByLabel("File path");
  await button("New file").click();
  await path.fill("notes.md");
  await button("Create file").click();
  await button("notes.md").click();
  await button("Rename file").click();
  await path.fill("plan.md");
  await button("Rename").click();
  await button("plan.md").click();
  await button("Delete file").click();
  await button("plan.md").waitFor({ state: "detached" });
  await button("App.jsx").click();
  await editor.filter({ hasText: "useState" }).waitFor();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    'import React from "react";\nexport default function App() { return <h1>Draft meeting</h1>; }',
  );
  await heading("Draft meeting").waitFor();
  await check("file explorer and unsaved live edits");
  await page
    .getByLabel("AI edit instructions")
    .fill("STUDIO_DEMO Rename the draft to Weekly meeting");
  await button("Suggest edit").click();
  await button("Apply changes").waitFor();
  await button("Discard").waitFor();
  assert.ok(
    await heading("Draft meeting").isVisible(),
    "AI must wait for approval",
  );
  await show("studio-review");
  await button("Apply changes").click();
  await heading("Weekly meeting").waitFor();
  await button("Undo").click();
  await heading("Draft meeting").waitFor();
  await button("Redo").click();
  await heading("Weekly meeting").waitFor();
  assert.ok(await button("Download ZIP").isDisabled());
  await page.keyboard.press("ControlOrMeta+s");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button("Download ZIP").click(),
  ]);
  assert.equal(await file.failure(), null);
  const zip = await readFile(await file.path());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  for (const name of [
    "frontend/src/App.jsx",
    "frontend/src/schedule.css",
    "backend/main.py",
    "README.md",
  ]) {
    assert.ok(zip.includes(name), "Missing from archive: " + name);
  }
  assert.ok(!zip.includes("plan.md") && !zip.includes("notes.md"));
  await page.reload();
  await heading("Weekly meeting").waitFor();
  await button("App.jsx").click();
  await editor.filter({ hasText: "Weekly meeting" }).waitFor();
  await check("AI review, save, source ZIP and persistence after reload");

  await button("Load generated files").click();
  await heading("Team calendar").waitFor();
  await page.getByText("Unsaved changes", { exact: true }).waitFor();
  await page.reload();
  await heading("Weekly meeting").waitFor();
  await check("reimport leaves the saved working copy intact until save");
  await checkGithub(page, { button, check, show });
  await checkPublishing(page, { button, check, show, heading, editor });

  const viewport = page.viewportSize();
  await page.emulateMedia({ colorScheme: "dark" });
  await button("Mobile").click();
  assert.equal(await heading("Weekly meeting").evaluate(() => window.innerWidth), 390);
  await button("Fit").click();
  await show("studio-dark");
  await page.setViewportSize({ width: 320, height: 700 });
  for (const name of ["Files", "Code", "Preview"]) {
    await button(name).click();
    if (name === "Files") await button("App.jsx").waitFor();
    if (name === "Code") await editor.waitFor();
    if (name === "Preview") await heading("Weekly meeting").waitFor();
    await check("studio " + name + " at 320px");
    await show("studio-mobile-" + name.toLowerCase());
  }
  await page.setViewportSize(viewport);
  await page.emulateMedia({ colorScheme: "light" });
  await checkGamePreview(page, preview, { button, check, show });
  await checkConsole(page, preview, { button, check, show });
  await checkValidation(page, preview, { button, check, show });
  await checkProjectAI(page, preview, { button, check, show });
  await button("Back to projects").click();
  await button("Run again").waitFor();
}
