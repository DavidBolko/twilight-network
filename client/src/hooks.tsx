import { useCallback, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "./api";
import {
  chatConnection,
  initChatLifecycle,
  initNotificationLifecycle,
  notificationConnection,
  setChatDesiredConnected,
  setNotificationDesiredConnected,
} from "./websockets";
import { useChatStore, useThemeStore } from "./appStores";
import { UserContext } from "./providers/userProvider";
import { ToastContext } from "./providers/toastProvider";
import FriendRequestNotif from "./components/Notifications/FriendRequestNotif";
import {
  channelSchema,
  chatMessageSchema,
  getDisplayName,
  notificationSchema,
  type Channel,
  type ChatMsg,
  type Notification,
  type UiChatMsg,
} from "./types";

const messagesReadSchema = z.object({
  channelId: z.number(),
  userId: z.string(),
  lastReadMessageId: z.number().nullable(),
  lastReadAt: z.string().nullable().optional(),
});

const userTypingSchema = z.object({
  channelId: z.number(),
  userId: z.string(),
  isTyping: z.boolean(),
});

export function useChannels() {
  const user = useUser();
  const chatOpen = useChatStore((s) => s.chatOpen);

  return useQuery<Channel[]>({
    queryKey: ["channels"],
    queryFn: async () => {
      const data = await api.get<unknown[]>("channels");
      return data
        .map((c) => channelSchema.safeParse(c))
        .filter((res) => res.success)
        .map((res) => res.data);
    },
    enabled: !!user,
    refetchInterval: chatOpen && !!user ? 60_000 : false,
  });
}

export function useNotifications() {
  const user = useUser();

  return useQuery<Notification[]>({
    queryKey: ["notifications"],
    queryFn: async () => {
      const data = await api.get<unknown[]>("notifications");
      return data
        .map((n) => notificationSchema.safeParse(n))
        .filter((res) => res.success)
        .map((res) => res.data);
    },
    enabled: !!user,
  });
}

export function useUser() {
  return useContext(UserContext);
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

export function useThemeToggler() {
  const dark = useThemeStore((s) => s.dark);
  const setDark = useThemeStore((s) => s.setDark);
  const toggle = useThemeStore((s) => s.toggle);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("dark_mode", dark ? "1" : "0");
  }, [dark]);

  return { dark, setDark, toggle };
}

export function useInfiniteScroll(
  ref: RefObject<HTMLElement | null>,
  fetchNextPage: VoidFunction,
  hasNextPage: boolean,
  isFetchingNextPage: boolean,
) {
  const fetchRef = useRef(fetchNextPage);
  const hasNextRef = useRef(hasNextPage);
  const isFetchingRef = useRef(isFetchingNextPage);

  useEffect(() => {
    fetchRef.current = fetchNextPage;
    hasNextRef.current = hasNextPage;
    isFetchingRef.current = isFetchingNextPage;
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasNextRef.current && !isFetchingRef.current) {
          fetchRef.current();
        }
      },
      { rootMargin: "600px" },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
}

export function useSound() {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio("/notif.wav");
    audio.volume = 0.5;
    audio.preload = "none";
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    };
  }, []);

  return useCallback((msg: ChatMsg, userId?: string) => {
    const audio = audioRef.current;
    if (!audio || userId == null || userId === msg.senderId) return;

    audio.currentTime = 0;
    audio.play().catch(() => {
      // Autoplay may be blocked before user interaction
    });
  }, []);
}

export function useDebounce<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);

  return debounced;
}

