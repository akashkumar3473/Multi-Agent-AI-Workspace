import { useLayoutEffect, useRef, useState } from "react";
import {
  LuArrowUp,
  LuChevronDown,
  LuFolder,
  LuMessageSquare,
  LuSquarePen,
  LuTrash2,
} from "react-icons/lu";
import { Mark } from "../components/Brand";
import Markdown from "../components/Markdown";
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
  return (
    <section className="chat-history" aria-label="Chat history">
      <button className="btn secondary chat-new" onClick={newChat} disabled={busy || !chats.items}>
        <LuSquarePen aria-hidden /> {pending?.name === "create" ? "Starting…" : "New chat"}
      </button>
      <h2 className="eyebrow">Recent chats</h2>
      {!chats.items && !chats.error && <p role="status">Loading chats…</p>}
      {chats.items?.length === 0 && <p>No conversations yet</p>}
      <ul>
        {chats.items?.map((chat) => (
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
            <p className="chat-user" key={offset + index}>
              <span className="sr-only">You </span>
              {message.content}
            </p>
          ) : (
            <article className="chat-reply" key={offset + index}>
              <h2>
                <Mark size={22} /> CodeForge AI
              </h2>
              <Markdown>{message.content}</Markdown>
            </article>
          ),
        )}
        {sending && (
          <>
            <p className="chat-user">{sending}</p>
            <p role="status" className="chat-wait">
              <Mark size={20} /> Waiting for a reply…
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// Keep keystrokes local to the form so existing Markdown is not parsed on every edit.
function Composer({ state }: { state: ChatState }) {
  const { pending, projects, projectId, setProjectId, send, error } = state;
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const sending = pending?.name === "send";
  const disabled = !!pending || !state.chats.items;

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
        <textarea
          ref={input}
          aria-label="Message CodeForge AI"
          placeholder={sending ? "Waiting for a reply…" : "Ask CodeForge AI…"}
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
      <p className="chat-hint">Press Enter to send or Shift + Enter for a new line.</p>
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
          <h1>{active?.title || "AI workspace"}</h1>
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
                  <Mark size={44} />
                  <h2>What are you working on?</h2>
                  <p>Choose a project for context or ask a question on its own.</p>
                </div>
              ) : (
                <Transcript
                  key={conversation.id}
                  messages={conversation.messages}
                  sending={sending}
                />
              )}
              <Composer key={state.draftKey} state={state} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
