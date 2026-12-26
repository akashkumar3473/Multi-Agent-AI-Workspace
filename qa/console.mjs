import assert from "node:assert/strict";

export async function checkConsole(page, preview, { button, check, show }) {
  const id = new URL(page.url()).searchParams.get("project");
  const url = new URL("/api/studio/" + id, page.url()).href;
  const path = "frontend/src/Widget.jsx";
  const widget = { path, content: 'import "./missing-file.js";' };
  const files = [
    { path: "frontend/src/App.jsx", content: 'import Widget from "./Widget"; export default Widget;' },
    widget,
    { path: "backend/server.py", content: "# other file content" },
  ];
  const snapshot = route => route.fulfill({
    json: { title: "Team calendar", revision: 1, files, source_id: 1, latest_id: 1 },
  });
  const log = page.getByRole("log", { name: "Console messages" });
  const fixes = [];
  const record = request => {
    if (request.url() === url + "/fix") fixes.push(request.postDataJSON());
    if (request.url() === url + "/save") fixes.push("unexpected save");
  };
  const viewport = page.viewportSize();
  page.on("request", record);
  await page.route(url, snapshot);
  try {
    await page.reload();
    await log.getByText(/missing-file.js/).waitFor();
    await log.getByRole("button", { name: path }).click();
    await page.getByRole("button", { name: "Switch to " + path, exact: true })
      .and(page.locator('[aria-current="true"]')).waitFor();
    assert.equal(await page.locator(".editor-crumbs").getAttribute("title"), path);
    widget.content = "export default function Widget() { const count = ; }";
    await page.reload();
    await log.getByText(/Line 1/).waitFor();
    await button("Fix with AI").waitFor();
    await check("automatic syntax and nested import diagnostics, open affected file");
    widget.content = `
      const item = { name: 'Agenda', token: 'hidden' };
      item.self = item;
      console.log('Scheduled', item);
      console.info('Calendar open');
      console.warn('Draft only');
      console.warn('Draft only');
      export default function Widget() {
        return <button onClick={() => console.error('STUDIO_FIX_DEMO: event not found')}>Find event</button>;
      }`;
    await page.reload();
    const trigger = preview.getByRole("button", { name: "Find event" });
    await trigger.waitFor();
    await button("Console").click();
    await log.getByText(/Scheduled.*Circular/).waitFor();
    assert.ok(!(await log.innerText()).includes("hidden"));
    await log.getByText("Calendar open").waitFor();
    await log.getByText("×2").waitFor();
    await button("Warnings").click();
    await log.getByText("Draft only").waitFor();
    assert.equal(await log.getByText("Calendar open").count(), 0);
    await button("Warnings").click();
    await button("Clear console").click();
    await log.getByText(/Logs, warnings/).waitFor();
    // The runtime replaces the payload node when rendering the app.
    const currentChannel = await page.locator('iframe[title="Live preview"]').evaluate(frame => {
      const doc = new DOMParser().parseFromString(frame.srcdoc, "text/html");
      return JSON.parse(doc.getElementById("preview-payload").textContent).channel;
    });
    await preview.locator("body").evaluate((_, channel) => {
      const data = { type: "codeforge:console", channel, level: "error", message: "forged" };
      parent.postMessage({...data, path:"backend/server.py"}, "*");
      parent.postMessage({...data, channel:"stale"}, "*");
      parent.postMessage({...data, level:"toString"}, "*");
    }, currentChannel);
    await trigger.click();
    const issue = log.getByText(/STUDIO_FIX_DEMO/);
    await issue.waitFor();
    assert.equal(await log.getByText("forged").count(), 0);
    assert.deepEqual(fixes, []);
    await show("console");
    await check("live log filtering, bounded circular data, redaction and frame validation");
    await button("Fix with AI").click();
    const repaired = preview.getByRole("heading", { name: "Meeting restored" });
    await repaired.waitFor();
    assert.deepEqual(fixes, [{ path, content: widget.content, diagnostic: "STUDIO_FIX_DEMO: event not found" }]);
    await page.getByRole("region", { name: "Suggested changes" }).waitFor();
    assert.ok(await button("Save all").isDisabled());
    await show("fix-review");
    await button("Discard fix").click();
    await trigger.waitFor();
    await trigger.click();
    await issue.waitFor();
    await button("Fix with AI").click();
    await repaired.waitFor();
    await button("Keep fix").click();
    await button("Save all").waitFor();
    assert.ok(await button("Save all").isEnabled());
    await button("Undo").click();
    await trigger.waitFor();
    await button("Redo").click();
    await repaired.waitFor();
    assert.equal(fixes.length, 2);
    await check("free AI fix previews the right file, discard, keep, undo and redo without auto-saving");
    widget.content = 'export default function Widget() { throw new Error("Invalid event"); }';
    await page.reload();
    await log.getByText(/Invalid event/).waitFor();
    await log.getByRole("button", { name: path }).waitFor();
    widget.content = 'Promise.reject(new Error("Request failed")); export default () => <h1>Events</h1>';
    await page.setViewportSize({ width: 320, height: 700 });
    await page.reload();
    await button("Preview").click();
    await log.getByText(/Request failed/).waitFor();
    await button("Fix with AI").waitFor();
    await show("console-mobile");
    await check("automatic React errors and unhandled promise rejection on mobile");
    await button("Clear console").click();
    await button("Refresh preview").click();
    await log.getByText(/Request failed/).waitFor();
    assert.equal(fixes.length, 2);
  } finally {
    await page.setViewportSize(viewport);
    page.off("request", record);
    await page.unroute(url, snapshot);
  }
}