export function useWs(queryClient: QueryClient) {
  const user = useUser();
  const userId = user?.id ?? null;
  const { addToast, info, message: showMessageToast } = useToast();
  const playSound = useSound();

  useEffect(() => {
    initChatLifecycle(queryClient);
    initNotificationLifecycle(queryClient);

    if (!userId) {
      setChatDesiredConnected(false);
      setNotificationDesiredConnected(false);
      return;
    }

    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    const clearTypingTimer = (channelId: number, typingUserId: string) => {
      const key = `${channelId}:${typingUserId}`;
      const existing = typingTimers.get(key);
      if (existing) {
        clearTimeout(existing);
        typingTimers.delete(key);
      }
    };

    const handleNewMessage = (payload: unknown) => {
      const parsed = chatMessageSchema.safeParse(payload);
      if (!parsed.success) return;

      const msg = parsed.data;
      const store = useChatStore.getState();
      const isViewing =
        store.chatOpen && store.activeChannelId === msg.channelId && !document.hidden;

      if (msg.senderId) {
        clearTypingTimer(msg.channelId, msg.senderId);
        store.setUserTyping(msg.channelId, msg.senderId, false);
      }

      const existingMsgs = queryClient.getQueryData<UiChatMsg[]>(["messages", msg.channelId]);
      if (existingMsgs !== undefined) {
        queryClient.setQueryData<UiChatMsg[]>(["messages", msg.channelId], (old = []) => {
          if (old.some((m) => m.id === msg.id)) return old;

          if (msg.senderId === userId) {
            const optIdx = old.findIndex(
              (m) => m.clientStatus === "sending" && m.text === msg.text,
            );
            if (optIdx !== -1) {
              const next = old.slice();
              next[optIdx] = msg;
              return next;
            }
          }

          return [...old, msg];
        });
      }

      const existingChannels = queryClient.getQueryData<Channel[]>(["channels"]);
      if (existingChannels && existingChannels.some((c) => c.id === msg.channelId)) {
        queryClient.setQueryData<Channel[]>(["channels"], (old = []) => {
          const updated = old.map((c) => {
            if (c.id !== msg.channelId) return c;
            const shouldIncrement = msg.senderId !== userId && !isViewing;
            return {
              ...c,
              lastMessageAt: msg.createdAt,
              lastMessage: {
                id: msg.id,
                text: msg.text,
                senderId: msg.senderId,
                createdAt: msg.createdAt,
              },
              unreadCount: shouldIncrement ? (c.unreadCount ?? 0) + 1 : c.unreadCount ?? 0,
            };
          });
          return updated.sort((a, b) => {
            const ta = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
            const tb = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
            return tb - ta || b.id - a.id;
          });
        });
      } else {
        queryClient.invalidateQueries({ queryKey: ["channels"] });
      }

      if (msg.senderId !== userId && !isViewing) {
        playSound(msg, userId);
        const senderName =
          `${msg.senderFirstName ?? ""} ${msg.senderLastName ?? ""}`.trim() || "New message";
        showMessageToast(senderName, {
          description: (msg.text ?? "").trim() || "Sent a message",
          avatar: msg.senderAvatar,
          onClick: () => useChatStore.getState().openChannel(msg.channelId),
        });
      }
    };

    const handleMessagesRead = (payload: unknown) => {
      const parsed = messagesReadSchema.safeParse(payload);
      if (!parsed.success) return;

      const { channelId, userId: readerId, lastReadMessageId, lastReadAt } = parsed.data;
      queryClient.setQueryData<Channel[]>(["channels"], (old) => {
        if (!old) return old;
        return old.map((c) => {
          if (c.id !== channelId) return c;
          return {
            ...c,
            participants: c.participants.map((p) =>
              p.userId === readerId
                ? { ...p, lastReadMessageId, lastReadAt: lastReadAt ?? p.lastReadAt }
                : p,
            ),
          };
        });
      });
    };

    const handleUserTyping = (payload: unknown) => {
      const parsed = userTypingSchema.safeParse(payload);
      if (!parsed.success) return;

      const { channelId, userId: typingUserId, isTyping } = parsed.data;
      if (typingUserId === userId) return;

      clearTypingTimer(channelId, typingUserId);
      useChatStore.getState().setUserTyping(channelId, typingUserId, isTyping);

      if (isTyping) {
        const key = `${channelId}:${typingUserId}`;
        const timer = setTimeout(() => {
          typingTimers.delete(key);
          useChatStore.getState().setUserTyping(channelId, typingUserId, false);
        }, 4000);
        typingTimers.set(key, timer);
      }
    };

    const handleNewNotification = (payload: unknown) => {
      const parsed = notificationSchema.safeParse(payload);
      if (!parsed.success) return;

      const notification = parsed.data;
      queryClient.setQueryData<Notification[]>(["notifications"], (old = []) =>
        old.some((n) => n.id === notification.id) ? old : [notification, ...old],
      );

      if (notification.type === "FriendAccepted") {
        queryClient.invalidateQueries({ queryKey: ["channels"] });
        if (notification.actor?.id) {
          queryClient.invalidateQueries({ queryKey: ["friendshipStatus", notification.actor.id] });
        }
      }

      if (notification.type === "FriendRequest") {
        addToast(
          <FriendRequestNotif
            resourceId={notification.resourceId}
            actor={notification.actor}
          />,
          7000,
        );
      } else {
        const actorName = getDisplayName(notification.actor);
        const description =
          notification.type === "FriendAccepted"
            ? "accepted your friend request."
            : notification.type === "PostLiked"
              ? "liked your post."
              : "commented on your post.";
        info(actorName, { description });
      }
    };

    chatConnection.on("NewMessage", handleNewMessage);
    chatConnection.on("MessagesRead", handleMessagesRead);
    chatConnection.on("UserTyping", handleUserTyping);
    notificationConnection.on("NewNotification", handleNewNotification);

    setChatDesiredConnected(true);
    setNotificationDesiredConnected(true);

    return () => {
      for (const timer of typingTimers.values()) {
        clearTimeout(timer);
      }
      typingTimers.clear();
      chatConnection.off("NewMessage", handleNewMessage);
      chatConnection.off("MessagesRead", handleMessagesRead);
      chatConnection.off("UserTyping", handleUserTyping);
      notificationConnection.off("NewNotification", handleNewNotification);
      setChatDesiredConnected(false);
      setNotificationDesiredConnected(false);
    };
  }, [userId, queryClient, addToast, info, showMessageToast, playSound]);
}
