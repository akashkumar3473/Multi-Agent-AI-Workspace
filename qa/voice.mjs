import assert from "node:assert/strict";

// Install before the app loads. Never call a real recognition service or microphone.
function mockSpeech() {
  if (window.top !== window) return;
  class Recognition {
    start() {
      window.speech = this;
      this.emit("start");
    }
    stop() {
      // The browser can still send a final transcript after stop().
      this.stopped = true;
    }
    abort() {
      this.aborted = true;
    }
    emit(type, data = {}) {
      this["on" + type]?.(Object.assign(new Event(type), data));
    }
    result(resultIndex, ...parts) {
      const results = parts.map(([transcript, isFinal]) =>
        Object.assign([{ transcript }], { isFinal }),
      );
      this.emit("result", { resultIndex, results });
    }
  }
  const mode = sessionStorage.getItem("speech-mode") || "SpeechRecognition";
  for (const api of ["SpeechRecognition", "webkitSpeechRecognition"]) {
    Object.defineProperty(window, api, {
      value: mode === api ? Recognition : undefined,
    });
  }
}

export async function checkVoice(page, { button, check, show }) {
  const dialog = page.getByRole("dialog");
  const field = (name) => dialog.getByRole("textbox", { name, exact: true });
  const title = field("Project title");
  const description = field("Description");
  const submit = dialog.getByRole("button", { name: "Create project", exact: true });
  const open = async (mode) => {
    await page.evaluate((value) => sessionStorage.setItem("speech-mode", value), mode);
    await page.reload();
    await button("New project").click();
    await title.waitFor();
  };
  await page.addInitScript(mockSpeech);
  const submissions = [];
  await page.route("**/api/projects/create", async (route) => {
    submissions.push(route.request().postDataJSON());
    await route.fallback();
  });

  const desktop = page.viewportSize();
  await open("SpeechRecognition");
  assert.ok(await page.evaluate(() => !window.speech));
  await title.fill("Team");
  await description.fill("Build");
  await dialog.getByLabel("Voice language").selectOption("en-IN");
  await button("Dictate project title").click();
  await button("Stop listening").waitFor();
  assert.equal(await page.evaluate(() => window.speech.lang), "en-IN");
  assert.ok(await submit.isDisabled());
  assert.ok(!(await title.isEditable()));
  await page.evaluate(() => window.speech.result(0, ["cal", false]));
  assert.equal(await title.inputValue(), "Team cal");
  await button("Stop listening").click();
  assert.ok(await page.evaluate(() => window.speech.stopped));
  assert.ok(await submit.isDisabled());
  await page.evaluate(() => {
    window.speech.result(0, ["calendar", true]);
    window.speech.emit("end");
  });
  await button("Dictate project title").waitFor();
  assert.equal(await title.inputValue(), "Team calendar");
  await button("Dictate description").click();
  await page.evaluate(() => {
    window.speech.result(0, ["a calendar", true], ["for web", false]);
    window.speech.result(1, ["a calendar", true], ["for mobile", true]);
    window.speech.emit("end");
  });
  await button("Dictate description").waitFor();
  assert.equal(await description.inputValue(), "Build a calendar for mobile");
  assert.deepEqual(submissions, []);
  await description.fill("Build a calendar for mobile teams");
  await show("voice-review");
  await submit.click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(submissions, [
    { title: "Team calendar", description: "Build a calendar for mobile teams" },
  ]);
  await page.unroute("**/api/projects/create");
  await page.reload();
  await page.getByText("Build a calendar for mobile teams", { exact: true }).waitFor();
  await button("Delete Team calendar").click();
  await page.getByText("Start your first project").waitFor();
  await check("editable dictation and explicit project submission");

  await page.setViewportSize({ width: 320, height: 700 });
  await open("webkitSpeechRecognition");
  await description.fill("Keep my draft");
  await button("Dictate description").click();
  await button("Stop listening").waitFor();
  await page.evaluate(() => window.speech.result(0, ["partial", false]));
  await check("voice input on mobile");
  await show("voice-mobile");
  await page.evaluate(() => {
    window.speech.emit("error", { error: "not-allowed" });
    window.speech.emit("end");
  });
  await dialog.getByRole("alert").waitFor();
  assert.equal(await description.inputValue(), "Keep my draft");
  await title.fill("Typed title");
  assert.ok(await submit.isEnabled());
  await check("microphone denied with typing available");
  await dialog.getByLabel("Voice language").selectOption("hi-IN");
  await button("Dictate project title").click();
  assert.equal(await page.evaluate(() => window.speech.lang), "hi-IN");
  await page.evaluate(() => {
    window.speech.result(0, ["अ".repeat(210), true]);
  });
  await dialog.getByRole("alert").filter({ hasText: "Character limit" }).waitFor();
  assert.equal((await title.inputValue()).length, 200);
  assert.ok((await title.inputValue()).startsWith("Typed title "));
  assert.ok(await page.evaluate(() => window.speech.aborted));
  await description.fill("Existing text");
  await button("Dictate description").click();
  await page.evaluate(() => {
    window.speech.result(0, ["confirmed", true], ["tentative", false]);
    window.dispatchEvent(new Event("pagehide"));
  });
  await button("Dictate description").waitFor();
  assert.ok(await page.evaluate(() => window.speech.aborted));
  assert.equal(await description.inputValue(), "Existing text confirmed");
  await button("Dictate description").click();
  await page.evaluate(() => window.speech.emit("end"));
  await dialog.getByRole("alert").filter({ hasText: "No speech" }).waitFor();
  assert.equal(await description.inputValue(), "Existing text confirmed");
  await check("dictation length limit, tab exit and silence");
  await button("Cancel").click();

  await button("New project").click();
  await button("Dictate project title").click();
  await button("Stop listening").waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await page.evaluate(() => window.speech.aborted));
  await button("New project").click();
  await page.evaluate(() => {
    window.speech.result(0, ["stale transcript", true]);
    window.speech.emit("end");
  });
  assert.equal(await title.inputValue(), "");
  await button("Cancel").click();

  await open("unsupported");
  assert.equal(await dialog.getByRole("button", { name: /Dictate/ }).count(), 0);
  await title.fill("Manual title");
  await description.fill("Created by typing");
  assert.ok(await submit.isEnabled());
  await check("typing without a speech API");
  await button("Cancel").click();
  await page.setViewportSize(desktop);
}
