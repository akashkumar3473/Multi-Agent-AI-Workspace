import { redactDiagnostic } from './consoleBridge'
import { framePolicy } from './framePolicy'
import { prepare, PreviewError, type PreviewData, type PreviewFile } from './preview'
import { renderDocument } from './previewDocument'

export interface TestStep {
  action: 'click' | 'exists' | 'text'
  selector: string
  text?: string | null
}

export interface TestPlan {
  steps: TestStep[]
  buttonId?: string
}

export type TestResult = {
  passed: boolean
  message: string
  failure?: 'syntax' | 'imports' | 'runtime' | 'tests' | 'incomplete'
  completed: number
}

function failed(failure: NonNullable<TestResult['failure']>, message: string, completed = 0): TestResult {
  return { passed: false, failure, message, completed }
}

function validStep(step: TestStep) {
  return step && typeof step.selector === 'string' && step.selector.trim() &&
    step.selector.length <= 160 && ['click', 'exists', 'text'].includes(step.action) &&
    (step.action !== 'text' || typeof step.text === 'string' && step.text.trim() && step.text.length <= 500)
}

const issues = {
  selector: 'Invalid CSS selector.',
  missing: 'Element was not found.',
  text: 'Expected text did not appear.',
  button: 'Select an enabled button outside links and forms.',
}

// A fresh opaque frame for each run. Public views, visible previews, and
// earlier attempts cannot satisfy the source and channel checks below.
async function runFrame(bundle: PreviewData, plan: TestPlan, signal: AbortSignal): Promise<TestResult> {
  signal.throwIfAborted()
  const channel = crypto.getRandomValues(new Uint32Array(4)).join('-')
  const srcDoc = await renderDocument(bundle, channel, plan)
  signal.throwIfAborted()
  return new Promise<TestResult>((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', framePolicy.sandbox)
    frame.referrerPolicy = framePolicy.referrerPolicy
    frame.allow = framePolicy.allow
    frame.title = 'Checking proposed fix'
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.inert = true
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:100vw;height:100vh;visibility:hidden;pointer-events:none'
    let completed = 0
    let settle: number | undefined
    const count = plan.steps.length
    const deadline = window.setTimeout(() => {
      cleanup()
      reject(new Error('Preview timed out'))
    }, count ? 12000 : 8000)
    function cleanup() {
      window.clearTimeout(deadline)
      window.clearTimeout(settle)
      signal.removeEventListener('abort', cancel)
      window.removeEventListener('message', receive)
      frame.remove()
    }
    function cancel() {
      cleanup()
      reject(signal.reason)
    }
    function finish(result: TestResult) {
      cleanup()
      resolve(result)
    }
    function receive(event: MessageEvent) {
      const data = event.data
      if (event.origin !== 'null' || event.source !== frame.contentWindow || data?.channel !== channel) return
      if (data.type === 'codeforge:console' && data.level === 'error') {
        const detail = typeof data.message === 'string' ? redactDiagnostic(data.message) : ''
        finish(failed('runtime', detail ? 'Preview error · ' + detail : 'The preview reported an error.', completed))
        return
      }
      if (data.type !== 'codeforge:test' || settle !== undefined) return
      if (data.result === 'progress' && data.completed === completed + 1 && data.completed < count) {
        completed++
      } else if (data.result === 'passed' && data.completed === count && completed === Math.max(count - 1, 0)) {
        completed = count
        // Continue listening for immediate React errors, rejected promises and timers.
        const message = count ? 'Preview and all test steps passed.'
          : plan.buttonId ? 'Preview and button replay passed.' : 'Preview compiled and started without errors.'
        settle = window.setTimeout(() => finish({ passed: true, message, completed }), 650)
      } else if (data.completed === completed && typeof data.result === 'string' && Object.hasOwn(issues, data.result)) {
        const note = issues[data.result as keyof typeof issues]
        finish(plan.buttonId
          ? failed('runtime', 'The original preview button is unavailable.')
          : failed('tests', 'Step ' + (completed + 1) + ' · ' + note, completed))
      }
    }
    window.addEventListener('message', receive)
    signal.addEventListener('abort', cancel, { once: true })
    frame.srcdoc = srcDoc
    document.body.append(frame)
  })
}

// Single-file fixes already compiled the candidate to check its dependency tree.
export function checkStartup(bundle: PreviewData, signal: AbortSignal, buttonId?: string) {
  return runFrame(bundle, { steps: [], buttonId }, signal)
}

// Project edits inspect the dependency graph before testing. Reuse that exact
// bundle so the code being tested is the same code that passed those checks.
export async function runPreparedTests(
  bundle: PreviewData, steps: TestStep[], signal: AbortSignal, buttonId?: string,
): Promise<TestResult> {
  signal.throwIfAborted()
  if (!Array.isArray(steps) || steps.length > 12 || !steps.every(validStep)) {
    return failed('tests', 'Use up to 12 valid click, exists or text steps.')
  }
  try {
    // A replay must never advance a counter or toggle state before a test plan.
    if (buttonId || !steps.length) {
      const startup = await checkStartup(bundle, signal, buttonId)
      if (!startup.passed || !steps.length) return startup
    }
    return await runFrame(bundle, { steps }, signal)
  } catch {
    signal.throwIfAborted()
    return failed('runtime', 'The test preview timed out or could not start.')
  }
}

export async function runProjectTests(
  files: PreviewFile[], page: string, steps: TestStep[], signal: AbortSignal, buttonId?: string,
): Promise<TestResult> {
  signal.throwIfAborted()
  try {
    const { bundle } = prepare(files, page)
    return runPreparedTests(bundle, steps, signal, buttonId)
  } catch (error) {
    if (error instanceof PreviewError) {
      const failure = !error.path ? 'incomplete' : error.cause ? 'syntax' : 'imports'
      return failed(failure, redactDiagnostic(error.message))
    }
    return failed('incomplete', 'Could not build the test preview.')
  }
}
