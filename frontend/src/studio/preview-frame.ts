// Bundled separately. This program runs only inside the isolated preview document.
import React, { type ComponentType } from 'react'
import * as ReactDOM from 'react-dom'
import * as client from 'react-dom/client'
import * as jsxRuntime from 'react/jsx-runtime'
import type { PreviewData } from './preview'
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

try {
  const payload = document.getElementById('preview-payload')!.textContent!
  const { data, channel, testButton } = JSON.parse(payload)
  if (channel) reportToStudio = captureConsole(channel, data.modules)
  run(data, document.currentScript!.nonce!)
  if (channel) {
    const ready = () => window.parent.postMessage({ type: 'codeforge:ready', channel }, '*')
    if (testButton) {
      // Only the isolated, disposable check receives this flag. Give React a
      // chance to mount before replaying one button click without user data.
      setTimeout(() => {
        const button = document.getElementById(testButton)
        if (!(button instanceof HTMLButtonElement) || button.form || button.closest('a') || button.disabled) {
          report(new Error('The original preview button is unavailable.'))
          return
        }
        button.click()
        ready()
      }, 250)
    } else ready()
  }
} catch (error) {
  report(error)
}
