# CodeForge AI web client

Use Node.js 24. From this directory run `npm ci`, then `npm run dev`. See [the root guide](../README.md) for backend startup, environment configuration and deployment.

| Route | Existing controls |
| --- | --- |
| `/` | Sign in or register |
| `/?site=<slug>` | Public frontend in a sandboxed frame, with no sign-in required |
| `/dashboard` | Projects, workflow status, project assistant, downloads, output history and analytics |
| `/dashboard?view=studio&project=<id>` | File explorer, AI edits, preview, version history, GitHub publishing and site deployment |
| `/workspace` | Project context selector, conversation history, message composer and deletion |

Use `npm run lint` and `npm run build` before release. The build runs TypeScript with strict checking. Both `npm run dev` and `npm run build` bundle the isolated preview runtime locally with esbuild. Restart the dev server after changing `src/studio/preview-frame.ts`. The generated runtime stays out of version control.

Preview the compiled client with `npm run preview`. For a local API without a reverse proxy set `$env:VITE_API_URL = "http://127.0.0.1:8000"` **before** building. The default production bundle expects the same-origin `/api` proxy.

Public links use the frontend origin. Local links work only where that server is accessible. The viewer fetches a saved browser bundle from `/sites/<slug>` without credentials. Shared sites and Studio reuse the same sandbox and content security policy. Keep `frame-src 'none'` on the parent document. GitHub pushes use browser requests directly to `https://api.github.com`. Never put a GitHub token in a Vite environment variable.

The interface follows system light, dark and reduced-motion preferences. Enter submits chat messages and Shift+Enter inserts a newline. Escape closes modal dialogs. The client keeps bearer tokens in local storage for compatibility. Avoid third-party scripts, enforce a restrictive production content security policy and sign out on shared devices.
