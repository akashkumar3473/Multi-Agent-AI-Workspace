import { build } from 'esbuild'

// The preview gets its own copy of React. It cannot import modules from the app.
await build({
  entryPoints: {
    'preview-runtime.generated': 'src/studio/preview-frame.ts',
    'preview-tailwind.generated': 'src/studio/preview-tailwind.ts',
  },
  outdir: 'src/studio',
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  loader: { '.css': 'text' },
  define: { 'process.env.NODE_ENV': '"production"' },
  bundle: true,
  minify: true,
})
