import assert from "node:assert/strict";

export async function checkLanding(page, { button, check, show, requests }) {
  const desktop = page.viewportSize();
  const header = page.locator("header").first();
  const headerLink = (name) => header.getByRole("link", { name, exact: true }).first();
  const openMenu = button("Open menu");
  const hero = page.getByRole("heading", { level: 1 });
  const demo = page.getByRole("dialog", { name: "CodeForge demo" });
  const authPage = (mode) => (url) => url.pathname === "/" && url.searchParams.get("auth") === mode;

  async function navigate(name, id) {
    if (await openMenu.isVisible()) await openMenu.click();
    const link = headerLink(name);
    assert.equal(await link.getAttribute("href"), "#" + id);
    await link.click();
    await page.waitForFunction((target) => {
      const section = document.getElementById(target);
      if (!section || location.hash !== "#" + target) return false;
      const box = section.getBoundingClientRect();
      return box.top < innerHeight && box.bottom > 0;
    }, id);
  }

  async function watchDemo(name) {
    await button("Watch demo").click();
    await demo.waitFor();
    // Reduced motion starts the example paused and keeps its steps interactive.
    await demo.getByRole("button", { name: "Play", exact: true }).waitFor();
    const heading = demo.getByRole("heading", { level: 2 });
    const firstStep = await heading.innerText();
    await button("Next step").click();
    assert.notEqual(await heading.innerText(), firstStep);
    await check(name);
    await show(name);
    await button("Previous step").click();
    assert.equal(await heading.innerText(), firstStep);
    await button("Close demo").click();
    await demo.waitFor({ state: "hidden" });
  }

  // Keep the carousel and anchor navigation deterministic across viewport sizes.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await hero.waitFor();
  await check("public landing page");
  await show("landing");
  const research = button("Research");
  await research.click();
  await page.getByText("Research Agent", { exact: true }).waitFor();
  await research.click();
  assert.equal(await research.getAttribute("aria-expanded"), "false");
  const headline = await hero.innerText();
  await button("Next slide").click();
  await page.waitForFunction((text) => {
    const current = document.querySelector("h1")?.innerText;
    return current && current !== text;
  }, headline);
  await button("Previous slide").click();
  await page.waitForFunction((text) => document.querySelector("h1")?.innerText === text, headline);
  await watchDemo("landing-demo");
  await navigate("Features", "features");
  await check("landing features");
  await show("landing-features");
  await navigate("How it works", "how-it-works");
  await check("landing workflow");
  await show("landing-workflow");
  await navigate("FAQ", "faq");
  const item = page.locator("#faq details").first();
  const initiallyOpen = await item.evaluate((el) => el.open);
  await item.locator("summary").click();
  assert.equal(await item.evaluate((el) => el.open), !initiallyOpen);
  await check("landing FAQ");

  await page.goto(new URL("/", page.url()).href);
  await hero.waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  for (const [width, height] of [[768, 1024], [390, 844], [320, 700]]) {
    await page.setViewportSize({ width, height });
    await check("landing " + width);
    await show("landing-" + width);
    const previous = button("Previous slide");
    const position = await previous.boundingBox();
    await previous.press("ArrowRight");
    assert.equal((await previous.boundingBox()).y, position.y);
    await previous.press("ArrowLeft");
  }
  await watchDemo("landing-demo-320");
  await openMenu.click();
  await headerLink("FAQ").waitFor();
  await check("landing menu at 320px");
  await show("landing-menu-320");
  await headerLink("FAQ").click();
  await page.waitForURL((url) => url.hash === "#faq");
  await openMenu.waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  if (!(await headerLink("Get started").isVisible())) await openMenu.click();
  await headerLink("Get started").click();
  await page.waitForURL(authPage("register"));
  await page.getByLabel("Full name").waitFor();
  await check("mobile registration link");
  await page.reload();
  await page.getByLabel("Full name").waitFor();
  await page.getByRole("link", { name: "Back to home" }).click();
  await button("Watch demo").waitFor();
  assert.equal(new URL(page.url()).searchParams.has("auth"), false);
  await page.setViewportSize(desktop);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await headerLink("Sign in").click();
  await page.waitForURL(authPage("signin"));
  await page.reload();
  await button("Sign in").waitFor();
  assert.deepEqual(requests.filter((path) => path.startsWith("/api/")), []);
  await check("public navigation and demo without account or provider requests");
}
