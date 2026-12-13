# Multi-Agent AI Workspace · Engineering report

**13 December 2026** · [Base revision](https://github.com/akashkumar3473/Multi-agent-workspace1/commit/aff92ba) · Local branch `codex/workspace-reliability`

## Executive summary

The three existing routes now support an end-to-end project and conversation flow with authenticated data access, real saved workflow status and responsive layouts. **28 tests passed on SQLite and the same 28 passed on PostgreSQL 18.** The production frontend passed a separate Chrome exercise using a real local API with synthetic model replies. Initial compressed JavaScript fell 43.5% and the median mocked workflow took 30.7% less time. Sign-in Lighthouse performance was 96, down four points from the paired baseline.

**Release decision** — Ready for a private staging review. Public release still needs a review of old data ownership and Git history, deployment controls and a live model compatibility check. No production data was modified, no paid model calls were made and no branch was pushed.

[Run, test and deploy](../README.md) · [Ranked proposals for approval](roadmap.md) · [Raw measurements](measurements.json) · [Changed files](files.md)

![Projects after a synthetic run](screens/projects.png)

## Audit before implementation

The initial audit used the source and route registrations, dependency manifests, project and chat data paths, test scripts and a disposable benchmark. The 320 tracked files included 171 vendored dependency files and 51 compiled Python files. The source of record was React, TypeScript, Vite, Tailwind, Axios, React Router, FastAPI and synchronous SQLAlchemy. Material UI was absent. Development defaulted to SQLite. PostgreSQL was supported through the connection URL. No separate landing, profile, settings or project-generator route was mounted. The API has a profile read. The project assistant had a frontend control but no registered handler.

The mounted orchestration used five sequential stages. The optional seeded catalog contains eight roles. An alternate eight-ID helper and a local file-generation utility were separate from the main workflow. Testing drafted a plan. A timed event stream and hardcoded analytics could indicate work that never occurred. Some original test modules called external vendors or wrote sample files during import, so the baseline used injected fakes and temporary storage. The original production build succeeded with a large-chunk warning. ESLint reported 40 errors. A password hash raised ValueError and each of six initial synthetic runs stored two null responses.

The original Python file pinned 214 packages from a general environment. It omitted direct imports such as ReportLab, email validation and the Gemini SDK. The revised runtime has 28 pins. Shared HTTPX transport replaces eager SDK construction for the same three providers. The optional QA dependencies are separate. The package review found newer compatible releases of Axios, React Router, Vite, ESLint, FastAPI, PyJWT, Pydantic and SQLAlchemy. This revision keeps TypeScript 6 and Node 24. No unrelated major-version migration was needed.

## Interface and architecture

- **Account access.** The sign-in and registration views share a keyboard-accessible form with labels, pending guards, inline errors and password visibility. An expired session returns to sign-in. Changing accounts remounts private views.
- **Projects.** A compact list, creation dialog and detail view replace the long stack of duplicate controls. Project status, recent session events, outputs, PDF, ZIP and project questions are scoped to the selected record. Counts and charts derive from saved records. The database lacks project timestamps, so the invented weekly series became a current-step breakdown.
- **Chat.** A first send can create the conversation. Failed sends keep the draft. History uses a scrolling transcript that first mounts the newest 24 messages and reveals earlier messages in batches. Typing state stays inside the composer. Prior requests cannot replace a subsequently selected chat. The dropdown adds the chosen project brief to the current request.
- **Presentation.** System light/dark themes, reduced motion, visible focus, native dialogs, mobile navigation and scrollable code blocks are shared. The previous UI had no theme switch. No new routes or roadmap controls were added.
- **Loading.** Route, report and Markdown chunks are deferred. The analytics distribution uses a small labeled SVG and numeric legend. Unused Recharts and typography packages, the heavy chart renderer and unmounted starter files were removed. No speculative React memoization was added.
- **Persistence.** Owner and foreign-key indexes support list and output lookups. A typed projection avoids hydrating ORM instances for the project list. Seeding now reads existing names once. The latest usable prerequisites are selected together. PostgreSQL connections are checked on checkout. Model calls release the database session or run between transactions. Data is user-specific and mutable, so there is no shared response cache.
- **Orchestration.** Research and architecture read the same complete brief concurrently. Coding consumes both, testing consumes code, and documentation consumes architecture, code and the test plan. A conditional database update claims each run. All five results are appended atomically on success. Failure leaves previous work intact. The client polls every 2.5 seconds only during active work. The authenticated event stream reads saved state. Short steps can complete between observations.
- **Context and reliability.** Chat sends at most 24 earlier messages and 24,000 history characters. The project assistant uses up to 4,000 characters per artifact. Downstream agents receive bounded excerpts of up to 32,000 code characters and 10,000 for other upstream artifacts, plus a truncation marker when needed. Stored originals remain available. The first reply includes a title when supplied, with a local fallback. The shared client caps connections at 12, uses connect/read/write/pool timeouts of 3/30/5/3 seconds, and allows one connection-establishment retry. These are per-operation limits. Application code does not execute model replies.

[Sign-in](screens/login.png) · [Project outputs](screens/outputs.png) · [Chat](screens/chat.png) · [Mobile projects](screens/projects-390.png) · [Mobile chat](screens/chat-390.png)

## Confirmed defects and evidence

Severity expresses the business impact of the observed code path. Security findings establish missing controls or unsafe handling. They do not establish exploitation or exposure of any specific person's data. Paths below are relative to the indicated application area.

| Severity | Root cause and affected files | Applied fix | Verification |
|---|---|---|---|
| Critical | `backend/api/chat.py` wrote user 1 and listed, read or deleted conversations without ownership. | Validate the account and owner for every operation, including selected project context. | Two-user and unauthenticated HTTP tests on both databases. |
| Critical | `backend/api/{agent,agent_output,report,export,research,stream}.py` and `routes/*.py` lacked consistent authentication or owner checks. | Central dependencies for identity and private records, including the two output-list URLs. | All protected operations reject anonymous calls. Foreign records return 404 before generation. |
| High | `backend/routes/workflow.py` deleted previous results first and persisted failure strings or false success. | Atomic claim and publication, explicit failure status, preserved prior output. | Failure, double-start, prerequisite and full-run tests. |
| High | `services/{testing_service,documentation_service}.py` discarded model returns. Coding ignored research and the workflow used the title alone. | Return text, include the description and pass dependencies explicitly. | Parallel barrier and prompt checks. Null outputs fell from 12 to zero per six runs. |
| High | `utils/auth.py` used incompatible Passlib and bcrypt pins. JWT parsing was duplicated and trusted unverified account state. | Direct bcrypt with legacy checks, registration bounds, one PyJWT validator with required expiry, algorithm allowlist and account match. | Original hashing error reproduced. Registration, login, expiry, bad token and legacy checks now pass. |
| High | `database/database.py`, `api/auth.py`, provider helpers and `main.py` printed configuration or raw errors, swallowed startup failures and allowed wildcard origins with credentials. | Hide parameters, validate configuration, fail startup explicitly, limit CORS and sanitize errors. | Allowed and rejected origins, log and error-body tests, fresh database startup, configuration inspection. |
| High | `api/export.py` used labels as file paths, overwrote repeated outputs and left temporary files. `api/report.py` parsed raw markup and wrote predictable files. | In-memory ZIP/PDF, portable unique names, escaped text and private no-store responses. | Empty and repeated names, markup, archive contents and successful browser downloads. |
| High | `services/*_helper.py` created clients at import, so optional missing credentials could block startup. Provider errors could be returned verbatim. | Skip absent credentials, isolate keys, use pooled HTTP requests, reject empty or truncated output and sanitize failures. | Mock HTTP transports covering all three providers, missing keys, rejected responses and fallback. |
| High | `frontend/src/pages/Dashboard.tsx` called the wrong workflow URL. `backend/api/assistant.py` had no handler for the existing UI. | Corrected `/workflow/run/{id}` and restored the question/answer contract at `/assistant/{id}`. | Browser workflow, five outputs and project answer. API tests verify project-bound content. |
| High | `backend/api/chat.py` committed the user message before the reply, blocked an async route, ignored project selection and mixed the full transcript into each call. | Commit the pair together, use a synchronous route in the worker pool, check context ownership and bound history. | Forced vendor failure, retry, concurrent send rejection, long history and one-call title tests. |
| High | `frontend/src/services/api.ts` and pages hardcoded loopback URLs or bypassed bearer headers. `App.tsx` only read the token during render. | One configured authenticated client for all calls and blob downloads, reactive sessions and guarded 401 handling. | Same-origin production build, download checks and expired session redirect. |
| Medium | `api/stream.py`, `Dashboard.tsx`, `ExecutionConsole.tsx` and `AnalyticsDashboard.tsx` simulated progress and counts. Dashboard polled continuously. | Stored transitions, bounded session log, real counts and active-only polling. | Completed stream test, idle request count and Chrome checks for the dashboard and analytics. |
| Medium | `AIWorkspace.tsx` silently ignored sends without a selected chat, bypassed failure checks and allowed late results to switch context. | Pending locks, abortable history, draft restoration, title update in place and local composer state. | First-send, reload, history selection, failure and deletion flows. |
| Medium | `Login.tsx`, sidebar and project controls used alerts, clickable spans and fixed-width layouts. During redesign the hidden drawer duplicated the history tree. | Real forms, labels, responsive navigation and a single mounted sidebar. | Enter and Escape, four viewport widths, strict element selection and overflow checks. |
| Medium | `backend/test*.py`, `services/test_gemini.py` and `test_title_generation.py` performed import-time work or swallowed failures. README named a nonexistent module. | Replaced with fixture-based tests, temporary storage, an offline browser harness and verified startup instructions. | Pytest, isolated PostgreSQL, Chrome, app import and production build. |

## Performance results

Measurements are local lab results on Windows with Python 3.11.9, Node 24.22, Chrome 159 and Lighthouse 13.8. Both versions used the same machine, temporary fixtures and workload. The application package versions changed. The original backend needed missing runtime imports supplied and the provider boundary stubbed. The revised application used a clean environment from its own requirements. These are comparative development measurements, not capacity guarantees.

| Metric | Original | Revised | Interpretation |
|---|---:|---:|---|
| Initial JavaScript, bytes | 599,764 | 341,110 | 43.1% smaller |
| Initial JavaScript, gzip bytes | 193,086 | 109,002 | 43.5% smaller |
| All JS chunks, bytes | 599,764 | 484,072 | 19.3% smaller |
| All JS chunks, gzip bytes | 193,086 | 153,836 | 20.3% smaller |
| Project-list requests in 6.6 idle seconds | 4 | 1 | Initial request only |
| Mobile sign-in performance | 100 | 96 | Three-run medians, target 90 reached |
| Mobile sign-in accessibility | 96 | 100 | Automated checks only |
| Largest Contentful Paint | 776 ms | 763 ms | Below 2.5 seconds |
| Cumulative Layout Shift | 0 | 0 | Below 0.1 |
| Total Blocking Time | 90.5 ms | 217 ms | Regressed in this sample |
| Longest observed interaction event | 32 ms | 80 ms | A short scripted sample. Field INP remains unknown. |
| Health median / p95 | 3.41 / 4.93 ms | 2.72 / 5.33 ms | Now checks the database. Tail latency rose slightly. |
| List 50 of 25,000 projects, median / p95 | 13.72 / 16.62 ms | 6.57 / 8.38 ms | 52.1% lower median |
| First chat send, total | 222.37 ms | 122.53 ms | 2 → 1 successful provider calls in the mock |
| First send, mock wait / app processing | 161.13 / 60.85 ms | 80.48 / 42.25 ms | SQL statements rose from 7 to 8 with access and concurrency checks |
| Five-stage workflow, total | 651.07 ms | 451.37 ms | Five mock calls in both versions |
| Workflow, mock wait / app processing | 402.23 / 249.19 ms | 322.45 / 128.29 ms | SQL statements fell from 22 to 12 |

**Method.** The same gzip function was applied to each built script. The static builds were served over loopback. Sign-in had three mobile Lighthouse navigations per version. Performance scores were 92/100/100 and 96/97/94. An earlier baseline during installation scored 85/86/95. Scheduling on this shared machine varied, so a four-point difference is not a stable estimate. The interaction probe typed an email and toggled registration on a 390 px viewport. A short event trace cannot establish real-world INP. Only the public sign-in route received Lighthouse scoring.

For each API version the benchmark ran three batches in A/B/B/A/A/B order through FastAPI TestClient with a fresh SQLite file. Each batch discarded five warm-up reads and measured 50 reads per route. It discarded one warm-up and measured five chat sends and five workflows. The table reports medians of batch medians or batch p95s. Each synthetic call slept for 80 ms. Provider wait is the measured union of the call intervals, counting overlap once. Application processing is elapsed time outside those intervals including the test harness. Components are aggregated independently. Real provider latency, rate limits, model quality, token counts and billing were not measured. The preliminary audit occurred under installation load and is excluded from this comparison.

## Validation and security boundaries

- **Frontend passed.** Fresh npm installation, TypeScript project build with strict mode, ESLint and Vite production build. Original lint had 40 errors. Final lint reported none. The original npm audit reported 25 findings, including one critical finding in cross-spawn. The revised lockfile audit reported zero.
- **Backend passed.** 28 tests per engine on temporary SQLite and a separate password-protected PostgreSQL 18 cluster. The suite covers the 31 application HTTP operations in the OpenAPI schema, including protected downloads, streams, the agent catalog, all five agent routes, account isolation and output aliases. Both test databases were disposable. Ruff checks for imports, modern syntax and common correctness issues passed. The client could be initialized and closed without contacting a provider.
- **Dependencies.** The original pinned Python list produced 380 advisory matches across 36 packages, many unused by the app. pip-audit found no known advisories among the 28 new runtime pins or all 37 installed runtime and test packages. The resolver reported compatible installations. Advisory matches do not measure reachable defects or prove the absence of other vulnerabilities.
- **Browser passed.** Production build and a live local FastAPI instance with an offline model fixture. Registration, sign-in, double-click protection, project creation, workflow, five results, project questions, both downloads, output selection, charts, chat history, failed send, deletion and expired session were exercised. The desktop flow used 1440×930. Layout checks also ran at 768×1024, 390×844 and 320×700. The normal path emitted no console errors or warnings. An intentional provider failure and an invalid token produced the expected 503 and 401. Server logs showed normal shutdown. The QA runner blocks other browser origins.
- **Defensive scope.** Authorization follows [OWASP access-control guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). Queries use SQLAlchemy bindings, generated Markdown does not enable raw HTML or remote image loading, PDF text is escaped and local generation checks path containment. Model instructions and supplied content are separated. Prompt injection remains a risk as described by [OWASP](https://owasp.org/www-project-top-10-for-large-language-model-applications/). No generated commands are executed.

## Remaining work before a public release

1. **Review old data first.** The upstream Git history contains a database and two PDF exports. The branch untracks the files and preserves the original local copies. It does not erase history. Determine whether private data was published, restrict access as appropriate, rotate any exposed secrets and handle any history cleanup separately. Never import old chat rows into a public instance without resolving ownership. Historical account 1 assignments are ambiguous.
2. **Validate each approved vendor in staging.** [Google documents the Gemini 2.5 Flash replacement](https://ai.google.dev/gemini-api/docs/deprecations) and [DeepSeek specifies the current Flash alias](https://api-docs.deepseek.com/). The branch keeps the existing OpenAI default configurable. [OpenAI lists 14 January 2027 for retirement of gpt-4.1-mini](https://developers.openai.com/api/docs/deprecations). Validate a replacement before that date. Configure only vendors approved to receive the same data on fallback.
3. **Test the deployment boundary.** No public deployment, real credentials, remote PostgreSQL migration, paid generation, high-concurrency soak, production reverse proxy, physical mobile device, Safari, Firefox, assistive technology session or field vital collection was performed. Configure request and spending limits, strong TLS and content security policy. Browser local storage remains readable by same-origin scripts. Do not record query strings for the legacy chat stream.
4. **Monitor operational risks.** Running state survives a worker crash and can require manual recovery. A double-send guard is process-local. PostgreSQL checks for stale conversation history before committing. Separate workers may still incur duplicate inference cost. Large histories and exports still fetch complete saved data and in-memory PDF/ZIP generation consumes memory proportional to output. Earlier outputs are retained on successful reruns. Plan storage retention with the owner.
5. **Preserve scope.** The dormant WebSocket code was never mounted under normal startup and has no frontend subscriber. The live status interface uses authenticated HTTP. Opening a new socket or adding persistence for real-time replay would require a separate design decision. Future work is described only in the [16-proposal roadmap](roadmap.md).

Use [the launch guide](../README.md) for environment variables, optional additive indexes, test commands, reverse proxy details and rollback precautions.
