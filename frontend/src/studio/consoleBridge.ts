import type { PreviewData } from './preview'

type Level = 'log' | 'info' | 'warn' | 'error'

// This is a precaution against accidentally logging credentials. Never send
// the whole console or the browser stack out of the sandbox.
export function redactDiagnostic(text: string) {
  const clean = text.slice(0, 2400)
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*/g, '[redacted]')
    .replace(/(?:github_pat_|gh[pousr]_|gsk_|sk-|AIza)[\w-]{8,}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/(Bearer|Basic)\s+[\w.+/=-]+/gi, '$1 [redacted]')
    .replace(/(:\/\/)[^\s/:@]+:[^\s/@]+@/g, '$1[redacted]@')
    .replace(/((?:password|passwd|secret|token|api[_ -]?key|authorization|cookie)["']?\s*[:=]\s*)(?:"[^"]*"?|'[^']*'?|[^\s,;&]+)/gi, '$1[redacted]')
  return clean.length > 1200 ? clean.slice(0, 1199) + '…' : clean
}

// Numeric labels keep untrusted paths out of sourceURL directives. Both
// console calls and asynchronous errors can then identify the actual module.
export function sourceLabel(index: number) {
  return 'codeforge://preview/' + index + '.js'
}

function format(value: unknown, seen = new WeakSet<object>(), depth = 0): string {
  if (typeof value === 'string') return value.slice(0, 2400)
  if (typeof value === 'function') return '[Function]'
  if (value === null || typeof value !== 'object') return String(value)
  if (value instanceof Error) return value.name + ': ' + value.message
  if (value instanceof Element) return '<' + value.localName + '>'
  if (seen.has(value)) return '[Circular]'
  if (depth >= 2) return '…'
  seen.add(value)
  const array = Array.isArray(value)
  const keys = array ? Array.from({ length: Math.min(value.length, 9) }, (_, i) => String(i)) : Object.keys(value)
  const parts = keys.slice(0, 8).map(key => {
    // Avoid invoking accessors or toJSON hooks on logged project objects.
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    const field = /password|passwd|secret|token|api[_ -]?key|authorization|cookie/i.test(key)
      ? '[redacted]' : descriptor && 'value' in descriptor ? format(descriptor.value, seen, depth + 1) : '[Getter]'
    return array ? field : key.slice(0, 80) + ': ' + field
  })
  if (keys.length > 8) parts.push('…')
  seen.delete(value)
  return (array ? '[' : '{') + parts.join(', ') + (array ? ']' : '}')
}

export function captureConsole(channel: string, modules: PreviewData['modules']) {
  const paths = modules.map(({ path }) => path.replace(/(\.html?)\.inline-\d+\.js$/i, '$1'))
  const send = window.parent.postMessage.bind(window.parent)
  let start = performance.now()
  let burst = 0
  let sent = 0
  // Keep only an ordinary button's ID for a synchronous click failure. Never
  // copy input values, links, submitted forms or interaction history.
  let buttonId: string | undefined
  document.addEventListener('click', event => {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    const button = event.target.closest('button')
    if (!button || button.form || button.closest('a') || !/^[\w-]{1,80}$/.test(button.id)) return
    buttonId = button.id
    setTimeout(() => { buttonId = undefined }, 0)
  }, true)

  function emit(level: Level, args: unknown[], filename?: string) {
    const now = performance.now()
    if (now - start >= 1000) {
      start = now
      burst = 0
    }
    // Limit work before inspecting values. Reserve capacity for actual errors.
    if (sent >= 500 || burst >= 40) return
    if (level !== 'error' && (sent >= 480 || burst >= 35)) return
    sent++
    burst++
    let message = '[Unable to display value]'
    let path: string | undefined
    try {
      const stack = args[0] instanceof Error ? args[0].stack : new Error().stack
      const match = /codeforge:\/\/preview\/(\d+)\.js/.exec((stack ?? '').slice(0, 6000) + '\n' + (filename ?? ''))
      if (match) path = paths[Number(match[1])]
      if (level !== 'error' && (sent === 480 || burst === 35)) {
        level = 'warn'
        message = 'Console output limited. Some messages may be skipped.'
      } else {
        message = redactDiagnostic(args.slice(0, 10).map(value => format(value)).join(' ')) || '(empty)'
      }
    } catch {
      // Proxies and unusual Error objects may throw when inspected.
    }
    send({ type: 'codeforge:console', channel, level, message, path,
      buttonId: level === 'error' ? buttonId : undefined }, '*')
    return message
  }

  for (const key of ['log', 'debug', 'info', 'warn', 'error'] as const) {
    console[key] = (...args: unknown[]) => { emit(key === 'debug' ? 'log' : key, args) }
  }
  return (error: unknown, filename?: string) => emit('error', [error], filename) ?? 'Too many preview errors.'
}
