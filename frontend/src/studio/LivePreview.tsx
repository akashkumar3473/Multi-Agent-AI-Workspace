import { useEffect, useRef, useState } from 'react'
import { LuMaximize, LuMonitor, LuRefreshCw, LuSmartphone, LuTablet, LuUnplug } from 'react-icons/lu'
import { prepare, PreviewError, type PreviewFile } from './preview'
import { renderDocument } from './previewDocument'
import { redactDiagnostic } from './consoleBridge'
import PreviewConsole, { type ConsoleActions } from './PreviewConsole'
import SiteFrame from './SiteFrame'
import './preview.css'

const sizes = [
  { name: 'Fit', width: 0, Icon: LuMaximize },
  { name: 'Desktop', width: 1280, Icon: LuMonitor },
  { name: 'Tablet', width: 768, Icon: LuTablet },
  { name: 'Mobile', width: 390, Icon: LuSmartphone },
]

interface Preview {
  channel: string
  files: PreviewFile[]
  page: string
  refresh: number
  paths: string[]
  srcDoc?: string
  problem?: { path: string; message: string }
}

export default function LivePreview({ files, activePath, ...actions }:
  { files: PreviewFile[]; activePath: string } & ConsoleActions) {
  const container = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [preset, setPreset] = useState(0)
  const [available, setAvailable] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [preview, setPreview] = useState<Preview>()
  const [expanded, setExpanded] = useState(false)
  const page = /\.html?$/i.test(activePath) ? activePath : ''
  const stale = preview?.files !== files || preview.page !== page || preview.refresh !== refresh
  const scale = preset && available ? Math.min(1, available / preset) : 1

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width))
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      const channel = crypto.getRandomValues(new Uint32Array(4)).join('-')
      const run = { channel, files, page, refresh }
      try {
        const { entry, bundle } = prepare(files, page)
        const paths = [...new Set([entry, ...bundle.modules.map(m => m.path)])]
          .filter(path => files.some(file => file.path === path))
        const srcDoc = await renderDocument(bundle, channel)
        if (!cancelled) setPreview({ ...run, paths, srcDoc })
      } catch (error) {
        if (cancelled) return
        const path = error instanceof PreviewError ? error.path : ''
        const message = redactDiagnostic(error instanceof Error ? error.message : 'Check your code and try again.')
        setPreview({ ...run, paths: path ? [path] : [], problem: { path, message } })
      }
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [files, page, refresh])

  return (
    <section className="live-preview" aria-label="Live preview">
      <div className="live-toolbar">
        <h2>Live preview</h2>
        <div role="group" aria-label="Preview width">
          {sizes.map(({ name, width, Icon }) => (
            <button
              type="button" aria-label={name} key={name} aria-pressed={width === preset}
              title={width ? `${name} · ${width}px` : 'Fit to panel'} onClick={() => setPreset(width)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <button type="button" aria-label="Refresh preview" title="Refresh preview" onClick={() => setRefresh(n => n + 1)}>
          <LuRefreshCw />
        </button>
      </div>
      <div ref={container} className="live-canvas">
        {!preview ? <span role="status">Preparing preview…</span> :
          preview.problem ? (
            <div className="live-problem" role="status">
              <LuUnplug size={24} />
              <h3>Preview unavailable</h3>
              <p>{preview.problem.message}</p>
            </div>
          ) : (
            <SiteFrame
              frameRef={frame}
              key={preview.channel}
              title="Live preview"
              srcDoc={preview.srcDoc!}
              style={{ width: preset || '100%', height: `${100 / scale}%`, transform: `scale(${scale})` }}
            />
          )}
      </div>
      <PreviewConsole key={preview?.channel} run={preview} frame={frame} stale={stale}
        expanded={expanded} onExpand={setExpanded} {...actions} />
    </section>
  )
}
