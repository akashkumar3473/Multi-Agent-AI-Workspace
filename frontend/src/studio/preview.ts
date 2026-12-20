import { getLineInfo, parse, type AnyNode } from 'acorn'
import { transform } from 'sucrase'

export type PreviewFile = { path: string; content: string }

// Keep the repair target separate from the message. Import paths and parser
// messages are user-controlled and must never decide which file gets edited.
export class PreviewError extends Error {
  readonly path: string

  constructor(path: string, message: string, options?: ErrorOptions) {
    super(path ? `${path} · ${message}` : message, options)
    this.name = 'PreviewError'
    this.path = path
  }
}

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
    transforms: /\.tsx?$/i.test(path) ? ['typescript', 'jsx', 'imports'] : ['jsx', 'imports'],
    jsxRuntime: 'automatic',
    production: true,
  })
  const imports = new Map<string, number>()
  const edits: [number, string][] = []
  function visit(node: AnyNode) {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
      const arg = node.arguments[0]
      if (arg?.type !== 'Literal' || typeof arg.value !== 'string') {
        throw new Error(`Line ${getLineInfo(code, node.start).line} · Use a static import path.`)
      }
      if (!imports.has(arg.value)) imports.set(arg.value, node.start)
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
  // Sucrase preserves line numbers but can move columns. Only locate a
  // dependency if resolution fails, before loop guards change its offset.
  return { code: result + code.slice(offset), imports, lineAt: (offset: number) => getLineInfo(code, offset).line }
}

export function prepare(files: PreviewFile[], activePath: string) {
  const paths = files.map(file => file.path).filter(path =>
    !/(^|\/)(?:\.|backend\/|server\/|node_modules\/)/i.test(path))
  const entry = (html.test(activePath) && paths.includes(activePath) && activePath)
    || paths.find(path => /(^|\/)index\.html?$/i.test(path))
    || paths.find(path => /(^|\/)App\.[jt]sx?$/i.test(path))
    || paths.find(path => /(^|\/)(main|index)\.[jt]sx?$/i.test(path))
    || paths.find(path => html.test(path) || /\.[jt]sx$/i.test(path))
  if (!entry) throw new PreviewError('', 'Add an App.jsx, App.tsx or index.html file to start a live preview.')

  const root = entry.match(/^.*?frontend\//i)?.[0] ?? ''
  const sources = new Map(files.filter(file => paths.includes(file.path) && file.path.startsWith(root))
    .map(file => [file.path, file.content]))
  const data: PreviewData = { markup: '<div id="root"></div>', styles: [], modules: [], scripts: [] }
  const seen = new Set<string>()
  const inline = new Set<string>()

  const issue = (path: string, message: string, options?: ErrorOptions) => inline.has(path)
    ? new PreviewError(entry, 'Inline script · ' + message, options)
    : new PreviewError(path, message, options)

  function resolve(from: string, request: string, line?: () => number) {
    const fail = (message: string) => issue(from, line ? `Line ${line()} · ${message}` : message)
    const [resource] = request.split(/[?#]/)
    const parts = request.startsWith('/') ? [] : from.slice(root.length).split('/').slice(0, -1)
    for (const part of resource.split('/')) {
      if (part === '..') {
        if (!parts.pop()) throw fail(`“${resource}” points outside the preview directory.`)
      } else if (part && part !== '.') parts.push(part)
    }
    const base = root + parts.join('/')
    const match = [base, ...extensions.flatMap(ext => [base + ext, base + '/index' + ext])]
      .find(path => sources.has(path))
    if (!match) throw fail(`Could not find “${resource}”. Check the path or add the missing file.`)
    if (!script.test(match) && !/\.css$/i.test(match)) {
      throw fail(`Unsupported preview file “${match}”. Reference a local script or stylesheet.`)
    }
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
    let compiled
    try {
      compiled = compile(path, source)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Check the syntax.'
      const message = detail.replace(/^(.+) \((\d+):\d+\)$/, 'Line $2 · $1')
      throw issue(path, message, { cause: error })
    }
    const imports: Module['imports'] = []
    for (const [request, offset] of compiled.imports) {
      if (libraries.has(request)) continue
      const line = () => compiled.lineAt(offset)
      if (!/^(?:\.{1,2}\/|\/(?!\/))/.test(request)) {
        throw issue(path, `Line ${line()} · Cannot import “${request.split(/[?#]/)[0]}”. Use React, React DOM or local files.`)
      }
      const target = resolve(path, request, line)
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
        if (!/\.css$/i.test(path)) throw issue(entry, `Expected a CSS file at “${path}”.`)
        add(path)
      }
      link.remove()
    }
    let nextInline = 0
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
        let path: string
        if (src) {
          path = resolve(entry, src)
          if (!script.test(path)) throw issue(entry, `Expected a script at “${path}”.`)
        } else {
          do { path = `${entry}.inline-${nextInline++}.js` } while (sources.has(path))
          inline.add(path)
          sources.set(path, element.textContent ?? '')
        }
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
  return { entry, bundle: data }
}
