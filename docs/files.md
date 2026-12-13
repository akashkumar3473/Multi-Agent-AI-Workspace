# File review index

Relative to upstream revision `aff92ba`. A means added, M means modified and D means removed from version control. Generated dependency and bytecode files are grouped. The original local database and reports were preserved.

| Change | Path | Purpose |
|---|---|---|
| A | `.gitignore` | Ignore local configuration, data, caches and generated files |
| M | `README.md` | Setup, technical documentation and verification evidence |
| A | `backend/.env.example` | Blank configuration guide without credentials |
| M | `backend/agents/architect_agent.py` | Retain working adapters, remove three empty unused agent classes |
| D | `backend/agents/coding_agent.py` | Retain working adapters, remove three empty unused agent classes |
| D | `backend/agents/documentation_agent.py` | Retain working adapters, remove three empty unused agent classes |
| M | `backend/agents/research_agent.py` | Retain working adapters, remove three empty unused agent classes |
| D | `backend/agents/testing_agent.py` | Retain working adapters, remove three empty unused agent classes |
| M | `backend/api/agent.py` | Authenticated agent or output operation and request validation |
| M | `backend/api/agent_output.py` | Authenticated agent or output operation and request validation |
| M | `backend/api/assistant.py` | Existing project question flow connected to authorized artifacts |
| M | `backend/api/auth.py` | Registration race handling, JWT login and profile |
| M | `backend/api/chat.py` | Account isolation, atomic replies, duplicate-send guard and bounded history |
| M | `backend/api/export.py` | Confined unique filenames and in-memory ZIP |
| M | `backend/api/project.py` | Owner-bound CRUD, direct projection and running-state checks |
| M | `backend/api/report.py` | Escaped in-memory PDF |
| M | `backend/api/research.py` | Authenticated agent or output operation and request validation |
| M | `backend/api/stream.py` | Authorized progress from persistent state |
| D | `backend/codeforge.db` | Remove database and generated reports from tracking while preserving local files |
| A | `backend/database/add_indexes.py` | Optional additive migration for existing databases |
| M | `backend/database/database.py` | Private configuration, SQLite FK enforcement and pool preflight |
| M | `backend/database/seed_agents.py` | One inventory read per catalog seed |
| M | `backend/dependencies/auth_dependency.py` | Bearer verification and shared project-owner checks |
| M | `backend/main.py` | Startup checks, routing, origin policy and sanitized exceptions |
| M | `backend/models/__init__.py` | Model registry, FK indexes or consistent ORM declarations |
| M | `backend/models/agent.py` | Model registry, FK indexes or consistent ORM declarations |
| M | `backend/models/agent_output.py` | Model registry, FK indexes or consistent ORM declarations |
| M | `backend/models/chat.py` | Model registry, FK indexes or consistent ORM declarations |
| M | `backend/models/chat_message.py` | Model registry, FK indexes or consistent ORM declarations |
| M | `backend/models/project.py` | Model registry, FK indexes or consistent ORM declarations |
| M | `backend/models/user.py` | Model registry, FK indexes or consistent ORM declarations |
| D | `backend/package-lock.json` | Remove unused chart dependency manifests from the Python service |
| D | `backend/package.json` | Remove unused chart dependency manifests from the Python service |
| D | `backend/project_6.pdf` | Remove database and generated reports from tracking while preserving local files |
| D | `backend/project_8.pdf` | Remove database and generated reports from tracking while preserving local files |
| A | `backend/pytest.ini` | Limit collection to the offline suite |
| A | `backend/requirements-dev.txt` | Reproducible runtime and separate test requirements |
| A | `backend/requirements.in` | Reproducible runtime and separate test requirements |
| M | `backend/requirements.txt` | Reproducible runtime and separate test requirements |
| M | `backend/routes/agent_outputs.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/routes/architect.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/routes/coding.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/routes/documentation.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/routes/results.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/routes/testing.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/routes/workflow.py` | Authorized output access or shared workflow and agent delegation |
| M | `backend/schemas/agent_output_schema.py` | Field bounds and response types |
| M | `backend/schemas/assistant.py` | Field bounds and response types |
| M | `backend/schemas/chat_schema.py` | Field bounds and response types |
| M | `backend/schemas/project_schema.py` | Field bounds and response types |
| M | `backend/schemas/user_schema.py` | Field bounds and response types |
| M | `backend/services/agent_runner.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/ai_provider.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/coding_service.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/deepseek_helper.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/documentation_service.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/file_generator.py` | Confine local file writes to their project directory |
| M | `backend/services/gemini_helper.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/gemini_service.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/openai_helper.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/project_generator.py` | Validate local generator paths |
| A | `backend/services/project_workflow.py` | Stage prerequisites, concurrency, failure recovery and publication |
| D | `backend/services/test_gemini.py` | Replaced import-time network call with test fixtures |
| M | `backend/services/testing_service.py` | Provider isolation, returned content, role prompts or context flow |
| M | `backend/services/workflow_engine.py` | Formatting only for legacy unmounted helper |
| D | `backend/test.py` | Replaced side-effect scripts with isolated tests |
| D | `backend/test_gemini.py` | Replaced side-effect scripts with isolated tests |
| D | `backend/test_hash.py` | Replaced side-effect scripts with isolated tests |
| D | `backend/test_project_generator.py` | Replaced side-effect scripts with isolated tests |
| A | `backend/tests/conftest.py` | Offline regression tests and disposable database fixtures |
| A | `backend/tests/test_ai_providers.py` | Offline regression tests and disposable database fixtures |
| A | `backend/tests/test_ai_workflow.py` | Offline regression tests and disposable database fixtures |
| A | `backend/tests/test_api.py` | Offline regression tests and disposable database fixtures |
| A | `backend/tests/test_performance.py` | Offline regression tests and disposable database fixtures |
| M | `backend/utils/auth.py` | One signing and expiry policy, direct bcrypt verification |
| M | `backend/utils/jwt_handler.py` | One signing and expiry policy, direct bcrypt verification |
| M | `backend/websocket_manager.py` | Formatting only for an unused helper, no new route |
| A | `docs/files.md` | Review index |
| A | `docs/measurements.json` | Benchmark batches and audit summaries |
| A | `docs/roadmap.md` | Research and decision support only |
| A | `docs/screens/chat-390.png` | Verified UI screenshot with synthetic data |
| A | `docs/screens/chat.png` | Verified UI screenshot with synthetic data |
| A | `docs/screens/login.png` | Verified UI screenshot with synthetic data |
| A | `docs/screens/outputs.png` | Verified UI screenshot with synthetic data |
| A | `docs/screens/projects-390.png` | Verified UI screenshot with synthetic data |
| A | `docs/screens/projects.png` | Verified UI screenshot with synthetic data |
| A | `docs/verification.md` | Setup, technical documentation and verification evidence |
| M | `frontend/README.md` | Setup, technical documentation and verification evidence |
| M | `frontend/index.html` | Document metadata and referrer policy |
| M | `frontend/package-lock.json` | Audited lockfile, compatible updates and unused library removal |
| M | `frontend/package.json` | Audited lockfile, compatible updates and unused library removal |
| M | `frontend/public/favicon.svg` | Application icon |
| D | `frontend/public/icons.svg` | Unused starter sprite |
| M | `frontend/src/App.tsx` | Reactive private routes and lazy loading |
| D | `frontend/src/assets/hero.png` | Unused starter assets |
| D | `frontend/src/assets/react.svg` | Unused starter assets |
| D | `frontend/src/assets/vite.svg` | Unused starter assets |
| M | `frontend/src/components/AnalyticsDashboard.tsx` | Real project counts, lightweight SVG and step breakdown |
| A | `frontend/src/components/Brand.tsx` | Shared wordmark and original vector symbol |
| M | `frontend/src/components/ExecutionConsole.tsx` | Observed agent stages and parallel progress |
| A | `frontend/src/components/Markdown.tsx` | Safe generated Markdown and code styling |
| M | `frontend/src/components/NotificationCenter.tsx` | Real session activity instead of sample events |
| A | `frontend/src/components/ProjectDetails.tsx` | Project questions, authenticated downloads and output display |
| M | `frontend/src/components/Sidebar.tsx` | Responsive shared navigation and sign-out |
| A | `frontend/src/components/markdown.css` | Safe generated Markdown and code styling |
| M | `frontend/src/index.css` | System themes, reusable controls and responsive layout |
| M | `frontend/src/main.tsx` | Consistent formatting at the existing entry point |
| M | `frontend/src/pages/AIWorkspace.tsx` | Conversation rendering, history batching and keyboard composer |
| M | `frontend/src/pages/Dashboard.tsx` | Projects, management dialogs and per-project views |
| M | `frontend/src/pages/Login.tsx` | Accessible sign-in and registration with original workflow illustration |
| D | `frontend/src/pages/Outputs.tsx` | Remove disconnected placeholder, retain live output view on dashboard |
| D | `frontend/src/pages/Signup.tsx` | Remove empty unused file |
| A | `frontend/src/pages/chat.css` | Responsive page styling |
| A | `frontend/src/pages/dashboard.css` | Responsive page styling |
| A | `frontend/src/pages/useChat.ts` | Isolate conversation requests, mutation guards and retries |
| M | `frontend/src/services/api.ts` | Configurable requests, token updates and error mapping |
| A | `frontend/src/services/projects.ts` | Project mutations, downloads, events and active-only refresh |
| M | `frontend/tsconfig.app.json` | Strict TypeScript checks |
| A | `qa/run_browser.py` | Production-build Chrome regression with an isolated API |
| A | `qa/smoke.mjs` | Production-build Chrome regression with an isolated API |
| D | `test_title_generation.py` | Replaced permissive live test with assertions and mocked responses |
| D | `backend/node_modules/**` (171 files) | Stop tracking a vendored chart library and its unrelated runtime files |
| D | `backend/**/__pycache__/*.pyc` (51 files) | Stop tracking machine-specific bytecode |
