import { compile } from 'tailwindcss'
import baseCSS from 'tailwindcss/index.css?raw'

declare global {
  interface Window {
    tailwind?: { config?: { darkMode?: string } }
  }
}

// Only compile the bundled stylesheet. Discover utilities from the rendered
// DOM, including classes introduced after a click or a React state change.
async function stylePreview() {
  const mode = window.tailwind?.config?.darkMode
  const dark = mode === 'class' || mode === 'selector'
    ? '\n@custom-variant dark (&:where(.dark, .dark *));' : ''
  const compiler = await compile(baseCSS + dark)
  const style = document.createElement('style')
  document.head.prepend(style)
  const seen = new Set<string>()
  function update() {
    const previous = seen.size
    for (const element of document.querySelectorAll('[class]')) {
      for (const name of element.classList) seen.add(name)
    }
    if (!style.textContent || previous !== seen.size) {
      style.textContent = compiler.build([...seen])
    }
  }
  update()
  new MutationObserver(update).observe(document.body, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['class'],
  })
}

// Runs after the project's inline config. The frame reports rejected promises.
void stylePreview()
