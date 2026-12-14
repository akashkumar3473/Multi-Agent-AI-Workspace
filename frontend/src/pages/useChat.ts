import { useEffect, useRef, useState } from "react";
import api, { apiError } from "../services/api";
import type { Project } from "../services/projects";

interface Chat {
  id: number;
  title: string;
}

type Action = { name: "create" | "delete" } | { name: "send"; content: string };

export interface Message {
  role: "user" | "assistant";
  content: string;
}

interface Conversation {
  id: number | null;
  messages: Message[];
  loading?: boolean;
  loadError?: string;
}

function useList<T>(path: string, fallback: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Skip setup that StrictMode immediately cleans up.
    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const { data } = await api.get<T[]>(path, { signal });
        if (!Array.isArray(data)) throw new Error("Invalid list response");
        if (!signal.aborted) setItems(data);
      } catch (err) {
        if (!signal.aborted) setError(apiError(err, fallback));
      }
    });
    return () => controller.abort();
  }, [path, fallback, attempt]);

  function retry() {
    setError("");
    setAttempt((n) => n + 1);
  }
  return { items, setItems, error, retry };
}

const empty: Conversation = { id: null, messages: [] };

export function useChat() {
  const chats = useList<Chat>("/chat/all", "Couldn’t load chats.");
  const projects = useList<Project>("/projects/all", "Couldn’t load projects.");
  const [projectId, setProjectId] = useState<number | null>(null);
  const [conversation, setConversation] = useState(empty);
  const [pending, setPending] = useState<Action | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [error, setError] = useState("");
  const history = useRef<AbortController | null>(null);
  const mutation = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      history.current?.abort();
      mutation.current?.abort();
    },
    [],
  );

  async function openChat(id: number) {
    if (mutation.current || (id === conversation.id && !conversation.loadError)) return;
    history.current?.abort();
    const request = new AbortController();
    history.current = request;
    setDraftKey(id);
    setConversation({ id, messages: [], loading: true });
    setError("");
    try {
      const { data } = await api.get<Message[]>(`/chat/messages/${id}`, { signal: request.signal });
      if (!Array.isArray(data)) throw new Error("Invalid message response");
      if (!request.signal.aborted) setConversation({ id, messages: data });
    } catch (err) {
      if (!request.signal.aborted) {
        setConversation({ id, messages: [], loadError: apiError(err, "Couldn’t open this chat.") });
      }
    }
  }

  async function changeChat(
    action: Action,
    fallback: string,
    perform: (signal: AbortSignal) => Promise<void>,
  ) {
    if (mutation.current || conversation.loading || !chats.items) return false;
    const request = new AbortController();
    mutation.current = request;
    setPending(action);
    setError("");
    try {
      await perform(request.signal);
      return !request.signal.aborted;
    } catch (err) {
      if (!request.signal.aborted) {
        const message = apiError(err, fallback);
        setError(action.name === "send" ? message + " Your draft is still here." : message);
      }
      return false;
    } finally {
      mutation.current = null;
      if (!request.signal.aborted) setPending(null);
    }
  }

  async function create(signal: AbortSignal) {
    const { data } = await api.post<Chat>("/chat/new", { project_id: projectId }, { signal });
    if (!data.id) throw new Error("Missing chat identifier");
    if (!signal.aborted) {
      chats.setItems((list) => [data, ...(list ?? [])]);
      setConversation({ id: data.id, messages: [] });
    }
    return data.id;
  }

  function newChat() {
    return changeChat({ name: "create" }, "Couldn’t start a chat.", async (signal) => {
      const id = await create(signal);
      if (!signal.aborted) setDraftKey(id);
    });
  }

  function removeChat(chat: Chat) {
    if (!window.confirm(`Delete “${chat.title}” and its messages?`)) return;
    return changeChat({ name: "delete" }, "Couldn’t delete this chat.", async (signal) => {
      await api.delete(`/chat/${chat.id}`, { signal });
      if (signal.aborted) return;
      chats.setItems((list) => list?.filter((item) => item.id !== chat.id) ?? []);
      if (chat.id === conversation.id) {
        setConversation(empty);
        setDraftKey(0);
      }
    });
  }

  function send(content: string) {
    return changeChat(
      { name: "send", content },
      "Couldn’t send your message.",
      async (signal) => {
        const id = conversation.id ?? (await create(signal));
        if (signal.aborted) return;
        const { data } = await api.post<{ reply: string; title: string }>(
          `/chat/send/${id}`,
          { message: content, project_id: projectId },
          { signal },
        );
        if (signal.aborted) return;
        if (!data.reply) throw new Error("Missing reply");
        setConversation({
          id,
          messages: [
            ...conversation.messages,
            { role: "user", content },
            { role: "assistant", content: data.reply },
          ],
        });
        if (data.title) {
          chats.setItems(
            (list) =>
              list?.map((item) => (item.id === id ? { ...item, title: data.title } : item)) ?? [],
          );
        }
      },
    );
  }

  return {
    chats,
    projects,
    projectId,
    setProjectId,
    conversation,
    pending,
    error,
    draftKey,
    openChat,
    newChat,
    removeChat,
    send,
  };
}
