# Product roadmap for 2026 and beyond

**For approval only.** None of these proposals is implemented or installed. This review compares the source at `aff92ba` and the revised working branch. Provider documentation is evidence that a pattern is available. It does not establish customer demand or market share.

## Where the product stands

The workspace already stores projects and chat history, offers project-scoped answers, uses fixed provider fallback and runs five text-generation stages. It has an optional catalog of eight preset roles, progress and status views, and export files. Analytics show project counts. The testing agent proposes tests. An older helper can create local files. No live route builds, runs or deploys those files. Packages listed in the old Python environment are not evidence of implemented retrieval, MCP connections or agent orchestration by a third-party framework.

## Priority and effort

Each idea earns 1–5 for user value (V, 35%), practicality (P, 25%), innovation for this workspace (I, 20%) and ease of delivery (E, 20%). Higher is better. The weighted result is out of 5. Ties favor the idea that supports more subsequent work. These are engineering judgments for a small team, not measured customer preferences.

| Rank | Proposal | Priority | V/P/I/E | Score | Engineer-days |
|---:|---|---|:---:|---:|---:|
| 1 | Per-project cost and latency budgets | High | 5/5/4/4 | 4.60 | 5–8 |
| 2 | Workflow acceptance tests | High | 5/4/4/5 | 4.55 | 6–10 |
| 3 | Review checkpoints | High | 5/4/5/4 | 4.55 | 8–14 |
| 4 | Versioned prompt releases | High | 4/5/4/5 | 4.45 | 4–7 |
| 5 | Resumable runs and targeted retries | Medium | 5/4/5/3 | 4.35 | 10–16 |
| 6 | Project retrieval with citations | Medium | 5/4/5/3 | 4.35 | 10–18 |
| 7 | Cross-agent consistency review | Medium | 5/3/5/4 | 4.30 | 8–14 |
| 8 | Repository-linked change proposals | Medium | 5/4/4/3 | 4.15 | 12–20 |
| 9 | Evidence-linked project memory | Medium | 4/4/4/4 | 4.00 | 7–12 |
| 10 | Isolated execution of generated tests | Medium | 5/3/5/2 | 3.90 | 18–30 |
| 11 | Measured model routing | Explore | 4/4/4/3 | 3.80 | 9–15 |
| 12 | Visual run inspection | Explore | 4/3/4/4 | 3.75 | 8–14 |
| 13 | Screenshot-to-requirement review | Explore | 4/3/4/3 | 3.55 | 7–12 |
| 14 | Read-only MCP connections | Explore | 4/3/4/2 | 3.35 | 12–22 |
| 15 | Private model profiles | Explore | 4/3/3/3 | 3.35 | 12–20 |
| 16 | Time-limited project previews | Explore | 4/3/3/2 | 3.15 | 14–24 |

Effort includes a reviewed first release and regression checks by one experienced engineer. Dollar ranges are **incremental monthly planning allowances in USD**, assuming 20 active users, 100 five-stage runs and 1,000 chat turns per month on existing hosting unless an item gives another assumption. They exclude labor, taxes and current inference fees. API consumption is given separately in units. Price it using the selected vendor's input and output rates, including retries. These amounts are estimates, not supplier quotes.

## Suggested sequence after approval

1. **Establish evidence.** Start with budgets, acceptance tests and prompt versions. Measure cost per accepted project and the percentage of projects meeting a predefined checklist.
2. **Make failures recoverable.** Start with resumable state, then add owner review checkpoints. Measure repeat calls after an interruption. Review checkpoints rank highly but depend on durable state.
3. **Improve project accuracy.** Pilot cited retrieval and cross-agent review on an approved repository. Measure citation correctness and confirmed mismatches before adding memory or repository writes.
4. **Expand only after a separate risk review.** Explore model selection, historical traces and read-only integrations. Require an isolation review before execution or previews. Validate data residency and capacity before offering private inference.

## Proposal details

### 1. Per-project cost and latency budgets

**High priority · Low–medium complexity · 5–8 engineer-days**

Record model, usage, latency and fallback attempts by stage, and estimate the next run against a project limit. See whether a failed coding stage consumed most of a customer’s monthly budget.

**Why now** — Vendors now offer cost-sensitive routing, so a stage-level usage baseline is essential for comparing options. [Bedrock routing and model costs](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-routing.html)

**Value** — Users can choose when to rerun. Operators can price plans around actual costs. **Distinctive approach** — Attribute expensive retries and discarded outputs to the exact agent, beyond the current project counts.

