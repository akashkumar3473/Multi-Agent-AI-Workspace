import { build } from 'esbuild'

// The preview gets its own copy of React. It cannot import modules from the app.
await build({
  entryPoints: ['src/studio/preview-frame.ts'],
  outfile: 'src/studio/preview-runtime.generated.js',
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
  bundle: true,
  minify: true,
})
