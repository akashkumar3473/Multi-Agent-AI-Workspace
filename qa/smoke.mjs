import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { checkVoice } from "./voice.mjs";
import { checkStudio } from "./studio.mjs";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const app = "http://127.0.0.1:" + process.argv[2];
const page = await browser.newPage({
  viewport: { width: 1440, height: 930 },
  colorScheme: "light",
});
page.setDefaultTimeout(18000);
// Never exercise a remote deployment, even if a custom API URL was baked in.
await page.route("**/*", (route) => {
  const target = new URL(route.request().url());
  return target.origin === app ? route.continue() : route.abort();
});
const button = (name) => page.getByRole("button", { name, exact: true });
const createProject = async (title, description) => {
  await button("New project").click();
  await page.getByRole("textbox", { name: "Project title", exact: true }).fill(title);
  await page.getByRole("textbox", { name: "Description", exact: true }).fill(description);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create project" })
    .click();
  await button("Run workflow").waitFor();
};
const show = async (name) => {
  if (process.env.CAPTURE_UI)
    await page.screenshot({
      path: process.env.CAPTURE_UI + "/ui-" + name + ".png",
    });
};
let errors = [],
  requests = [];
page.on("console", (m) => {
  // The isolated studio preview must reject this specific same-server request.
  if (
    m.text().includes("/studio-network-probe") &&
    /content security policy/i.test(m.text())
  ) return;
  if (["error", "warning"].includes(m.type()))
    errors.push(m.text().slice(0, 100));
});
page.on("pageerror", (m) => errors.push(m.message));
page.on("request", (r) => requests.push(new URL(r.url()).pathname));
page.on("dialog", (d) => d.accept());
const go = async (name) => {
  if (page.viewportSize().width < 821) await button("Open menu").click();
  await page.getByRole("link", { name, exact: true }).click();
};
const check = async (stage) => {
  await page.waitForTimeout(200);
  const widths = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "html, main, dialog[open],.dashboard-inner,.chat-main",
      ),
    ].map((e) => [e.tagName, e.scrollWidth, e.clientWidth]),
  );
  assert.ok(
    widths.every(([, a, b]) => a <= b + 1),
    stage + JSON.stringify(widths),
  );
  console.log("Verified " + stage);
};
try {
  await page.goto(app);
  await button("Sign in").waitFor();
  await show("login");
  await check("sign-in");
  await button("Create account").click();
  await page.getByLabel("Full name").fill("Test Owner");
  await page.getByLabel("Email address").fill("local@example.org");
  const password = randomBytes(18).toString("hex");
  await page.locator("#password").fill(password);
  await button("Create account").click();
  await page.getByText(/Account created/).waitFor();
  await page.locator("#password").fill(password);
  await page.locator("#password").press("Enter");
  await page.getByText("Start your first project").waitFor();
  const usage = page.getByRole("region", { name: "Daily AI requests" });
  await usage.getByText("26 of 26 AI requests left").waitFor();
  await check("registration and login");
  await show("empty");
  await checkVoice(page, { button, check, show });
  await createProject(
    "Team calendar",
    "Build a shared calendar for a distributed team with multiple time zones.",
  );
  await button("Run workflow").dblclick();
  await button("Run again").waitFor();
  await usage.getByText("21 of 26 AI requests left").waitFor();
  assert.equal(
    requests.filter((i) => i.startsWith("/api/workflow/run/")).length,
    1,
  );
  await check("project and workflow");
  await show("projects");
  await checkStudio(page, { button, check, show });
  await usage.getByText("20 of 26 AI requests left").waitFor();
  await button("Details").click();
  await page.locator("details").first().waitFor();
  assert.equal(await page.locator("details").count(), 5);
  await page.getByLabel("Project question").fill("What should we test?");
  await button("Ask AI").click();
  await page.locator(".assistant .markdown").waitFor();
  for (const label of ["Export ZIP", "Report PDF"]) {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button(label).click(),
    ]);
    assert.equal(await file.failure(), null);
  }
  await check("assistant, outputs and both downloads");
  await page.keyboard.press("Escape");
  await button("Outputs").click();
  await page.locator("details").first().waitFor();
  await show("outputs");
  await check("outputs");
  await go("Analytics");
  await page.getByRole("img", { name: "Project status breakdown" }).waitFor();
  await show("analytics");
  await check("analytics");
  await go("AI workspace");
  const composer = page.getByLabel("Message CodeForge AI");
  await page
    .getByLabel("Active project")
    .selectOption({ label: "Team calendar" });
  await composer.fill("Plan our launch");
  await composer.press("Enter");
  await page.locator(".chat-reply").waitFor();
  await show("chat");
  await check("new chat, send, title");
  await button("New chat").click();
  await page.getByText("What are you working on?").waitFor();
  await button("Calendar launch").click();
  await page.locator(".chat-reply").waitFor();
  for (const [width, height] of [
    [768, 1024],
    [390, 844],
    [320, 700],
  ]) {
    await page.setViewportSize({ width, height });
    if (width === 390) await page.emulateMedia({ colorScheme: "dark" });
    await check("chat " + width);
    await show("chat-" + width);
    await go("Projects");
    await button("Run again").waitFor();
    await check("projects " + width);
    await show("projects-" + width);
    await button("Details").click();
    await page.locator("details").first().waitFor();
    await check("project details " + width);
    await page.keyboard.press("Escape");
    await go("Analytics");
    await page.getByRole("img", { name: "Project status breakdown" }).waitFor();
    await check("analytics " + width);
    await go("AI workspace");
    await button("Open menu").click();
    await button("Calendar launch").click();
    await page.locator(".chat-reply").waitFor();
  }
  await page.setViewportSize({ width: 1440, height: 930 });
  assert.ok(!requests.includes("/image.png"));
  assert.deepEqual(errors, []);
  console.log("No application console errors/warnings on normal path");
  await composer.fill("FAIL_DEMO");
  await button("Send message").click();
  await page.getByText(/draft is still here/).waitFor();
  assert.equal(await composer.inputValue(), "FAIL_DEMO");
  await button("Delete chat Calendar launch").click();
  await button("Delete chat New Chat").click();
  await page.getByText("No conversations yet").waitFor();
  await go("Projects");
  // A rejected rerun must explain the configuration problem without leaking upstream data.
  await page.route(
    "**/api/workflow/run/*",
    (route) => route.fulfill({
      status: 503,
      json: { code: "ai_not_configured", detail: "private provider detail" },
    }),
    { times: 1 },
  );
  await button("Run again").click();
  await page.getByRole("status").filter({ hasText: "AI is not set up" }).waitFor();
  assert.equal(await page.getByText(/private provider detail/).count(), 0);
  await button("Run again").click();
  await page.getByRole("status").filter({ hasText: "Team calendar completed" }).waitFor();
  await check("workflow setup error and retry");
  await button("Delete Team calendar").click();
  await page.getByText("Start your first project").waitFor();
  // Research fails once. Architecture completes and must survive a reload and resume.
  await createProject("RESUME_DEMO", "Save work from the parallel opening phase.");
  await button("Run workflow").click();
  await button("Resume workflow").waitFor();
  await page.getByText("1 of 5 steps saved · Resume at Research").waitFor();
  const stageStates = () =>
    page.locator(".pipeline li small").allTextContents();
  assert.deepEqual(await stageStates(), [
    "Failed", "Completed", "Waiting", "Waiting", "Waiting",
  ]);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  await button("Resume workflow").waitFor();
  await check("saved workflow after reload");
  const progress = page.getByRole("progressbar", { name: "Completed workflow steps" });
  assert.equal(await progress.getAttribute("value"), "1");
  await show("saved-progress");
  await button("Resume workflow").click();
  await button("Run again").waitFor();
  assert.deepEqual(await stageStates(), Array(5).fill("Completed"));
  await page.getByText("Resuming RESUME_DEMO at Research…").waitFor();
  await check("resume from failed research with saved architecture");
  await button("Delete RESUME_DEMO").click();
  await page.getByText("Start your first project").waitFor();
  await usage.getByText("6 of 26 AI requests left").waitFor();
  await createProject("RETRY_DEMO", "Recover from a temporary failure.");
  await button("Run workflow").click();
  await page.locator(".pipeline").getByText("Retry 1 of 3 scheduled").waitFor();
  assert.equal(await progress.getAttribute("value"), "2");
  await check("retry in progress on mobile");
  await show("retry");
  await button("Run again").waitFor();
  await usage.getByText("0 of 26 AI requests left").waitFor();
  assert.equal(await progress.getAttribute("value"), "5");
  assert.equal(await button("Run again").isDisabled(), true);
  await page.getByText("Gemini · 1 retry", { exact: true }).waitFor();
  await check("account quota exhausted");
  await page.setViewportSize({ width: 1440, height: 930 });
  await show("quota");
  await page.reload();
  await page.locator("#quota-warning").waitFor();
  assert.equal(await button("Run again").isDisabled(), true);
  await button("Delete RETRY_DEMO").click();
  await page.getByText("Start your first project").waitFor();
  await page.evaluate(() => localStorage.setItem("token", "expired"));
  await page.reload();
  await page.getByText(/session expired/).waitFor();
  console.log("Expected HTTP 503 and 401 only", errors);
  assert.ok(errors.every((e) => e.includes("503") || e.includes("401")));
  await page.setViewportSize({ width: 390, height: 844 });
  await check("expired session, deletion and error handling");
  console.log("PASS");
} catch (e) {
  console.error(errors);
  await show("error");
  throw e;
} finally {
  await browser.close();
}
