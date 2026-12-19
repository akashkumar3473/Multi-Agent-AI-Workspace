import { useEffect, useRef, useState } from 'react'
import { LuMaximize, LuMonitor, LuRefreshCw, LuSmartphone, LuTablet, LuUnplug } from 'react-icons/lu'
import { buildPreview, type PreviewFile } from './preview'
import './preview.css'

const sizes = [
  { name: 'Fit', width: 0, Icon: LuMaximize },
  { name: 'Desktop', width: 1280, Icon: LuMonitor },
  { name: 'Tablet', width: 768, Icon: LuTablet },
  { name: 'Mobile', width: 390, Icon: LuSmartphone },
]

type Preview = { srcDoc: string } | { error: string }

export default function LivePreview({ files, activePath }: { files: PreviewFile[]; activePath: string }) {
  const container = useRef<HTMLDivElement>(null)
  const [preset, setPreset] = useState(0)
  const [available, setAvailable] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [preview, setPreview] = useState<Preview>()
  const page = /\.html?$/i.test(activePath) ? activePath : ''
  const scale = preset && available ? Math.min(1, available / preset) : 1

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width))
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const srcDoc = await buildPreview(files, page)
        if (!cancelled) setPreview({ srcDoc })
      } catch (error) {
        if (cancelled) return
        setPreview({ error: error instanceof Error ? error.message : 'Check your code and try again.' })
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
          'error' in preview ? (
            <div className="live-problem" role="status">
              <LuUnplug size={24} />
              <h3>Preview unavailable</h3>
              <p>{preview.error}</p>
            </div>
          ) : (
            <iframe
              title="Live preview" sandbox="allow-scripts" referrerPolicy="no-referrer"
              allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
              srcDoc={preview.srcDoc}
              style={{ width: preset || '100%', height: `${100 / scale}%`, transform: `scale(${scale})` }}
            />
          )}
      </div>
    </section>
  )
}
