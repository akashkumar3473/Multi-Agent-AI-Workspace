import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function checkIsolation(page, preview) {
  const frame = page.locator('iframe[title="Live preview"]');
  assert.equal(await frame.getAttribute("sandbox"), "allow-scripts");
  const body = preview.locator("body");
  const isolated = await body.evaluate(() => {
    try {
      localStorage.getItem("probe");
      return false;
    } catch (error) {
      return error.name === "SecurityError";
    }
  });
  assert.ok(isolated, "The preview must not have access to account storage");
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

  await button("README.md").click();
  await editor.filter({ hasText: "# Team calendar" }).waitFor();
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
  await button("Back to projects").click();
  await button("Run again").waitFor();
}
