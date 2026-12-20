// Bundled separately. This program runs only inside the isolated preview document.
import React, { type ComponentType } from 'react'
import * as ReactDOM from 'react-dom'
import * as client from 'react-dom/client'
import * as jsxRuntime from 'react/jsx-runtime'
import type { PreviewData } from './preview'
import type { TestPlan } from './projectTests'
import { captureConsole, sourceLabel } from './consoleBridge'

type Exports = { default?: ComponentType; App?: ComponentType }
type Module = { exports: Exports }
type Factory = (exports: Exports, module: Module, require: (name: string) => unknown) => void

declare global {
  interface Window {
    __previewTick: () => void
    __previewRegister: (path: string, factory: Factory) => void
  }
}

// Real Web Storage is inaccessible in a frame with an opaque origin. Provide
// independent, disposable stores without exposing the host's account or token.
function temporaryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() { return values.size },
    getItem(key) { return values.get(String(key)) ?? null },
    setItem(key, value) { values.set(String(key), String(value)) },
    removeItem(key) { values.delete(String(key)) },
    clear() { values.clear() },
    key(index) { return Array.from(values.keys())[index] ?? null },
  }
}

let reportToStudio: ReturnType<typeof captureConsole> | undefined

function report(error: unknown, filename?: string) {
  const text = reportToStudio ? reportToStudio(error, filename) : error instanceof Error ? error.message : String(error)
  const notice = document.createElement('div')
  notice.role = 'alert'
  notice.style.cssText = 'margin:18px;padding:16px;border-radius:10px;color:#8a2e33;background:#fff1ee;font:14px/1.5 system-ui;overflow-wrap:anywhere'
  const title = document.createElement('strong')
  title.textContent = 'Preview stopped'
  const message = document.createElement('pre')
  message.style.whiteSpace = 'pre-wrap'
  message.textContent = text
  notice.append(title, message, 'Check your code and edit the file to try again.')
  document.body.replaceChildren(notice)
}

window.addEventListener('error', event => {
  event.preventDefault()
  report(event.error ?? event.message, event.filename)
})
window.addEventListener('unhandledrejection', event => {
  event.preventDefault()
  report(event.reason)
})
document.addEventListener('submit', event => event.preventDefault())
document.addEventListener('click', event => {
  const link = event.target instanceof Element && event.target.closest('a')
  if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault()
})

// Catch accidental infinite loops, including in event handlers. Busy code has a
// fresh budget once it yields to the event loop.
let deadline = 0
window.__previewTick = () => {
  if (!deadline) {
    deadline = performance.now() + 800
    setTimeout(() => { deadline = 0 }, 0)
  }
  if (performance.now() > deadline) throw new Error('A loop took too long. Check its exit condition.')
}

function run(data: PreviewData, nonce: string) {
  for (const key of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, key, { value: temporaryStorage(), configurable: true })
  }
  if (data.tailwind) window.tailwind = { config: {} }
  const libraries = new Map<string, unknown>([
    ['react', React], ['react-dom', ReactDOM], ['react-dom/client', client], ['react/jsx-runtime', jsxRuntime],
  ])
  const factories = new Map<string, Factory>()
  const imports = new Map<string, Map<string, string>>()
  const cache = new Map<string, Module>()
  window.__previewRegister = (path, factory) => factories.set(path, factory)

  document.body.innerHTML = data.markup
  for (const sheet of data.styles) {
    const style = document.createElement('style')
    style.textContent = sheet
    document.head.append(style)
  }
  for (const [index, { path, code, imports: dependencies }] of data.modules.entries()) {
    imports.set(path, new Map(dependencies))
    // Insert a script node, never interpolate the source into parsed markup.
    const script = document.createElement('script')
    script.nonce = nonce
    script.textContent = `window.__previewRegister(${JSON.stringify(path)}, function(exports, module, require) {\n${code}\n})`
    if (reportToStudio) script.textContent += '\n//# sourceURL=' + sourceLabel(index)
    document.head.append(script)
    script.remove()
  }

  function load(path: string) {
    const cached = cache.get(path)
    if (cached) return cached.exports
    const factory = factories.get(path)
    if (!factory) throw new Error(`Cannot load ${path}.`)
    const mod: Module = { exports: {} }
    cache.set(path, mod)
    factory(mod.exports, mod, request => {
      if (libraries.has(request)) return libraries.get(request)
      const target = imports.get(path)?.get(request)
      if (!target) throw new Error(`Cannot resolve ${request} in ${path}.`)
      return load(target)
    })
    return mod.exports
  }

  for (const path of data.scripts) {
    const exports = load(path)
    if (path !== data.app) continue
    const App = exports.default ?? exports.App
    if (App) {
      client.createRoot(document.getElementById('root')!, { onUncaughtError: error => report(error) })
        .render(React.createElement(App))
    } else if (/(^|\/)App\.[jt]sx?$/i.test(path)) {
      throw new Error(`Export your React component as the default export of ${path}.`)
    }
  }
}

// Capture the platform functions before project scripts run. Test instructions
// are data only. Only step numbers and outcomes leave this disposable frame.
function makeRunner(channel: string, { buttonId, steps }: TestPlan) {
  const send = window.parent.postMessage.bind(window.parent)
  const later = window.setTimeout.bind(window)
  const now = performance.now.bind(performance)
  const find = document.querySelector.bind(document)
  const byId = document.getElementById.bind(document)
  const click = HTMLElement.prototype.click
  let completed = 0

  function finish(result: 'passed' | 'selector' | 'missing' | 'text' | 'button') {
    send({ type: 'codeforge:test', channel, result, completed }, '*')
  }
  function isButton(element: Element): element is HTMLElement {
    if (!(element instanceof HTMLElement) ||
        element.closest('a, form, label, [hidden], [inert], [aria-disabled="true"]')) return false
    if (element instanceof HTMLButtonElement) return !element.form && !element.matches(':disabled')
    return !buttonId && element.matches('div[role="button"], span[role="button"]')
  }
  function check(until: number) {
    const step = steps[completed]
    let element: Element | null
    try {
      element = buttonId ? byId(buttonId) : find(step.selector)
    } catch {
      finish('selector')
      return
    }
    if (!element || !document.body.contains(element)) {
      if (now() < until) later(check, 50, until)
      else finish('missing')
      return
    }
    if (buttonId || step.action === 'click') {
      if (!isButton(element)) {
        if (now() < until) later(check, 50, until)
        else finish('button')
        return
      }
      click.call(element)
    } else if (step.action === 'text' && !element.textContent?.includes(step.text!)) {
      if (now() < until) later(check, 50, until)
      else finish('text')
      return
    }
    if (!buttonId) completed++
    if (buttonId || completed === steps.length) finish('passed')
    else {
      send({ type: 'codeforge:test', channel, result: 'progress', completed }, '*')
      // Let React commit a click's state updates before the next assertion.
      later(check, 50, now() + 2000)
    }
  }
  return () => {
    if (buttonId || steps.length) later(check, 100, now() + 2000)
    else finish('passed')
  }
}

try {
  const payload = document.getElementById('preview-payload')!.textContent!
  const { data, channel, test } = JSON.parse(payload)
  if (channel) reportToStudio = captureConsole(channel, data.modules)
  const startTests = channel && test ? makeRunner(channel, test) : undefined
  run(data, document.currentScript!.nonce!)
  startTests?.()
} catch (error) {
  report(error)
}
