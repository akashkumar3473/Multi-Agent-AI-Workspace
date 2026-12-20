import assert from "node:assert/strict";

export async function checkPublishing(page, { button, check, show, heading, editor }) {
  const viewport = page.viewportSize();
  const origin = new URL(page.url()).origin;
  const visitor = await page.context().browser().newPage();
  visitor.setDefaultTimeout(12000);
  const requests = [];
  await visitor.route("**/*", route => {
    const request = route.request();
    const target = new URL(request.url());
    requests.push({ target, auth: request.headers().authorization });
    return target.origin === origin ? route.continue() : route.abort();
  });
  const publicFrame = visitor.frameLocator('iframe[title="Published project"]');
  const visit = async (link, title) => {
    await visitor.goto(link);
    await publicFrame.getByRole("heading", { name: title, exact: true }).waitFor();
    assert.equal(await visitor.locator("iframe").getAttribute("sandbox"), "allow-scripts");
  };
  const close = () => button("Close dialog").click();
  try {
    await button("Deploy").click();
    await button("Deploy site").click();
    const input = page.getByLabel("Site link");
    const link = await input.inputValue();
    assert.equal(new URL(link).origin, origin);
    assert.match(new URL(link).search, /^\?site=[\w-]{32}$/);
    assert.equal(await page.getByRole("link", { name: "Open site" }).getAttribute("href"), link);
    await show("deployed");
    await close();

    const response = visitor.waitForResponse(res => res.url().includes("/api/sites/"));
    await visit(link, "Weekly meeting");
    const bundle = await (await response).json();
    assert.deepEqual(bundle.modules.map(m => m.path), ["frontend/src/App.jsx"]);
    assert.ok(!Object.hasOwn(bundle, "files"));
    await check("sandboxed, frontend-only project in a signed-out browser");

    await editor.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText('export default function App() { return <h1>Planning session</h1>; }');
    await heading("Planning session").waitFor();
    await button("Deploy").click();
    await button("Update site").waitFor();
    assert.ok(await button("Update site").isDisabled());
    assert.ok(await button("Unpublish").isEnabled());
    await close();
    await button("Save all").click();
    await page.getByText("All changes saved", { exact: true }).waitFor();
    await visit(link, "Weekly meeting");
    await button("Deploy").click();
    await button("Update site").click();
    await page.getByText("Site updated. The link is unchanged.").waitFor();
    assert.equal(await input.inputValue(), link);
    await visit(link, "Planning session");
    await close();
    await check("save stays private and explicit updates keep the same site link");

    await button("Version history").click();
    await button("Current version 2").waitFor();
    await button("Review version 0").waitFor();
    await show("versions");
    await button("Review version 1").click();
    const changes = page.getByRole("dialog").locator("details");
    await changes.locator("summary").filter({ hasText: "frontend/src/App.jsx" }).click();
    assert.match(await changes.innerText(), /Planning session/);
    assert.match(await changes.innerText(), /Weekly meeting/);
    await show("restore");
    await button("Restore version").click();
    await heading("Weekly meeting").waitFor();
    await page.reload();
    await heading("Weekly meeting").waitFor();
    await visit(link, "Planning session");
    await page.setViewportSize({ width: 320, height: 700 });
    await button("Version history").click();
    await button("Current version 3").waitFor();
    await button("Review version 2").waitFor();
    await check("review, restore as a new version and mobile history");
    await close();
    await button("GitHub").click();
    await page.getByLabel("GitHub token").waitFor();
    await check("GitHub dialog at 320px");
    await close();
    await button("Deploy").click();
    await button("Unpublish").waitFor();
    await check("deployment at 320px");
    await show("deploy-mobile");
    await button("Unpublish").click();
    await button("Deploy site").waitFor();
    await close();
    await visitor.goto(link);
    await visitor.getByText(/invalid or the site was unpublished/).waitFor();
    assert.ok(requests.every(({ target, auth }) =>
      target.origin === origin && !auth && (!target.pathname.startsWith("/api/") ||
        target.pathname.startsWith("/api/sites/"))));
    await check("revoked site is unavailable and guests never need workspace access");
  } finally {
    await visitor.close();
    await page.setViewportSize(viewport);
  }
}
