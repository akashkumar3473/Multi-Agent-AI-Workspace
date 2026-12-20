import assert from "node:assert/strict";

// Exercise the shipped frontend locally. Only this disposable project's requests
// are intercepted, so validation retries cannot affect the quota regression tests.
export async function checkValidation(page, preview, { button, check, show }) {
  const id = new URL(page.url()).searchParams.get("project");
  const url = new URL("/api/studio/" + id, page.url()).href;
  const quota = new URL("/api/quota", page.url()).href;
  const path = "frontend/index.html";
  const original = [
    '<h2 id="total">Total: 0</h2>',
    '<button id="add">Add 7</button>',
    "<script>",
    "let total = 0;",
    "function renderTotal(){ document.getElementById('total').textContent = 'Total: ' + total; }",
    "document.getElementById('add').onclick = () => { total += 7; renderTotla(); };",
    "</script>",
  ].join("\n");
  const valid = original.replace("renderTotla()", "renderTotal()");
  const files = [{ path, content: original }, { path: "backend/main.py", content: "# private" }];
  const calls = [];
  let replies = [];
  let remaining = 15;
  let runOut = false;
  let saved = false;
  const record = request => { if (request.url() === url + "/save") saved = true; };
  const routes = [
    [url, route => route.fulfill({ json: {
      title: "Counter", files, revision: 1, source_id: 1, latest_id: 1,
    }})],
    [url + "/fix", async route => {
      calls.push(route.request().postDataJSON());
      if (runOut) remaining = 0;
      await route.fulfill({ json: { content: replies.shift() ?? original } });
    }],
    [quota, route => route.fulfill({ json: {
      remaining, used: 15 - remaining, limit: 15, resets_at: new Date(Date.now() + 60000).toISOString(),
    }})],
  ];
  const log = page.getByRole("log", { name: "Console messages" });
  const add = preview.getByRole("button", { name: "Add 7" });
  const checkFrame = page.locator('iframe[title="Checking proposed fix"]');
  const run = async (...responses) => {
    calls.length = 0;
    replies = responses;
    await page.reload();
    await add.click();
    await log.getByText(/renderTotla is not defined/).waitFor();
    assert.equal(calls.length, 0);
    await button("Fix with AI").click();
  };
  function verifyRetry(reason) {
    assert.equal(calls.length, 2);
    const body = { path, content: original, diagnostic: "ReferenceError: renderTotla is not defined" };
    assert.deepEqual(calls[0], body);
    assert.deepEqual(calls[1], { ...body, validation_error: reason });
  }
  page.on("request", record);
  for (const [pattern, handle] of routes) await page.route(pattern, handle);
  try {
    for (const [reason, bad] of [
      ["syntax", "<script>const count = ;</script>"],
      ["format", JSON.stringify(valid).slice(1, -1)],
      ["runtime", valid.replace("let total = 0;", "setTimeout(() => { throw new Error('Bad start') }, 15);")],
      ["runtime", original.replace("renderTotla()", "stillBroken()")],
      ["imports", '<script src="./absent.js"></script>'],
    ]) {
      await run(bad, valid);
      await button("Keep fix").waitFor();
      await page.getByText(/Preview checks passed on retry/).waitFor();
      verifyRetry(reason);
      assert.equal(await checkFrame.count(), 0);
      // Only the hidden preview should have replayed the original click.
      await preview.getByRole("heading", { name: "Total: 0" }).waitFor();
      await add.click();
      await preview.getByRole("heading", { name: "Total: 7" }).waitFor();
      if (reason === "format") await show("fix-validated");
      await button("Discard fix").click();
      await check("automatic retry after " + reason + " failure");
    }

    await run(original, '<script src="./missing.js"></script>');
    await page.getByRole("alert").filter({ hasText: /couldn’t validate/i }).waitFor();
    verifyRetry("unchanged");
    assert.equal(await button("Keep fix").count(), 0);
    assert.ok(await button("Save all").isDisabled());
    await log.getByText(/renderTotla is not defined/).waitFor();
    await show("fix-refused");
    await check("two failed attempts leave the source and preview unchanged");

    await run(valid);
    await checkFrame.waitFor({ state: "attached" });
    await button("Cancel check").click();
    await checkFrame.waitFor({ state: "detached" });
    await button("Cancel check").waitFor({ state: "detached" });
    assert.equal(await button("Keep fix").count(), 0);
    assert.equal(calls.length, 1);
    await check("cancellation removes the temporary sandbox without a retry");

    remaining = 1;
    runOut = true;
    await run(original, valid);
    await page.getByText(/AI limit reached/).waitFor();
    assert.equal(calls.length, 1);
    assert.ok(await button("Fix with AI").isDisabled());
    assert.ok(!saved);
    await check("no automatic retry at the daily quota and no automatic saves");
  } finally {
    for (const [pattern, handle] of routes) await page.unroute(pattern, handle);
    page.off("request", record);
  }
}
