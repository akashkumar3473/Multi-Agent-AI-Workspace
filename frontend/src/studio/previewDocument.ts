import runtime from './preview-runtime.generated.js?raw'
import type { PreviewData } from './preview'
import type { TestPlan } from './projectTests'

export async function renderDocument(data: PreviewData, channel?: string, test?: TestPlan) {
  // The channel comes exclusively from Studio. A published bundle cannot opt in.
  const payload = JSON.stringify({ data, channel, test }).replaceAll('<', '\\u003c')
  const tailwind = data.tailwind ? (await import('./preview-tailwind.generated.js?raw')).default : ''
  const nonce = crypto.getRandomValues(new Uint32Array(4)).join('')
  const policy = [
    "default-src 'none'", `script-src 'nonce-${nonce}'`, "style-src 'unsafe-inline'",
    'img-src data: blob:', 'media-src data: blob:', 'font-src data:', "connect-src 'none'",
    "base-uri 'none'", "form-action 'none'", "frame-src 'none'", "worker-src 'none'",
  ].join('; ')
  return `<!doctype html><html><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta name="referrer" content="no-referrer"></head><body>
    <script type="application/json" id="preview-payload">${payload}</script>
    <script nonce="${nonce}">${runtime}\n${tailwind}</script></body></html>`
}
