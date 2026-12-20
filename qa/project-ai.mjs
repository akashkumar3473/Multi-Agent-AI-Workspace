import assert from "node:assert/strict";

// Keep the production editor, compiler, frame and rollback logic. Supply only
// the disposable workspace and deterministic provider responses from the test.
export async function checkProjectAI(page, preview, { button, check, show }) {
  const id = new URL(page.url()).searchParams.get("project");
  const url = new URL("/api/studio/" + id, page.url()).href;
  const quota = new URL("/api/quota", page.url()).href;
  const viewport = page.viewportSize();
  const html = {
    path: "index.html",
    content: '<h1>Guest list</h1>\n<button id="add">Add guest</button>\n' +
      '<p id="count">None yet</p>\n<script src="./app.js"></script>',
  };
  const script = {
    path: "app.js",
    content: 'let count = 0;\ndocument.getElementById("add").onclick = () => {\n' +
      '  count += 1;\n  document.getElementById("count").textContent = "Guests: " + count;\n};',
  };
  const privateFiles = [
    { path: ".env", content: "LOCAL_ONLY=do-not-send" },
    { path: "backend/private.js", content: "// server-only data" },
  ];
  const draft = { ...html, content: html.content.replace("Guest list", "Draft guest list") };
  const changes = [
    { ...draft, content: draft.content.replace("Add guest", "Add pair") },
    { ...script, content: script.content.replace("+= 1", "+= 2") },
  ];
  const plan = (number) => [
    { action: "exists", selector: "#count" },
    { action: "click", selector: "#add" },
    { action: "text", selector: "#count", text: "Guests: " + number },
  ];
  const answer = "The click handler is in app.js.";
  const followUp = "The button adds one guest.";
  const finding = "Announce count changes to screen readers.";
  const calls = [];
  let files = [html, script, ...privateFiles];
  let saved = false;
  const respond = (route) => {
    const request = route.request().postDataJSON();
    calls.push(request);
    const reply = { message: "Updated the guest list.", changes: [], findings: [], tests: [] };
    if (request.action === "chat") reply.message = request.history?.length ? followUp : answer;
    if (request.action === "review") {
      reply.message = "One accessibility issue.";
      reply.findings = [{ path: html.path, line: 3, severity: "medium", message: finding }];
    }
    if (request.action === "tests") {
      reply.message = "Check the guest count after clicking.";
      // Keep this check useful after the edit changes how many guests a click adds.
      reply.tests = plan("");
    }
    if (request.action === "edit") {
      // The first proposal compiles and renders but fails the click assertion.
      reply.changes = request.validation_error ? changes : [
        changes[0], { ...script, content: script.content.replace("+= 1", "+= 4") },
      ];
      reply.tests = plan(2);
    }
    if (request.action === "fix") {
      reply.changes = request.validation_error ? changes : [
        changes[0], { ...script, content: "let count = ;" },
      ];
      reply.tests = plan(2);
    }
    return route.fulfill({ json: reply });
  };
  const routes = [
    [url, route => route.fulfill({ json: {
      title: "Workshop guests", revision: 1, source_id: 1, latest_id: 1, files,
    }})],
    [url + "/intelligence", respond],
    [url + "/save", route => { saved = true; return route.fulfill({ json: {} }); }],
    [quota, route => route.fulfill({ json: {
      limit: 100, used: calls.length, remaining: 100 - calls.length,
      resets_at: new Date(Date.now() + 60000).toISOString(),
    }})],
  ];
  const dialog = page.getByRole("dialog", { name: "Project AI" });
  const click = name => dialog.getByRole("button", { name, exact: true }).click();
  const type = text => dialog.getByLabel("Project instructions").fill(text);
  const passed = () => dialog.getByText(/Checks passed/i).first().waitFor();
  const addGuest = preview.getByRole("button", { name: "Add guest" });
  const editor = page.locator('.cm-content[contenteditable="true"]');
  const edit = async (text) => {
    await editor.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(text);
  };
  for (const [pattern, handler] of routes) await page.route(pattern, handler);
  try {
    await page.reload();
    await addGuest.waitFor();
    await button("index.html").click();
    await page.getByLabel("Edit index.html").waitFor();
    await edit(draft.content);
    await preview.getByRole("heading", { name: "Draft guest list" }).waitFor();
    await button("Project AI").click();
    const dependency = dialog.getByRole("checkbox", { name: script.path, exact: true });
    await dependency.waitFor();
    assert.ok(await dependency.isChecked());
    assert.deepEqual(calls, [], "Opening Project AI must not send any files");
    await click("Review");
    await dependency.uncheck();
    await click("Review code");
    await dialog.getByText(finding, { exact: false }).first().waitFor();
    assert.deepEqual(calls[0].files, [draft], "Only selected unsaved content should be sent");
    await click("Prepare fix");
    await dialog.getByText(/Line 3 .*Announce count/).waitFor();
    await click("Review");
    await check("project review with selectable file context and actionable findings");

    await dependency.check();
    await click("Chat");
    const question = "Where is the click handler?";
    await type(question);
    await click("Send message");
    await dialog.getByText(answer, { exact: false }).first().waitFor();
    await type("What does it do?");
    await click("Send message");
    await dialog.getByText(followUp, { exact: false }).first().waitFor();
    assert.deepEqual(calls[1].files.find(file => file.path === draft.path), draft);
    assert.deepEqual(calls[1].files.find(file => file.path === script.path), script);
    assert.deepEqual(calls[2].history, [
      { role: "user", content: question }, { role: "assistant", content: answer },
    ]);
    await show("project-chat");
    await check("project chat uses current files and follow-up context");

    await click("Tests");
    await click("Run checks");
    await passed();
    assert.equal(calls.length, 3, "Local checks should use no AI quota");
    await click("Generate and run");
    await passed();
    await dialog.getByLabel("Require these steps for future proposals").check();
    await click("Edit");
    assert.equal(calls[3].action, "tests");
    await type("Change the button and handler to add two guests.");
    await click("Propose changes");
    await passed();
    await dialog.getByRole("button", { name: "Apply changes" }).waitFor();
    assert.deepEqual(calls[5], { ...calls[4], validation_error: "tests" });
    await show("project-edit");
    await click("Apply changes");
    await dialog.waitFor({ state: "hidden" });
    await preview.getByRole("button", { name: "Add pair" }).click();
    await preview.getByText("Guests: 2").waitFor();
    await check("DOM assertion rejects a wrong result before approving a corrected multi-file edit");

    await edit(changes[0].content.replace("Draft guest list", "My later change"));
    await button("Roll back AI changes").click();
    await page.getByRole("alert").filter({ hasText: /Rollback paused/ }).waitFor();
    assert.ok(await button("Confirm rollback").isDisabled());
    await button("Cancel rollback").click();
    await edit(changes[0].content);
    await check("rollback protects later changes in an affected file");

    // The rollback must restore the unsaved draft while retaining a later,
    // unrelated edit. Nothing should have been persisted on the server.
    await button("New file").click();
    await page.getByRole("dialog").getByLabel("File path").fill("notes.md");
    await button("Create file").click();
    await page.getByLabel("Edit notes.md").waitFor();
    await edit("Keep these notes");
    await button("Roll back AI changes").click();
    await button("Confirm rollback").click();
    await preview.getByRole("heading", { name: "Draft guest list" }).waitFor();
    await addGuest.click();
    await preview.getByText("Guests: 1").waitFor();
    await button("notes.md").click();
    await editor.filter({ hasText: "Keep these notes" }).waitFor();
    await check("smart rollback restores both files and protects unrelated edits");

    const broken = { ...script, content: script.content.replace("count += 1;", "addGuset();") };
    files = [html, broken, ...privateFiles];
    await page.reload();
    await addGuest.click();
    await button("Fix across files").click();
    await dialog.waitFor();
    assert.equal(calls.length, 6, "A console error must not trigger AI without an explicit request");
    await click("Propose fix");
    await passed();
    assert.deepEqual(calls.map(call => call.action), ["review", "chat", "chat", "tests", "edit", "edit", "fix", "fix"]);
    assert.match(calls[6].diagnostic, /addGuset/);
    assert.deepEqual(calls[6].files.map(file => file.path).sort(), ["app.js", "index.html"]);
    assert.deepEqual(calls[7], { ...calls[6], validation_error: "syntax" });
    await click("Discard changes");
    if (await dialog.isVisible()) await click("Close Project AI");
    await page.getByRole("log", { name: "Console messages" }).getByText(/addGuset/).waitFor();
    assert.ok(await button("Save all").isDisabled());
    assert.ok(!saved);
    for (const call of calls) {
      assert.doesNotMatch(JSON.stringify(call), /do-not-send|server-only data|backend\/private|\.env/);
    }
    await check("cross-file fixes retry a failed compile once and can be discarded");

    await page.setViewportSize({ width: 320, height: 700 });
    await button("Project AI").click();
    await click("Chat");
    await dialog.getByLabel("Project instructions").waitFor();
    await show("project-mobile");
    await check("Project AI at 320px");
    await click("Close Project AI");
  } finally {
    await page.setViewportSize(viewport);
    for (const [pattern, handler] of routes) await page.unroute(pattern, handler);
  }
}