**Technology** — Provider usage fields, PostgreSQL aggregates and rate tables. **Monthly infrastructure and API impact** — $0–15 for aggregates. No extra generation calls. Pricing data must be maintained.

**Security and performance** — Keep prompts out of billing data. Isolate counters by owner and batch writes to keep the request path short.

### 2. Workflow acceptance tests

**High priority · Medium complexity · 6–10 engineer-days**

Build a scored set of project briefs with expected files, interfaces and acceptance criteria. Compare each stage and the final package when a prompt or model changes. Run a calendar brief before switching a model. Flag a missing timezone test even when the text reads well.

**Why now** — Workflow-level evaluations make multi-step quality measurable as the provider lineup changes. [OpenAI workflow evaluation](https://developers.openai.com/api/docs/guides/agent-evals)

**Value** — Expose a quality regression before it reaches users. Teams can release updates with fewer manual reviews. **Distinctive approach** — Score whether the architecture, code, test plan and README agree on the same requirements.

**Technology** — Python fixtures, JSON schema checks, optional model grader. **Monthly infrastructure and API impact** — $0–20 for CI and storage, plus up to 250 grader calls for 50 five-stage cases. Replaying all 50 briefs adds 250 generation calls.

**Security and performance** — Redact examples, separate reference answers from model context and run the suite outside interactive traffic.

### 3. Review checkpoints

**High priority · Medium complexity · 8–14 engineer-days**

Let a person accept or revise research and architecture before code generation proceeds. A technical lead rejects a paid third-party service before the coding step depends on it.

**Why now** — Agent frameworks support pausing for human input before expensive or consequential steps. [LangGraph human interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts)

**Value** — Teams avoid paying for downstream work on an unsuitable design. **Distinctive approach** — One decision can validate the two independent opening reports together.

**Technology** — Persisted run state, authenticated decisions and revision hashes. **Monthly infrastructure and API impact** — $0–20 for state. No model calls while paused. Revisions cost one or more repeated stages.

**Security and performance** — Bind each decision to a user, project and snapshot. Release connections during the pause and expire old approvals.

### 4. Versioned prompt releases

**High priority · Low–medium complexity · 4–7 engineer-days**

Track each agent’s instructions, model settings and evaluation results together with an approval and rollback history. Revert a documentation prompt that omits installation steps while leaving the other agents unchanged.

**Why now** — Prompt changes can alter several downstream stages. Versioned prompts make those experiments easier to audit. [OpenAI prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)

**Value** — Shorter recovery time and repeatable outputs make changes easier to review. **Distinctive approach** — Freeze five compatible prompts as one release and identify the exact stage that changed.

**Technology** — Git-backed templates, immutable identifiers and evaluation fixtures. **Monthly infrastructure and API impact** — $0–10 for storage. No extra model calls except optional evaluation runs.

**Security and performance** — Restrict edits and protect confidential templates. Cache approved versions by immutable ID.

### 5. Resumable runs and targeted retries

**Medium priority · Medium–high complexity · 10–16 engineer-days**

Store durable checkpoints and dependency versions so a stopped run can resume from the last successful stage. When a vendor times out on documentation, regenerate only the README.

**Why now** — Checkpointed execution can recover from interruptions in longer tasks. [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/durable-execution)

**Value** — Less repeated work and faster recovery after a restart. **Distinctive approach** — Invalidate only the work affected by a changed upstream artifact.

**Technology** — PostgreSQL transactions, idempotency keys and a bounded worker. **Monthly infrastructure and API impact** — $5–45 for worker time and storage. One documentation retry could replace five model calls.

**Security and performance** — Protect stored outputs, limit retention and reject stale dependencies. Checkpoint writes add small per-stage overhead.

### 6. Project retrieval with citations

**Medium priority · Medium–high complexity · 10–18 engineer-days**

Retrieve relevant passages from approved specifications and project files with document links and source versions. Ask which requirement justifies a retention rule and open the relevant paragraph.

**Why now** — Hosted retrieval tools can search project material beyond the last few chat turns. [OpenAI file search](https://developers.openai.com/api/docs/guides/tools-file-search)

**Value** — Users can verify answers and reuse existing knowledge without pasting entire documents. **Distinctive approach** — Carry the same requirement references through the design, implementation and test plan.

**Technology** — Document parsers, access-filtered full-text search or pgvector and embeddings. **Monthly infrastructure and API impact** — $10–70 for storage and search. Embed changed chunks once, then allow one query embedding and limited retrieved tokens per question.

**Security and performance** — Apply access checks before retrieval, remove deleted content and treat document instructions as untrusted. Cap retrieved passages.

### 7. Cross-agent consistency review

**Medium priority · Medium complexity · 8–14 engineer-days**

Compare generated API routes, data shapes and error cases across source files, tests and docs. Present discrepancies with evidence. Find a React client posting to a path that FastAPI never registered.

**Why now** — Code review agents already inspect proposed changes. This project also has plans and API contracts to check. [GitHub AI code review](https://docs.github.com/en/copilot/concepts/agents/code-review)

**Value** — Developers spend less time debugging generated integration mismatches. **Distinctive approach** — Check agreement between generated artifacts, including contracts that a single-file review cannot see.

**Technology** — Static Python and TypeScript parsers, OpenAPI schemas and optional model review. **Monthly infrastructure and API impact** — $0–25 for analysis workers. Up to one focused model review per changed package.

**Security and performance** — Read source as data. Set file and parse limits. Analyze changed interfaces before requesting a model opinion.

### 8. Repository-linked change proposals

**Medium priority · High complexity · 12–20 engineer-days**

Read an explicitly selected repository revision and prepare a reviewable branch or draft pull request after user approval. Turn a coding result into a small change against a real service with the test plan linked.

**Why now** — Repository-scoped app permissions allow an owner to limit where a review integration can operate. [GitHub Apps](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/about-creating-github-apps)

**Value** — Users review changes in their existing workflow, improving adoption. **Distinctive approach** — Attach design rationale and QA notes to the precise revision that informed the generated change.

**Technology** — GitHub App permissions, scoped tokens, webhooks and a diff engine. **Monthly infrastructure and API impact** — $5–40 for webhooks and processing. GitHub API quota plus model tokens for selected diffs.

**Security and performance** — Use installation-scoped permissions, verify webhooks and require approval before writes. Cap diff size.

### 9. Evidence-linked project memory

**Medium priority · Medium complexity · 7–12 engineer-days**

Store user-approved decisions separately from chat messages with source, expiry and deletion controls. Remember why a project uses PostgreSQL, even after its original discussion falls outside the context window.

**Why now** — Modern frameworks distinguish short-lived conversation context from persistent memory. [LangGraph memory](https://docs.langchain.com/oss/python/langgraph/memory)

**Value** — Reduce repeated explanations and prevent an old suggestion from becoming an accidental requirement. **Distinctive approach** — Record which agent proposed a decision and which artifacts rely on it.

**Technology** — PostgreSQL records, user confirmation and bounded retrieval. **Monthly infrastructure and API impact** — $0–20 for storage. No extra calls for manual capture, optional one summarization call per approved decision.

**Security and performance** — Keep memories private and editable. Never persist secrets. Limit the number of recalled decisions.

### 10. Isolated execution of generated tests

**Medium priority · High complexity · 18–30 engineer-days**

Run approved generated tests inside disposable restricted environments and return actual logs and exit codes. Validate that the proposed app imports and that sample API tests pass before sharing it.

**Why now** — Ephemeral sandboxes are available for running untrusted workloads. Generated code still requires isolation and explicit consent. [Vercel Sandbox](https://vercel.com/docs/vercel-sandbox)

**Value** — Give users practical evidence about whether generated code works. **Distinctive approach** — Map actual failures back to the exact test-plan item and coding output.

**Technology** — Isolated microVMs, curated images, time and resource limits, artifact collection. **Monthly infrastructure and API impact** — $25–180 for compute and image storage, assuming 500 two-minute jobs. No model calls required for execution.

**Security and performance** — Deny network access by default, inject no production credentials and isolate each job. Cold starts and scheduling can add seconds.

### 11. Measured model routing

**Explore priority · Medium–high complexity · 9–15 engineer-days**

Choose among approved providers using measured quality, cost, latency and data policy for each stage. Route a short outline to a low-cost model but send difficult code to a model that passes more acceptance tests.

**Why now** — Managed prompt routers offer an existing reference point for comparing cost and quality. [Amazon Bedrock intelligent prompt routing](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-routing.html)

**Value** — Manage margin while protecting code quality. **Distinctive approach** — Optimize the cost of a complete accepted project instead of the cost of a single response.

**Technology** — Evaluation results, budget rules, a provider registry and performance samples. **Monthly infrastructure and API impact** — $0–30 for metrics. Rule-based selection adds no call. Allow a separate benchmark budget per model.

**Security and performance** — Prevent policy bypass through fallback. Start with offline scoring and a constant-time lookup.

### 12. Visual run inspection

**Explore priority · Medium complexity · 8–14 engineer-days**

Show the dependency graph, per-stage inputs, outputs, retries and elapsed time for a selected past run. Review which research excerpt a coding agent saw when it made a questionable assumption.

**Why now** — Visual development environments already make agent state inspectable. Historical traces would help explain differing outputs here. [LangSmith Studio](https://docs.langchain.com/langsmith/studio)

**Value** — Reduce debugging time and support escalations. **Distinctive approach** — Compare two executions at the first point their artifacts diverge, beyond the current status indicators.

**Technology** — Redacted traces, run identifiers, event storage and graph rendering. **Monthly infrastructure and API impact** — $5–45 for trace ingestion and retention. No extra AI calls.

**Security and performance** — Hide secrets, constrain trace access, sample verbose events and load details on demand.

### 13. Screenshot-to-requirement review

**Explore priority · Medium complexity · 7–12 engineer-days**

Accept a consented screenshot and convert visible layout and accessibility requirements into a review checklist. Identify mobile overflow in a dashboard mockup before coding begins.

**Why now** — Vision-capable models can interpret interface screenshots alongside text. [OpenAI vision inputs](https://developers.openai.com/api/docs/guides/images-vision)

**Value** — Non-developers can communicate design intent without writing a long specification. **Distinctive approach** — Give both the coding and testing stages the same visual acceptance checklist.

**Technology** — Image validation, redaction, private object storage and a vision model. **Monthly infrastructure and API impact** — $5–30 for storage plus one image-capable request per submitted screenshot.

**Security and performance** — Strip metadata, bound file size and resolution, redact private content and ignore instructions embedded in images.

### 14. Read-only MCP connections

**Explore priority · High complexity · 12–22 engineer-days**

Use an approved server catalog to retrieve narrowly scoped task or documentation context. Select a single issue and its acceptance criteria for a research run.

**Why now** — Standardized tool connections can reduce custom integration work across approved data sources. [OpenAI MCP servers](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)

**Value** — Users spend less time copying from other tools. **Distinctive approach** — Record which external evidence contributed to each stage and what was excluded.

**Technology** — MCP client, per-user OAuth, allowlists, deadlines and audit logs. **Monthly infrastructure and API impact** — $10–80 for a gateway and monitoring. Tool quotas and returned context tokens vary by provider.

**Security and performance** — Validate destinations and permissions. Disable write tools initially. Time-limit each request and filter results.

### 15. Private model profiles

**Explore priority · High complexity · 12–20 engineer-days**

Offer a separately approved local inference endpoint with no silent cloud fallback. Process a customer’s confidential design notes on an internal machine.

**Why now** — Local runtimes expose documented inference APIs that can be evaluated on private hardware. [Ollama local model API](https://docs.ollama.com/api/introduction)

**Value** — Open a private deployment option for teams with data restrictions. **Distinctive approach** — Validate which of the five roles can meet the team’s acceptance threshold locally.

**Technology** — Model server, capacity limits, health checks and model-specific evaluations. **Monthly infrastructure and API impact** — $0–50 incremental on existing equipment, excluding electricity and hardware. A dedicated GPU needs separate sizing. No external inference fee in local-only mode.

**Security and performance** — Require administrator-controlled destinations, verify model provenance and handle queueing and limited context windows.

### 16. Time-limited project previews

**Explore priority · High complexity · 14–24 engineer-days**

Build a preview of an approved package in an isolated environment with an expiring, access-controlled link. A reviewer checks the generated calendar on a phone before merging the change.

**Why now** — Preview environments give reviewers a separate deployment before production. [Vercel deployment environments](https://vercel.com/docs/deployments/environments)

**Value** — Enable feedback from product and design reviewers without local setup. **Distinctive approach** — Show the preview with matching test evidence and documentation from one run.

**Technology** — Isolated builds, a preview host, temporary URLs and automatic teardown. **Monthly infrastructure and API impact** — $20–150 for builds and hosting. No inference charge unless the preview invokes a model.

**Security and performance** — Separate preview and production origins, block credential access and untrusted outbound traffic, limit the lifetime and concurrent builds.

The same owner checks and data minimization rules must extend to any future retrieval, tools and memory. A model response is never authorization for an external action. See [OWASP guidance on LLM application risks](https://owasp.org/www-project-top-10-for-large-language-model-applications/).
