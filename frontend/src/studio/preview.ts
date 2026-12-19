import { parse, type AnyNode } from 'acorn'
import { transform } from 'sucrase'
import runtime from './preview-runtime.generated.js?raw'

export type PreviewFile = { path: string; content: string }

type Module = { path: string; code: string; imports: [string, string][] }
export type PreviewData = {
  markup: string
  styles: string[]
  modules: Module[]
  scripts: string[]
  app?: string
  tailwind?: boolean
}

const libraries = new Set(['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'])
const extensions = ['.jsx', '.tsx', '.js', '.ts', '.mjs']
const html = /\.html?$/i
const script = /\.(?:[jt]sx?|mjs)$/i
const external = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i
const tailwindCDN = /^(?:https?:)?\/\/(?:cdn\.tailwindcss\.com(?:[/?#]|$)|cdn\.jsdelivr\.net\/npm\/@tailwindcss\/browser(?:[@/?#]|$))/i

// Parse the transformed program without executing it. Only literal dependencies
// can enter the preview, and long-running loops get a time check in the frame.
function compile(path: string, source: string) {
  const { code } = transform(source, {
    filePath: path,
    transforms: /\.tsx?$/i.test(path) ? ['typescript', 'jsx', 'imports'] : ['jsx', 'imports'],
    jsxRuntime: 'automatic',
    production: true,
  })
  const imports = new Set<string>()
  const edits: [number, string][] = []
  function visit(node: AnyNode) {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
      const arg = node.arguments[0]
      if (arg?.type !== 'Literal' || typeof arg.value !== 'string') throw new Error('Use a static import path.')
      imports.add(arg.value)
    }
    if (node.type === 'WhileStatement' || node.type === 'DoWhileStatement' ||
        node.type === 'ForStatement' || node.type === 'ForOfStatement' || node.type === 'ForInStatement') {
      const { body } = node
      edits.push([body.start, '{window.__previewTick();'], [body.end, '}'])
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item)
      } else if (child?.type) visit(child)
    }
  }
  visit(parse(code, { ecmaVersion: 'latest' }))
  let result = ''
  let offset = 0
  for (const [index, text] of edits.sort(([a], [b]) => a - b)) {
    result += code.slice(offset, index) + text
    offset = index
  }
  return { code: result + code.slice(offset), imports }
}

function prepare(files: PreviewFile[], activePath: string): PreviewData {
  const paths = files.map(file => file.path).filter(path =>
    !/(^|\/)(?:\.|backend\/|server\/|node_modules\/)/i.test(path))
  const entry = (html.test(activePath) && paths.includes(activePath) && activePath)
    || paths.find(path => /(^|\/)index\.html?$/i.test(path))
    || paths.find(path => /(^|\/)App\.[jt]sx?$/i.test(path))
    || paths.find(path => /(^|\/)(main|index)\.[jt]sx?$/i.test(path))
    || paths.find(path => html.test(path) || /\.[jt]sx$/i.test(path))
  if (!entry) throw new Error('Add an App.jsx, App.tsx or index.html file to start a live preview.')

  const root = entry.match(/^.*?frontend\//i)?.[0] ?? ''
  const sources = new Map(files.filter(file => paths.includes(file.path) && file.path.startsWith(root))
    .map(file => [file.path, file.content]))
  const data: PreviewData = { markup: '<div id="root"></div>', styles: [], modules: [], scripts: [] }
  const seen = new Set<string>()

  function resolve(from: string, request: string) {
    const parts = request.startsWith('/') ? [] : from.slice(root.length).split('/').slice(0, -1)
    for (const part of request.split(/[?#]/)[0].split('/')) {
      if (part === '..') {
        if (!parts.pop()) throw new Error(`Path outside the preview directory in ${from}.`)
      } else if (part && part !== '.') parts.push(part)
    }
    const base = root + parts.join('/')
    const match = [base, ...extensions.flatMap(ext => [base + ext, base + '/index' + ext])]
      .find(path => sources.has(path))
    if (!match) throw new Error(`Could not find “${request}” referenced by ${from}.`)
    return match
  }

  function add(path: string) {
    if (seen.has(path)) return
    seen.add(path)
    const source = sources.get(path)!
    if (/\.css$/i.test(path)) {
      data.styles.push(source)
      data.modules.push({ path, code: '', imports: [] })
      return
    }
    if (!script.test(path)) throw new Error(`Unsupported preview file “${path}”.`)
    let compiled
    try {
      compiled = compile(path, source)
    } catch (error) {
      throw new Error(`${path} · ${error instanceof Error ? error.message : 'Check the syntax.'}`, { cause: error })
    }
    const imports: Module['imports'] = []
    for (const request of compiled.imports) {
      if (libraries.has(request)) continue
      if (!/^(?:\.{1,2}\/|\/(?!\/))/.test(request)) {
        throw new Error(`${path} imports “${request}”. The preview supports React, React DOM and local files only.`)
      }
      const target = resolve(path, request)
      imports.push([request, target])
      add(target)
    }
    data.modules.push({ path, code: compiled.code, imports })
  }

  if (html.test(entry)) {
    // Template contents are inert in the host. Never attach them to the app.
    const template = document.createElement('template')
    template.innerHTML = sources.get(entry)!
    const fragment = template.content
    fragment.querySelectorAll('base,meta,iframe,object,embed').forEach(element => element.remove())
    for (const link of Array.from(fragment.querySelectorAll('link'))) {
      const href = link.getAttribute('href')?.trim()
      if (href && link.relList.contains('stylesheet') && !external.test(href)) {
        const path = resolve(entry, href)
        if (!/\.css$/i.test(path)) throw new Error(`Expected a CSS file at “${href}”.`)
        add(path)
      }
      link.remove()
    }
    for (const element of Array.from(fragment.querySelectorAll('script'))) {
      const src = element.getAttribute('src')?.trim()
      const type = element.getAttribute('type')?.trim()
      element.remove()
      // Never fetch remote scripts or resolve them against the user's project.
      // Tailwind's browser script has a bundled, offline equivalent in the frame.
      if (src && external.test(src)) {
        if (tailwindCDN.test(src)) data.tailwind = true
        continue
      }
      if (!type || /^(module|(?:text|application)\/javascript)$/i.test(type)) {
        const path = src ? resolve(entry, src) : `${entry}.inline-${data.scripts.length}.js`
        if (!src) sources.set(path, element.textContent ?? '')
        add(path)
        data.scripts.push(path)
      }
    }
    data.markup = template.innerHTML
  } else {
    add(entry)
    data.scripts.push(entry)
    data.app = entry
  }
  return data
}

export async function buildPreview(files: PreviewFile[], activePath: string) {
  const data = prepare(files, activePath)
  const payload = JSON.stringify(data).replaceAll('<', '\\u003c')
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
