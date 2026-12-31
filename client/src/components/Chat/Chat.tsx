import {
  ArrowDown,
  ChevronLeft,
  Loader2,
  MessageCircle,
  MessageSquare,
  SearchIcon,
  SendIcon,
  XIcon,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getDisplayName,
  type Channel,
  type ChatMsg,
  type UiChatMsg,
} from "../../types";
import { api } from "../../api";
import ChannelCard from "./ChannelCard";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from "react";
import Message from "./Message";
import { useChatStore } from "../../appStores";
import { chatConnection } from "../../websockets";
import { useChannels, useUser } from "../../hooks";
import { formatChatDayLabel, getFromCdn } from "../../utils";

const PAGE_SIZE = 50;
const GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_THRESHOLD = 96;
const TYPING_THROTTLE_MS = 2500;
const TYPING_IDLE_MS = 3000;

function getDayKey(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export default function Chat() {
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlderByChannel, setHasOlderByChannel] = useState<Record<number, boolean>>({});
  const [unseenBelowCount, setUnseenBelowCount] = useState(0);
  const [isVisible, setIsVisible] = useState(() =>
    typeof document === "undefined" ? true : !document.hidden,
  );

  const chatOpen = useChatStore((s) => s.chatOpen);
  const setChatOpen = useChatStore((s) => s.setChatOpen);
  const channelId = useChatStore((s) => s.activeChannelId);
  const setChannelId = useChatStore((s) => s.setActiveChannelId);
  const connectionState = useChatStore((s) => s.connectionState);
  const typingByChannel = useChatStore((s) => s.typingByChannel);

  const queryClient = useQueryClient();
  const user = useUser();
  const { data: channels = [] } = useChannels();

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isNearBottomRef = useRef(true);
  const prevChannelIdRef = useRef<number | undefined>(undefined);
  const prevLastMsgIdRef = useRef<number | undefined>(undefined);
  const prevMsgCountRef = useRef(0);
  const lastMarkedRef = useRef<Record<number, number>>({});
  const tempIdSeqRef = useRef(-1);
  const lastTypingSentRef = useRef(0);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingSentRef = useRef(false);
  const typingChannelRef = useRef<number | undefined>(undefined);
  const restoringScrollRef = useRef(false);
  const historyDepthRef = useRef(0);
  const suppressPopRef = useRef(false);

  const totalUnread = useMemo(
    () => channels.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0),
    [channels],
  );

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === channelId),
    [channels, channelId],
  );

  const activePartner = useMemo(() => {
    if (!activeChannel || activeChannel.type !== "DIRECT") return undefined;
    return activeChannel.participants.find((p) => p.userId !== user?.id);
  }, [activeChannel, user?.id]);

  const activeTitle = activeChannel
    ? activeChannel.type === "DIRECT"
      ? getDisplayName(activePartner, "Direct Chat")
      : activeChannel.title ?? "Group Chat"
    : "Messages";

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((c) => {
      if (c.type === "DIRECT") {
        const other = c.participants.find((p) => p.userId !== user?.id);
        return getDisplayName(other).toLowerCase().includes(q);
      }
      return (c.title ?? "").toLowerCase().includes(q);
    });
  }, [channels, search, user?.id]);

  const { data: messages = [], isLoading: messagesLoading } = useQuery<UiChatMsg[]>({
    queryKey: ["messages", channelId],
    queryFn: async () => {
      const data = await api.get<ChatMsg[]>(`channels/${channelId}/messages?size=${PAGE_SIZE}`);
      setHasOlderByChannel((prev) => ({ ...prev, [channelId!]: data.length >= PAGE_SIZE }));
      return data;
    },
    enabled: !!channelId && !!user && chatOpen,
  });

  const typingUserIds = useMemo(
    () => (channelId ? typingByChannel[channelId] ?? [] : []),
    [channelId, typingByChannel],
  );

  const typingLabel = useMemo(() => {
    if (typingUserIds.length === 0) return "";
    if (!activeChannel) return "Typing...";
    const names = typingUserIds.map((uid) => {
      const participant = activeChannel.participants.find((p) => p.userId === uid);
      return participant?.firstName?.trim() || getDisplayName(participant, "Someone");
    });
    if (names.length === 1) return `${names[0]} is typing`;
    return `${names.slice(0, 2).join(", ")} are typing`;
  }, [typingUserIds, activeChannel]);

  const lastSeenOwnMessageId = useMemo(() => {
    if (!activeChannel || activeChannel.type !== "DIRECT" || !activePartner?.lastReadMessageId) {
      return undefined;
    }
    const partnerReadId = activePartner.lastReadMessageId;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (!m.clientStatus && m.senderId === user?.id && m.id > 0 && m.id <= partnerReadId) {
        return m.id;
      }
    }
    return undefined;
  }, [activeChannel, activePartner, messages, user?.id]);

  const hasOlder = channelId ? (hasOlderByChannel[channelId] ?? false) : false;

  const stopTypingSignal = useCallback((targetChannelId?: number) => {
    if (typingIdleTimerRef.current) {
      clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
    const chId = targetChannelId ?? typingChannelRef.current;
    if (isTypingSentRef.current && chId !== undefined && chatConnection.state === "Connected") {
      chatConnection.invoke("Typing", chId, false).catch(() => {});
    }
    isTypingSentRef.current = false;
    typingChannelRef.current = undefined;
  }, []);

  const emitTypingSignal = useCallback(
    (targetChannelId: number) => {
      if (chatConnection.state !== "Connected") return;
      const now = Date.now();
      if (!isTypingSentRef.current || now - lastTypingSentRef.current >= TYPING_THROTTLE_MS) {
        lastTypingSentRef.current = now;
        isTypingSentRef.current = true;
        typingChannelRef.current = targetChannelId;
        chatConnection.invoke("Typing", targetChannelId, true).catch(() => {});
      }
      if (typingIdleTimerRef.current) {
        clearTimeout(typingIdleTimerRef.current);
      }
      typingIdleTimerRef.current = setTimeout(() => {
        stopTypingSignal(targetChannelId);
      }, TYPING_IDLE_MS);
    },
    [stopTypingSignal],
  );

  useEffect(() => {
    const handleVisibility = () => setIsVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    return () => {
      stopTypingSignal();
    };
  }, [stopTypingSignal]);

  const handleBackToList = useCallback(() => {
    if (historyDepthRef.current === 2) {
      window.history.back();
    } else {
      setChannelId(undefined);
    }
  }, [setChannelId]);

  const handleCloseChat = useCallback(() => {
    if (historyDepthRef.current > 0) {
      const delta = historyDepthRef.current;
      historyDepthRef.current = 0;
      suppressPopRef.current = true;
      window.history.go(-delta);
    }
    setChatOpen(false);
  }, [setChatOpen]);

  useEffect(() => {
    const isMobile = window.matchMedia("(max-width: 63.99rem)").matches;
    if (!isMobile) {
      historyDepthRef.current = 0;
      return;
    }

    const desiredDepth = !chatOpen ? 0 : channelId !== undefined ? 2 : 1;
    while (historyDepthRef.current < desiredDepth) {
      const nextDepth = historyDepthRef.current + 1;
      const baseState =
        window.history.state && typeof window.history.state === "object"
          ? window.history.state
          : {};
      window.history.pushState({ ...baseState, __twilightChat: nextDepth }, "");
      historyDepthRef.current = nextDepth;
    }
  }, [chatOpen, channelId]);

  useEffect(() => {
    if (!chatOpen) return;
    const handlePopState = () => {
      if (suppressPopRef.current) {
        suppressPopRef.current = false;
        return;
      }
      if (historyDepthRef.current === 2) {
        historyDepthRef.current = 1;
        setChannelId(undefined);
      } else if (historyDepthRef.current === 1) {
        historyDepthRef.current = 0;
        setChatOpen(false);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [chatOpen, setChannelId, setChatOpen]);

  useEffect(() => {
    if (!chatOpen) {
      stopTypingSignal();
      return;
    }
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const isMobile = window.matchMedia("(max-width: 63.99rem)").matches;
      if (isMobile && channelId !== undefined) {
        handleBackToList();
      } else {
        handleCloseChat();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [chatOpen, channelId, handleBackToList, handleCloseChat, stopTypingSignal]);

  useEffect(() => {
    if (!chatOpen) return;
    const mq = window.matchMedia("(max-width: 63.99rem)");
    const prevOverflow = document.body.style.overflow;

    const applyLock = () => {
      document.body.style.overflow = mq.matches ? "hidden" : prevOverflow;
    };

    applyLock();
    mq.addEventListener("change", applyLock);
    return () => {
      mq.removeEventListener("change", applyLock);
      document.body.style.overflow = prevOverflow;
    };
  }, [chatOpen]);

  useEffect(() => {
    if (chatOpen && channelId && window.matchMedia("(min-width: 64rem)").matches) {
      textareaRef.current?.focus();
    }
  }, [chatOpen, channelId]);

  useEffect(() => {
    if (prevChannelIdRef.current !== undefined && prevChannelIdRef.current !== channelId) {
      stopTypingSignal(prevChannelIdRef.current);
      setMessage("");
      setUnseenBelowCount(0);
      if (textareaRef.current) {
        textareaRef.current.style.height = "";
      }
    }
  }, [channelId, stopTypingSignal]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setUnseenBelowCount(0);
  }, []);

  useEffect(() => {
    if (!chatOpen || !channelId) {
      prevChannelIdRef.current = channelId;
      return;
    }

    if (restoringScrollRef.current) {
      restoringScrollRef.current = false;
      prevMsgCountRef.current = messages.length;
      return;
    }

    const lastMsg = messages[messages.length - 1];
    const channelChanged = prevChannelIdRef.current !== channelId;

    if (channelChanged) {
      prevChannelIdRef.current = channelId;
      prevLastMsgIdRef.current = lastMsg?.id;
      prevMsgCountRef.current = messages.length;
      if (messages.length > 0) {
        requestAnimationFrame(() => scrollToBottom("instant"));
      }
      return;
    }

    const hasNewTail =
      lastMsg !== undefined &&
      lastMsg.id !== prevLastMsgIdRef.current &&
      messages.length >= prevMsgCountRef.current;

    if (hasNewTail) {
      const isMine = lastMsg.senderId === user?.id;
      if (isMine || isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom(isMine ? "instant" : "smooth"));
      } else {
        setUnseenBelowCount((c) => c + 1);
      }
    }

    prevLastMsgIdRef.current = lastMsg?.id;
    prevMsgCountRef.current = messages.length;
  }, [chatOpen, channelId, messages, user?.id, scrollToBottom]);

  useEffect(() => {
    if (!chatOpen || !channelId || !user || !isVisible) return;

    const latestConfirmed = [...messages]
      .reverse()
      .find((m) => !m.clientStatus && m.id > 0);
    const channelUnread = activeChannel?.unreadCount ?? 0;
    const latestId = latestConfirmed?.id ?? activeChannel?.lastMessage?.id;

    if (!latestId) return;
    if (channelUnread === 0 && lastMarkedRef.current[channelId] === latestId) return;
    if (lastMarkedRef.current[channelId] === latestId && channelUnread === 0) return;

    const needsMark =
      channelUnread > 0 ||
      (latestConfirmed !== undefined &&
        latestConfirmed.senderId !== user.id &&
        (lastMarkedRef.current[channelId] ?? 0) < latestConfirmed.id);

    if (!needsMark) return;

    lastMarkedRef.current[channelId] = latestId;

    queryClient.setQueryData<Channel[]>(["channels"], (old) => {
      if (!old) return old;
      return old.map((c) => (c.id === channelId ? { ...c, unreadCount: 0 } : c));
    });

    api.post(`channels/${channelId}/read`).catch((err) => {
      console.error("Failed to mark channel as read:", err);
      delete lastMarkedRef.current[channelId];
    });
  }, [chatOpen, channelId, user, isVisible, messages, activeChannel, queryClient]);

  const loadOlderMessages = useCallback(async () => {
    if (!channelId || loadingOlder || !hasOlder) return;
    const oldestConfirmed = messages.find((m) => !m.clientStatus && m.id > 0);
    if (!oldestConfirmed) return;

    const el = scrollRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;
    const prevScrollTop = el?.scrollTop ?? 0;

    setLoadingOlder(true);
    try {
      const older = await api.get<ChatMsg[]>(
        `channels/${channelId}/messages?beforeId=${oldestConfirmed.id}&size=${PAGE_SIZE}`,
      );
      setHasOlderByChannel((prev) => ({ ...prev, [channelId]: older.length >= PAGE_SIZE }));

      if (older.length > 0) {
        restoringScrollRef.current = true;
        queryClient.setQueryData<UiChatMsg[]>(["messages", channelId], (old = []) => {
          const existingIds = new Set(old.map((m) => m.id));
          const uniqueOlder = older.filter((m) => !existingIds.has(m.id));
          return [...uniqueOlder, ...old];
        });
        requestAnimationFrame(() => {
          const node = scrollRef.current;
          if (node) {
            node.scrollTop = node.scrollHeight - prevScrollHeight + prevScrollTop;
          }
        });
      }
    } catch (err) {
      console.error("Failed to load older messages:", err);
    } finally {
      setLoadingOlder(false);
    }
  }, [channelId, loadingOlder, hasOlder, messages, queryClient]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD;
    isNearBottomRef.current = nearBottom;
    if (nearBottom && unseenBelowCount > 0) {
      setUnseenBelowCount(0);
    }
    if (el.scrollTop < 40 && hasOlder && !loadingOlder && messages.length > 0) {
      void loadOlderMessages();
    }
  }, [unseenBelowCount, hasOlder, loadingOlder, messages.length, loadOlderMessages]);

  const updateChannelPreviewOptimistic = useCallback(
    (targetChannelId: number, msg: ChatMsg) => {
      queryClient.setQueryData<Channel[]>(["channels"], (old) => {
        if (!old) return old;
        const updated = old.map((c) =>
          c.id === targetChannelId
            ? {
                ...c,
                lastMessageAt: msg.createdAt,
                lastMessage: {
                  id: msg.id,
                  text: msg.text,
                  senderId: msg.senderId,
                  createdAt: msg.createdAt,
                },
              }
            : c,
        );
        return updated.sort((a, b) => {
          const ta = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
          const tb = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
          return tb - ta || b.id - a.id;
        });
      });
    },
    [queryClient],
  );

  const performSend = useCallback(
    async (targetChannelId: number, text: string, tempId: string) => {
      try {
        const saved = await api.post<ChatMsg>(`channels/${targetChannelId}/messages`, { text });
        queryClient.setQueryData<UiChatMsg[]>(["messages", targetChannelId], (old = []) => {
          const withoutTemp = old.filter((m) => m.tempId !== tempId);
          if (withoutTemp.some((m) => m.id === saved.id)) return withoutTemp;
          return [...withoutTemp, saved];
        });
        updateChannelPreviewOptimistic(targetChannelId, saved);
        lastMarkedRef.current[targetChannelId] = saved.id;
      } catch (error) {
        console.error("Failed to send message", error);
        queryClient.setQueryData<UiChatMsg[]>(["messages", targetChannelId], (old = []) =>
          old.map((m) => (m.tempId === tempId ? { ...m, clientStatus: "failed" } : m)),
        );
      }
    },
    [queryClient, updateChannelPreviewOptimistic],
  );

  const send = useCallback(
    (e?: SyntheticEvent) => {
      e?.preventDefault();
      const trimmed = message.trim();
      if (!trimmed || !channelId || !user) return;

      const tempNum = tempIdSeqRef.current--;
      const tempId = `temp-${Date.now()}-${Math.abs(tempNum)}`;
      const nowIso = new Date().toISOString();
      const optimistic: UiChatMsg = {
        id: tempNum,
        tempId,
        clientStatus: "sending",
        channelId,
        text: trimmed,
        type: "TEXT",
        createdAt: nowIso,
        senderId: user.id,
        senderFirstName: user.firstName ?? null,
        senderLastName: user.lastName ?? null,
        senderAvatar: user.avatar ?? null,
      };

      stopTypingSignal(channelId);
      setMessage("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "";
      }

      queryClient.setQueryData<UiChatMsg[]>(["messages", channelId], (old = []) => [
        ...old,
        optimistic,
      ]);
      updateChannelPreviewOptimistic(channelId, optimistic);
      requestAnimationFrame(() => scrollToBottom("instant"));
      textareaRef.current?.focus();

      void performSend(channelId, trimmed, tempId);
    },
    [
      channelId,
      message,
      user,
      queryClient,
      stopTypingSignal,
      updateChannelPreviewOptimistic,
      scrollToBottom,
      performSend,
    ],
  );

  const retryMessage = useCallback(
    (failed: UiChatMsg) => {
      const text = (failed.text ?? "").trim();
      const tempId = failed.tempId;
      if (!text || !tempId) return;

      queryClient.setQueryData<UiChatMsg[]>(["messages", failed.channelId], (old = []) =>
        old.map((m) => (m.tempId === tempId ? { ...m, clientStatus: "sending" } : m)),
      );
      void performSend(failed.channelId, text, tempId);
    },
    [queryClient, performSend],
  );

  const dismissFailedMessage = useCallback(
    (tempId: string) => {
      if (!channelId) return;
      queryClient.setQueryData<UiChatMsg[]>(["messages", channelId], (old = []) =>
        old.filter((m) => m.tempId !== tempId),
      );
    },
    [channelId, queryClient],
  );

  const handleComposerChange = (value: string) => {
    setMessage(value);
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
    }
    if (channelId) {
      if (value.trim()) {
        emitTypingSignal(channelId);
      } else {
        stopTypingSignal(channelId);
      }
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      send();
    }
  };

  const renderedItems = useMemo(() => {
    return messages.map((m, idx) => {
      const prev = messages[idx - 1];
      const next = messages[idx + 1];

      const dayKey = getDayKey(m.createdAt);
      const prevDayKey = prev ? getDayKey(prev.createdAt) : "";
      const showDateDivider = dayKey !== "" && dayKey !== prevDayKey;

      const sameAsPrev =
        !showDateDivider &&
        prev !== undefined &&
        prev.senderId === m.senderId &&
        Math.abs(Date.parse(m.createdAt) - Date.parse(prev.createdAt)) <= GROUP_WINDOW_MS;

      const nextDayKey = next ? getDayKey(next.createdAt) : "";
      const sameAsNext =
        next !== undefined &&
        nextDayKey === dayKey &&
        next.senderId === m.senderId &&
        Math.abs(Date.parse(next.createdAt) - Date.parse(m.createdAt)) <= GROUP_WINDOW_MS;

      return {
        message: m,
        showDateDivider,
        dayLabel: showDateDivider ? formatChatDayLabel(m.createdAt) : "",
        isFirstInGroup: !sameAsPrev,
        isLastInGroup: !sameAsNext,
      };
    });
  }, [messages]);

  if (!user) return null;

  if (!chatOpen) {
    return (
      <div className="chat-launcher">
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="chat-launcher__btn"
          aria-label={totalUnread > 0 ? `Open messages (${totalUnread} unread)` : "Open messages"}
        >
          <MessageCircle size={18} />
          <span className="font-semibold text-sm">Messages</span>
          {totalUnread > 0 && (
            <span className="chat-badge chat-badge--inline" aria-hidden="true">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="chat-window chat-open" role="dialog" aria-label="Messages">
      {connectionState === "reconnecting" && (
        <div className="chat-status-banner" role="status" aria-live="polite">
          <Loader2 size={13} className="spin" aria-hidden="true" />
          Reconnecting...
        </div>
      )}

      <div className="chat-window__body">
        <aside className={`chat-sidebar ${channelId ? "chat-sidebar--hidden-mobile" : ""}`}>
          <header className="chat-sidebar__header">
            <h2 className="text-base font-bold">Messages</h2>
            <button
              type="button"
              aria-label="Close messages"
              onClick={handleCloseChat}
              className="btn--icon btn--icon-danger chat-close-mobile"
            >
              <XIcon size={18} />
            </button>
          </header>

          <div className="chat-search">
            <SearchIcon size={15} className="muted shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations..."
              aria-label="Search conversations"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="btn--icon btn--icon-sm"
              >
                <XIcon size={14} />
              </button>
            )}
          </div>

          <ul className="chat-channels">
            {filteredChannels.length === 0 ? (
              <li className="chat-empty">
                <p className="text-xs muted">
                  {search.trim() ? "No conversations match your search." : "No conversations yet."}
                </p>
              </li>
            ) : (
              filteredChannels.map((c) => (
                <li key={c.id}>
                  <ChannelCard
                    channel={c}
                    activeChannelId={channelId}
                    pickChannel={setChannelId}
                  />
                </li>
              ))
            )}
          </ul>
        </aside>

        <section className={`chat-thread ${channelId ? "" : "chat-thread--hidden-mobile"}`}>
          <header className="chat-thread__header">
            {activeChannel ? (
              <div className="cluster min-w-0 flex-1">
                <button
                  type="button"
                  aria-label="Back to conversations"
                  onClick={handleBackToList}
                  className="btn--icon btn--icon-primary chat-back"
                >
                  <ChevronLeft size={20} />
                </button>
                <img
                  src={getFromCdn(activePartner?.avatar)}
                  alt={activeTitle}
                  className="avatar avatar--sm"
                />
                <div className="stack stack--0 min-w-0">
                  <p className="text-sm font-semibold truncate">{activeTitle}</p>
                  <p className="text-xs muted">
                    {typingUserIds.length > 0
                      ? "Typing..."
                      : activeChannel.type === "DIRECT"
                        ? "Direct message"
                        : "Group conversation"}
                  </p>
                </div>
              </div>
            ) : (
              <div />
            )}
            <button
              type="button"
              aria-label="Close messages"
              onClick={handleCloseChat}
              className="btn--icon btn--icon-danger"
            >
              <XIcon size={18} />
            </button>
          </header>

          {channelId ? (
            <>
              <div className="chat-messages__wrap">
                <div
                  ref={scrollRef}
                  onScroll={handleScroll}
                  className="chat-messages__scroll"
                >
                  {hasOlder && (
                    <button
                      type="button"
                      className="chat-load-more"
                      onClick={() => void loadOlderMessages()}
                      disabled={loadingOlder}
                    >
                      {loadingOlder ? "Loading older messages..." : "Load older messages"}
                    </button>
                  )}

                  {messagesLoading && messages.length === 0 ? (
                    <div className="chat-empty">
                      <Loader2 size={20} className="spin muted" aria-hidden="true" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="chat-empty">
                      <div className="state-badge" aria-hidden="true">
                        <MessageSquare size={20} strokeWidth={1.75} />
                      </div>
                      <p className="text-sm muted">Say hello to start the conversation.</p>
                    </div>
                  ) : (
                    <ul className="chat-messages__list">
                      {renderedItems.map(
                        ({ message: m, showDateDivider, dayLabel, isFirstInGroup, isLastInGroup }) => (
                          <li key={m.tempId ?? m.id} className="min-w-0">
                            {showDateDivider && (
                              <div className="chat-date-divider" role="separator">
                                <span>{dayLabel}</span>
                              </div>
                            )}
                            <Message
                              message={m}
                              isFirstInGroup={isFirstInGroup}
                              isLastInGroup={isLastInGroup}
                              isGroupChat={activeChannel?.type === "GROUP"}
                              isSeen={m.id === lastSeenOwnMessageId}
                              onRetry={retryMessage}
                              onDismiss={dismissFailedMessage}
                            />
                          </li>
                        ),
                      )}
                    </ul>
                  )}

                  {typingUserIds.length > 0 && (
                    <div className="chat-typing" role="status" aria-live="polite">
                      <span className="chat-typing__dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span>{typingLabel}...</span>
                    </div>
                  )}
                </div>

                {unseenBelowCount > 0 && (
                  <button
                    type="button"
                    className="chat-scroll-btn"
                    onClick={() => scrollToBottom("smooth")}
                    aria-label="Scroll to new messages"
                  >
                    <ArrowDown size={13} aria-hidden="true" />
                    {unseenBelowCount === 1
                      ? "New message"
                      : `${unseenBelowCount} new messages`}
                  </button>
                )}
              </div>

              <div className="chat-composer-bar">
                <form onSubmit={send} className="chat-composer">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    className="flex-1"
                    value={message}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    onBlur={() => stopTypingSignal(channelId)}
                    placeholder={`Message ${activeTitle}...`}
                    aria-label={`Message ${activeTitle}`}
                    disabled={!channelId}
                  />
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="chat-composer__send"
                    disabled={!channelId || !message.trim()}
                  >
                    <SendIcon size={16} />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="chat-empty">
              <div className="state-badge" aria-hidden="true">
                <MessageSquare size={22} strokeWidth={1.75} />
              </div>
              <div className="stack stack--xs">
                <p className="font-semibold text-sm">Your messages</p>
                <p className="text-xs muted">Select a conversation on the left to start chatting.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
