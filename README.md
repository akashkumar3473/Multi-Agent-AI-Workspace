# CodeForge AI · Multi-Agent AI Workspace

Turn a project brief into editable frontend files. Five AI agents research the idea, design the architecture, generate code, draft a test plan and write documentation. Open the result in Project Studio to edit files and preview changes in the browser.

**[Run locally](#start-locally) · [Explore the workflow](backend/services/project_workflow.py) · [Verify the build](#verify)**

## Try the focus timer demo

After [starting the app](#start-locally), choose **Watch demo** on the home page. The [guided sample](frontend/src/pages/StudioTour.tsx) follows a 25-minute focus timer from the brief to `Timer.jsx`, a preview and a saved version. It uses sample content and requires no account or model key.

To try a live run, configure a model provider, sign in and create a project with this brief:

> Build a 25-minute focus timer with a circular countdown, pause and reset controls, and a dark background.

Open Studio and check the result yourself. Pause the timer for five seconds, confirm the time stays fixed, then reset it to 25:00. The testing agent proposes checks. It does not execute them.

## What happens if an agent fails?

Suppose research finishes while architecture times out. The FastAPI backend saves the research result. Choose **Resume workflow** to retry architecture and continue with coding, testing and documentation. The previous complete result stays visible until all five new outputs are ready.

- **Concurrency.** [Research and architecture](backend/services/project_workflow.py) run in two worker threads. The coordinating thread writes checkpoints so workers never share a database session.
- **Recovery.** Each successful stage commits before the next model call. A final transaction publishes all five outputs together and clears the checkpoints.
- **Verification.** The [browser test harness](qa/run_browser.py) uses a temporary SQLite database and simulated model replies. It exercises app behavior independently of model quality.

## Find your way around

- The public home page includes a sample project walkthrough. Choose **Watch demo** to see the workflow without signing in or consuming AI requests. Choose **Get started** to register or **Sign in** to return to your workspace.
- Bookmark `/?auth=signin` or `/?auth=register` to open either form directly. Signed-in visitors go straight to Projects. Shared frontend links using `/?site=…` stay independent of sign-in.
- On **Projects**, type an idea or attach a plain text or Markdown brief. Review the description, name the project and choose **Create project**. The brief stays in the browser until you submit it.
- Search titles and descriptions, filter by status, or star a project for **Favorites**. Switch between grid and list. Choose **Preview** to open saved or generated frontend files directly from a card.
- Press **Ctrl+K** or **Cmd+K** for quick search. From the dashboard, search for a project by name to open it in Studio. On a phone, use the magnifying glass in the header and the four navigation links at the bottom.
- Choose **Appearance** from the sidebar or mobile menu. Theme, starred project IDs, layout and sidebar preferences stay in this browser. They do not sync between devices.

## Edit and preview a project

Choose **Open studio** on a project or in its details. Studio opens your saved files or extracts recognizable files from the latest Coding Agent response. For a project without usable files, choose **Add starter page** or create a file. Older responses may have missing files or imports. The complete original response is still available in Agent outputs.

- **Files** lets you browse, create, rename, move and delete text files. Enter a path such as `src/styles.css` to create folders. Update imports after moving files.
- **Code** supports syntax highlighting, search, undo and redo. **Suggest edit** sends the open file, its path and your instructions to the configured free AI providers. Remove secrets first. Retries and provider switches count toward your daily allowance. Review the highlighted changes and choose **Apply changes** or **Discard**. AI editing accepts files up to 40,000 characters and instructions up to 4,000 characters.
- **Preview** reflects unsaved changes. Use **Split** on larger screens or switch tabs on a phone. Test different widths with the desktop, tablet and mobile controls. The isolated preview supports HTML, CSS, JavaScript, React, JSX/TSX and local imports. It restricts external resources and network calls. It cannot run a backend, install packages or check TypeScript types. Use sample data for pages that normally need a server.
- **Save all** or Ctrl/Cmd+S stores a working copy on the server. Save before leaving or signing out. Each project supports 100 text files, 200,000 characters per file and 1 million characters total. If another tab has saved changes, copy your local edits before reloading. **Download ZIP** exports the project files. Inspect generated code before running it outside the preview.

Pages that reference the Tailwind browser CDN use the bundled Tailwind utilities in Studio. Other external scripts are skipped. Preview code can use temporary `localStorage` and `sessionStorage` for interactions like a game theme. These reset when the preview reloads and are separate from your account and saved project files.

Rerunning the workflow leaves the saved working copy intact. Reopen Studio and choose **Load generated files** to replace the open files with the latest generated version. This discards unsaved edits after confirmation. Choose **Save all** to keep the imported files as a new version.

In Studio, filter the file tree with **Find a file**. Closing a tab keeps its edits in the working copy until you save or leave. On larger screens, drag the divider or focus it and use the arrow keys to resize the split. Double-click the divider or press Enter to reset it.

## Use Project AI

Open **Studio → Project AI**. Expand **Project files** on a phone. The selection prioritizes the active file and its preview dependencies. Check the list before sending anything. Unsaved editor content is included. Select up to 12 eligible frontend, JSON or Markdown files, with at most 40,000 characters per file and 60,000 total. Remove secrets first. Studio filters private paths, backend files, lockfiles and recognizable credentials. Files that remain unchecked stay out of the AI request.

| Tool | How to use it |
| --- | --- |
| Chat | Ask where a feature is implemented, then ask follow-up questions. Requests can include the six most recent messages. Changing the selected files clears the current conversation. |
| Edit | Describe a change spanning multiple files. Select each filename in the proposal to inspect its diff. Up to six files can be changed or added together. |
| Fix | Describe a bug or select **Fix across files** on a console error. Check the diagnostic and file selection, then choose **Propose fix**. |
| Tests | **Run checks** compiles the preview and checks startup locally. **Generate and run** asks a free model for up to 12 steps and runs them in a temporary browser sandbox. Check **Require these steps for future proposals** to use them as regression tests for that page. |
| Review | Choose **Review code** for findings with severity, file and line. Open the file or choose **Prepare fix** to bring a finding into Fix. |

For example, select a counter's HTML and JavaScript files. Under **Tests**, ask to click the increment button twice and check that the total reads 2. Tests can check elements and text and click supported buttons outside forms and links. They cannot run a backend, install dependencies, execute a test script from AI or prove all application behavior.

Edits and fixes run against a temporary copy of the open project. Studio checks preview compilation, imports, startup and applicable test steps. A failed proposal can trigger one retry from the original selection. Only the failure category is added to the retry. The free provider policy and daily quota apply to every model request, including retries and provider switches. Rerunning existing checks locally uses no AI quota.

**Apply changes** updates the editor as one group. **Save all** creates a saved version. **Roll back AI changes** restores the previous contents of affected files and removes files created by that proposal. It preserves unrelated work and stops if affected files changed again. Save the rollback to keep it. Chat, generated checks and the last ten groups of changes are held in this Studio session. After reloading, use **Version history** for saved versions. No AI action pushes to GitHub or publishes a site.

## Debug the live preview

Open **Split** or **Preview** in Studio. Expand **Console** below the page to see logs, warnings and errors as you interact with the project. Select the error or warning count to filter the list. Select the same count again to see all messages. **Clear console** clears the current list. Refreshing the preview or rebuilding after an edit starts a new list.

Studio opens the console for compiler failures, unresolved imports, JavaScript exceptions, unhandled promise rejections and explicit console errors. Select a filename to open the source. When Studio can identify the affected frontend file, select **Fix with AI**.

1. Studio checks the proposed file for formatting, syntax and import errors, then runs the preview in a temporary sandbox. For an error triggered by a simple button with an ID, Studio also tries that click once in the sandbox. It skips links and form buttons.
2. If the proposal is unchanged, incomplete or fails a check, Studio can request **one retry** using the original file and the failure category. Select **Cancel check** to stop. If both attempts fail, your files stay unchanged.
3. Review the preview and retest the failing interaction. On a phone, use **Review fix** to inspect the changes. Choose **Keep fix** or **Discard fix**. You can undo an accepted fix. Choose **Save all** to create a version. GitHub and published sites stay unchanged.

Detection and validation run locally. **Fix with AI** sends the named file (up to 40,000 characters) and one diagnostic (up to 1,000 characters) to the configured free providers. Remove secrets first. Each provider request, including retries and provider switches, counts toward your daily limit. Canceling cannot refund requests already sent. Studio limits bursts and keeps the latest 100 console entries in memory. Published pages do not report messages to Studio.

Preview checks cover startup and limited button interactions. They can miss delayed errors and logic bugs and cannot diagnose a Python server. If an error has no reliable source file, use **AI edit** on the relevant file.

## Restore or publish a project

Studio keeps projects private until you choose to share them. Saving, pushing to GitHub and deploying a site are independent actions.

### Version history

**Save all** records a version. Open **Version history**, select a previous version, and expand a file to compare its current and earlier contents. **Restore version** saves the earlier files as a new version. Save pending edits first. Studio retains the newest 20 versions per project, including the current version. The initial generated files appear as v0 when available. Existing projects start with their last saved copy. Earlier overwritten files cannot be recovered. Download a ZIP for long-term backup.

### GitHub

1. Initialize a personal GitHub repository with a README. Choose a repository you own without GitHub Actions workflows or paid integrations.
2. Select **GitHub** in Studio. Enter `owner/repository` or its GitHub URL. Use the link to create a short-lived [fine-grained access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens). Select only this repository and grant **Contents** read and write access.
3. Enter the token in the GitHub dialog. It goes directly from your browser to GitHub. CodeForge does not save it. **Review push** checks the repository, its visibility and the file list. Review all files for secrets, including backend files. Automated checks can miss credentials. Public repositories expose the branch to everyone.
4. **Push to new branch** creates a `codeforge/…` branch from the reviewed commit with your project files. Other paths and existing branches stay intact. Use **View branch** to review the commit in GitHub. You can revoke your token after the push.

### One-click site deployment

Check the page in **Preview**, then open **Deploy**. Review the entry file and browser modules. If you have multiple HTML pages, open the one you want first. Select **Deploy site** to get a public link. Anyone with the link can view and copy the compiled frontend without signing in. Remove sensitive content before sharing. The link serves a single page with the same sandbox and limitations as Preview. It supports a compiled bundle of up to 2 MB and cannot run backend code or call remote APIs.

**Update site** replaces the public copy while keeping the URL. **Unpublish** revokes it for future visitors. Already loaded pages or copies may remain. Deploying again creates a different link. Deleting a project also deletes its history and site. No GitHub account, separate hosting service or AI calls are required for site links. Links rely on the workspace server and database. [Render free limits](https://render.com/docs/free) apply, including database expiry. Keep backups outside the service.

## Create a project by voice

Open **New project** in a browser that supports [speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) over HTTPS or localhost. Choose the spoken language, then select **Dictate** beside the title or description. Allow microphone access when prompted. Pause after the title or press **Stop** when finished. You can dictate again to add more text. Review both fields and select **Create project** to save.

The browser may send audio to its speech service. CodeForge receives only the title and description when you submit the form. Dictation requires no additional API key and uses no workspace AI requests. Closing the dialog or hiding the tab stops listening. If recognition is unavailable or blocked, both fields still accept typed input.

## Start locally

Use Python 3.11 and Node.js 24 with npm. The commands below use PowerShell from a clean checkout. Start the backend in one terminal.

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
$env:SECRET_KEY = .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

The command generates a private per-session signing key. To retain sessions across restarts, provide a stable random key via a secret manager or a private `backend/.env` based on [.env.example](backend/.env.example). Keep the generated value private. Only the backend reads model credentials. Add at least one provider key to enable model calls. Without one, sign-in, project management and reading saved content work, while generation returns HTTP 503.

Start the frontend in another terminal from the checkout root.

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open [the app](http://localhost:5173). [Health](http://127.0.0.1:8000/health) checks database connectivity. [Swagger](http://127.0.0.1:8000/docs) describes the API. To populate the existing optional eight-role agent catalog, run `.\.venv\Scripts\python.exe -m database.seed_agents` in another backend terminal with the same database configuration after initial startup. The five-stage workflow works without seeding.

## Configuration and upgrades

| Setting | Behavior |
| --- | --- |
| `DATABASE_URL` | Defaults to a fresh `sqlite:///./workspace.db` relative to the backend working directory. For PostgreSQL use a private SQLAlchemy URL with the psycopg2 driver, TLS and a dedicated database role. |
| `SECRET_KEY` and `ALGORITHM` | Required secret, at least 32, 48 or 64 bytes for HS256, HS384 or HS512 respectively. HS256 is the default. Tokens expire after 24 hours. Changing keys signs out previous sessions. |
| `CORS_ORIGINS` | Comma-separated exact browser origins. Development permits localhost and 127.0.0.1 on ports 5173 and 4173. Use the deployed HTTPS origin in production. |
| `GEMINI_API_KEY` and `GEMINI_FREE_TIER_CONFIRMED=true` | First choice is [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite). Use a Google project with billing disabled. |
| `GROQ_API_KEY` and `GROQ_FREE_TIER_CONFIRMED=true` | First backup is [GPT-OSS 120B hosted by Groq](https://console.groq.com/docs/rate-limits) on a Free organization. |
| `OPENROUTER_API_KEY` | Last backup uses [openrouter/free](https://openrouter.ai/docs/guides/routing/routers/free-router) with zero maximum input, output and request prices. The selected free model can vary. |
| `AI_DAILY_REQUEST_LIMIT` | Defaults to 100 outbound attempts per account per UTC day. Use 0 to track without enforcing an account limit. Negative or invalid values prevent startup. |
| `VITE_API_URL` | Public build-time URL. Development defaults to `http://127.0.0.1:8000`. Production uses `/api` unless overridden before building. Never put private settings in Vite variables. |

Only configure providers approved to receive your data. Fallback can send the same prompt, project details and prior agent results to another configured provider. Direct OpenAI and DeepSeek keys and model overrides are ignored. The app skips missing keys and unconfirmed plans. If no eligible key remains, it stops before changing the project.

The confirmation flags record the owner's plan check. They cannot detect a later billing change. Remove the corresponding flag before upgrading an account. On Render, set these values privately in the web service environment, then save and deploy. Free quotas, token limits and outages can still interrupt a run.

Before upgrading, back up the database and copy any old checkout-local `codeforge.db`, reports and generated files outside Git. The new branch stops tracking the old database and PDF files. Prior Git history still contains them. Restrict access and review historical exposure before publishing. Reconcile historical chats privately before connecting an old database. Previous versions assigned every conversation to account 1, so the correct owner cannot be inferred. No automatic reassignment or deletion is performed. To use an existing reviewed database set `DATABASE_URL` explicitly.

New databases receive indexes on table creation. For existing databases, review [the additive index script](backend/database/add_indexes.py), take a backup and schedule a maintenance window. Run `python -m database.add_indexes` from the activated backend environment with the intended database selected. It creates missing indexes only and can be run twice. Index builds can temporarily block writes. API startup creates `workflow_checkpoints`, `workflow_states` and `ai_usage` if absent. Existing tables and published outputs are preserved.

## Daily usage and recovery

The dashboard shows remaining requests and the next reset in local time. The allowance resets at midnight UTC (5:30 AM in India). A workflow normally uses five requests. Every outbound attempt counts, including retries, fallback calls, chat and project questions. Skipped providers and reused checkpoints cost no requests. The account allowance is separate from each provider's shared limits.

- Authenticated `GET /quota` returns `used`, `limit`, `remaining` and `resets_at`. With tracking only, limit and remaining are null. The database keeps one counter per user. Concurrent workers share the same allowance.
- Reaching the account limit returns HTTP 429 with `ai_quota_exceeded`. A provider rate limit returns HTTP 503 with `ai_rate_limited` when all eligible providers are waiting. Responses include `Retry-After` in seconds when known. Each worker remembers rate limits for up to 24 hours and skips affected keys during that time. A restart clears those temporary cooldowns.
- After ten minutes without a provider attempt, retry or saved step, the next project list or run request marks the inactive run interrupted. The next run can reuse its checkpoints. Late responses cannot overwrite the new run. A pre-upgrade running project gets a ten-minute grace period on first startup.
- The dashboard reconnects after transient polling failures and checks the server after an uncertain workflow request. It never resubmits the workflow automatically. A manual resume uses the same endpoint and skips completed steps.

## Layout and behavior

- `frontend/src/pages` contains the three existing routes. Registration shares the sign-in route. The dashboard uses query parameters for its existing outputs and analytics views.
- `frontend/src/services` owns the HTTP client, session and project operations. Components cover navigation, the workflow, events, charts and Markdown.
- `backend/main.py` mounts FastAPI routers in `api` and `routes`. `models`, `schemas`, `database`, `utils` and `dependencies` handle persistence, validation and authentication.
- `backend/services/project_workflow.py` runs research and architecture concurrently, then coding, testing and documentation in dependency order. Each success is saved privately, including a parallel agent whose partner failed. Choose **Resume workflow** to reuse saved steps after a failure or reload. The same workflow POST automatically resumes incomplete work. If there are no saved steps, use **Run workflow** to start from the beginning. **Run again** after completion starts a fresh attempt.
- All five results are published together. A failed run leaves previous outputs, ZIPs and reports intact. Successful publication or project deletion clears its checkpoints. The dashboard shows the last provider and automatic retry count for each step. The project list returns saved step names, attempt metadata and a safe failure code. Draft text remains private until publication.
- `backend/services/ai_provider.py` allows up to three shared retries per agent on temporary network or service errors. Delays start at 2, 4 and 8 seconds with jitter. A long Retry-After or exhausted retry window skips to the next eligible provider. Rate limits with another free option trigger immediate fallback. Explicit content blocks stop generation. Partial answers never become checkpoints.
- `backend/tests` exercises routes and service behavior without paid requests. `generated_projects/ResumeBuilder` is an existing sample, separate from the live workflow.

### API compatibility

Supply `Authorization: Bearer <access_token>` on private requests, including downloads and streams. Browser clients should use authenticated fetch for streams. The existing project workflow is `POST /workflow/run/{project_id}`. The project assistant accepts `POST /assistant/{project_id}` with a question. Chat project context applies to the current send. A token without a valid account returns 401. Missing or foreign records return 404, concurrent work can return 409, invalid input returns 422, and provider unavailability returns 503. The combined opening phase is labeled `Research + Architecture`. Clients should also handle `Failed`.

## Verify

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pytest -q
Set-Location ../frontend
npm run lint
npx tsc --build --force
npm run build
npm audit
```

The default tests use temporary SQLite. For PostgreSQL set `TEST_DATABASE_URL` to a disposable test database only. Tests create and drop a random private schema in that database. Never point tests at application data.

### Browser regression

Build with the default same-origin API path. In the checkout root run the following commands to use a local Chrome installation and a disposable backend. The tests use simulated AI responses and exercise file operations, isolated preview, AI review, saving, source export and mobile layouts. The QA dependency is separate from both application environments. On other platforms set `CHROME_PATH` to the browser executable.

```powershell
npm install --prefix qa --no-save --no-package-lock playwright-core@1.66.0
.\backend\.venv\Scripts\python.exe qa/run_browser.py
```

## Deploy

1. Build the frontend and serve `frontend/dist` over HTTPS with SPA fallback to `index.html`. Cache hashed assets and revalidate the HTML. Proxy `/api/` to the backend, stripping that prefix before forwarding. Alternatively set `VITE_API_URL` before the build and allow that frontend origin on the API.
2. In `backend`, install `requirements.txt` into an isolated runtime, configure secrets and PostgreSQL, and launch `python -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log` behind the proxy. Bind to a private service interface when deploying in separate containers. Start with one worker and size the SQLAlchemy pool against the database connection budget before scaling.
3. Enforce HTTPS, response security headers, body-size limits, account/IP rate limits and provider spending limits at the deployment boundary. Suppress query strings, credentials, prompts and bodies in logs, especially for the legacy GET chat stream. Disable proxy buffering on event streams. Align proxy timeouts with long-running workflow requests and avoid automatic POST retries.
4. Validate the health endpoint, a test account, data isolation, exports and a cost-approved live model smoke test in staging. Monitor failed generations, disk growth and stuck runs. Check the project list again after the ten-minute recovery window if a worker exits during a run.
5. Keep the previous build and a current database backup. Roll back application artifacts together. Keep the new indexes in place and preserve user data. Avoid restoring the older unauthenticated release on a public network.

[Frontend notes](frontend/README.md) · [Verification report](docs/verification.md) · [Proposals awaiting approval](docs/roadmap.md)
