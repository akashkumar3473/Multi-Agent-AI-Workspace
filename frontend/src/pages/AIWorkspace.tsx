import { useLayoutEffect, useRef, useState } from "react";
import {
  LuArrowUp,
  LuArrowUpRight,
  LuBraces,
  LuCheckCheck,
  LuChevronDown,
  LuFolder,
  LuLightbulb,
  LuMessageSquare,
  LuMessagesSquare,
  LuSearch,
  LuSquarePen,
  LuTrash2,
} from "react-icons/lu";
import { Mark } from "../components/Brand";
import Markdown, { CopyButton } from "../components/Markdown";
import Sidebar from "../components/Sidebar";
import { useChat, type Message } from "./useChat";
import "./chat.css";

type ChatState = ReturnType<typeof useChat>;

function Retry({ message, retry }: { message: string; retry: () => void }) {
  return (
    <p role="alert" className="chat-error">
      {message}{" "}
      <button onClick={retry} type="button">
        Try again
      </button>
    </p>
  );
}

function ChatHistory({ state }: { state: ChatState }) {
  const { chats, conversation, pending, openChat, removeChat, newChat } = state;
  const busy = Boolean(pending || conversation.loading);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const filtered = chats.items?.filter((chat) => chat.title.toLowerCase().includes(search));
  return (
    <section className="chat-history" aria-label="Chat history">
      <button className="btn secondary chat-new" disabled={busy || !chats.items}
        onClick={() => { setQuery(""); void newChat(); }}>
        <LuSquarePen aria-hidden /> {pending?.name === "create" ? "Starting…" : "New chat"}
      </button>
      {!!chats.items?.length && (
        <div className="chat-search">
          <LuSearch aria-hidden />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="Search chat titles" placeholder="Search chats" />
        </div>
      )}
      <h2 className="eyebrow">{search ? "Results" : "Recent chats"}
        {!!filtered?.length && <span>{filtered.length}</span>}
      </h2>
      {!chats.items && !chats.error && <p role="status">Loading chats…</p>}
      {chats.items?.length === 0 && <p>No conversations yet</p>}
      {!!chats.items?.length && !filtered?.length && <p role="status">No matching chats</p>}
      <ul>
        {filtered?.map((chat) => (
          <li key={chat.id} className={conversation.id === chat.id ? "current" : ""}>
            <button
              className="chat-open"
              aria-current={conversation.id === chat.id || undefined}
              title={chat.title}
              disabled={!!pending}
              onClick={() => openChat(chat.id)}
            >
              <LuMessageSquare aria-hidden />
              <span>{chat.title}</span>
            </button>
            <button
              className="chat-remove icon-btn"
              aria-label={`Delete chat ${chat.title}`}
              title="Delete chat"
              disabled={busy}
              onClick={() => removeChat(chat)}
            >
              <LuTrash2 aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const batch = 24;

function Transcript({ messages, sending }: { messages: Message[]; sending?: string }) {
  const [visible, setVisible] = useState(batch);
  const list = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const previous = useRef<number | null>(null);
  const offset = Math.max(0, messages.length - visible);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (previous.current !== null) {
      el.scrollTop = el.scrollHeight - previous.current;
      previous.current = null;
    } else if (pinned.current || sending) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, sending, visible]);

  function showEarlier() {
    const el = list.current;
    if (el) previous.current = el.scrollHeight - el.scrollTop;
    setVisible((count) => count + batch);
  }

  return (
    <div
      ref={list}
      className="chat-stream"
      tabIndex={0}
      aria-label="Conversation"
      role="log"
      onScroll={({ currentTarget: el }) => {
        pinned.current = el.scrollHeight - el.clientHeight - el.scrollTop < 64;
      }}
    >
      <div className="chat-column">
        {offset > 0 && (
          <button className="btn secondary chat-earlier" onClick={showEarlier}>
            Show earlier messages
          </button>
        )}
        {messages.slice(offset).map((message, index) =>
          message.role === "user" ? (
            <div className="chat-question" key={offset + index}>
              <p className="chat-user"><span className="sr-only">You </span>{message.content}</p>
              <CopyButton name="Copy message" text={() => message.content} />
            </div>
          ) : (
            <article className="chat-reply" key={offset + index}>
              <h2 className="chat-author">
                <Mark size={25} /> CodeForge AI
              </h2>
              <Markdown>{message.content}</Markdown>
              <CopyButton name="Copy reply" text={() => message.content} />
            </article>
          ),
        )}
        {sending && (
          <>
            <p className="chat-user">{sending}</p>
            <p role="status" className="chat-wait">
              <Mark size={25} /> Waiting for a reply
              <span className="thinking-dots" aria-hidden><i /><i /><i /></span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

const starters = [
  [LuLightbulb, "Plan a feature", "Propose a useful new feature, describe the user flow and break it into implementation steps."],
  [LuBraces, "Design an API", "Design a small API and show example requests, responses and failure cases."],
  [LuCheckCheck, "Build a test plan", "Draft a test plan with the main user flow, edge cases and expected outcomes."],
] as const;

// Keep keystrokes local to the form so existing Markdown is not parsed on every edit.
function Composer({ state, empty }: { state: ChatState; empty: boolean }) {
  const { pending, projects, projectId, setProjectId, send, error } = state;
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const sending = pending?.name === "send";
  const disabled = !!pending || !state.chats.items;
  const project = projects.items?.find(item => item.id === projectId);

  async function submit() {
    if (disabled || !draft.trim()) return;
    if (await send(draft.trim())) setDraft("");
    input.current?.focus({ preventScroll: true });
  }

  return (
    <div className="chat-compose chat-column">
      {error && (
        <p className="chat-error" role="alert">
          {error}
        </p>
      )}
      {projects.error && <Retry message={projects.error} retry={projects.retry} />}
      <form
        className="chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {project && (
          <p className="chat-context" id="chat-context">
            <LuFolder aria-hidden />
            <span>Including the title and description of <strong>{project.title}</strong></span>
          </p>
        )}
        <textarea
          ref={input}
          aria-label="Message CodeForge AI"
          aria-describedby={project ? "chat-context" : undefined}
          placeholder={sending ? "Waiting for a reply…" : empty ? "Ask CodeForge AI…" : "Ask a follow-up…"}
          value={sending ? "" : draft}
          onChange={(event) => setDraft(event.target.value)}
          readOnly={disabled}
          maxLength={12000}
          rows={2}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="chat-actions">
          <label className="chat-project">
            <LuFolder aria-hidden />
            <select
              aria-label="Active project"
              value={projectId ?? ""}
              disabled={disabled || !projects.items}
              onChange={(event) => setProjectId(Number(event.target.value) || null)}
            >
              <option value="">
                {!projects.items && !projects.error ? "Loading…" : "No project"}
              </option>
              {projects.items?.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
            <LuChevronDown aria-hidden />
          </label>
          {draft.length >= 10000 && <small className="chat-limit">{draft.length} / 12000</small>}
          <button
            type="submit"
            className="chat-send btn primary"
            disabled={disabled || !draft.trim()}
            aria-label="Send message"
            title="Send message"
          >
            <LuArrowUp aria-hidden />
          </button>
        </div>
      </form>
      {empty && (
        <div className="chat-starters" role="group" aria-label="Suggested prompts">
          {starters.map(([Icon, label, prompt]) => (
            <button key={label} type="button" disabled={disabled || !!draft.trim()} onClick={() => {
              setDraft(prompt);
              input.current?.focus();
            }}>
              <Icon aria-hidden />{label}<LuArrowUpRight aria-hidden />
            </button>
          ))}
        </div>
      )}
      <p className="chat-hint">
        <kbd>Enter</kbd> to send <span aria-hidden>·</span> <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line
      </p>
    </div>
  );
}

export default function AIWorkspace() {
  const state = useChat();
  const { conversation, chats, pending, openChat } = state;
  const sending = pending?.name === "send" ? pending.content : undefined;
  const active = chats.items?.find((chat) => chat.id === conversation.id);
  const empty = !conversation.messages.length && !sending;

  return (
    <div className="app-shell">
      <Sidebar active="chat">
        <ChatHistory state={state} />
      </Sidebar>
      <main className="chat-main">
        <header className="chat-heading">
          <LuMessagesSquare aria-hidden />
          <h1 title={active?.title}>{active?.title || "AI workspace"}</h1>
          <button type="button" className="icon-btn" onClick={state.newChat}
            disabled={!!pending || conversation.loading || !chats.items} aria-label="Start a new chat" title="New chat">
            <LuSquarePen />
          </button>
        </header>
        <div className={empty ? "chat-stage chat-empty" : "chat-stage"}>
          {chats.error ? (
            <Retry message={chats.error} retry={chats.retry} />
          ) : conversation.loading ? (
            <p role="status">Opening conversation…</p>
          ) : conversation.loadError && active ? (
            <Retry message={conversation.loadError} retry={() => openChat(active.id)} />
          ) : (
            <>
              {empty ? (
                <div className="chat-welcome">
                  <div className="chat-symbol"><Mark size={52} /></div>
                  <h2>What are you working on?</h2>
                  <p>Choose a project for context or start with a question.</p>
                </div>
              ) : (
                <Transcript
                  key={conversation.id}
                  messages={conversation.messages}
                  sending={sending}
                />
              )}
              <Composer key={state.draftKey} state={state} empty={empty} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
