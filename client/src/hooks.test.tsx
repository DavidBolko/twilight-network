import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRef, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useChatStore, useThemeStore } from "./appStores";
import { UserContext } from "./providers/userProvider";
import { ToastProvider } from "./providers/toastProvider";
import type { Channel, CurrentUser, Notification, UiChatMsg } from "./types";

const chatHandlers = new Map<string, (payload: unknown) => void>();
const notifHandlers = new Map<string, (payload: unknown) => void>();
const setChatDesiredSpy = vi.fn();
const setNotifDesiredSpy = vi.fn();

vi.mock("./websockets", () => ({
  chatConnection: {
    state: "Disconnected",
    on: vi.fn((event: string, cb: (payload: unknown) => void) => chatHandlers.set(event, cb)),
    off: vi.fn((event: string) => chatHandlers.delete(event)),
    start: vi.fn(),
    stop: vi.fn(),
    invoke: vi.fn(),
  },
  notificationConnection: {
    state: "Disconnected",
    on: vi.fn((event: string, cb: (payload: unknown) => void) => notifHandlers.set(event, cb)),
    off: vi.fn((event: string) => notifHandlers.delete(event)),
    start: vi.fn(),
    stop: vi.fn(),
  },
  initChatLifecycle: vi.fn(),
  initNotificationLifecycle: vi.fn(),
  setChatDesiredConnected: (...args: unknown[]) => setChatDesiredSpy(...args),
  setNotificationDesiredConnected: (...args: unknown[]) => setNotifDesiredSpy(...args),
}));

import { useDebounce, useInfiniteScroll, useSound, useThemeToggler, useWs } from "./hooks";

describe("useDebounce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("updates value only after delay and resets timer on rapid changes", () => {
    const { result, rerender } = renderHook(
      ({ value, delay }) => useDebounce(value, delay),
      { initialProps: { value: "a", delay: 300 } },
    );

    expect(result.current).toBe("a");

    rerender({ value: "ab", delay: 300 });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe("a");

    rerender({ value: "abc", delay: 300 });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe("a");

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe("abc");
  });
});

describe("useInfiniteScroll", () => {
  let latestCallback: IntersectionObserverCallback | null = null;
  const originalIO = window.IntersectionObserver;

  beforeEach(() => {
    latestCallback = null;
    class ControlledIntersectionObserver implements IntersectionObserver {
      readonly root: Element | Document | null = null;
      readonly rootMargin = "";
      readonly scrollMargin = "";
      readonly thresholds: ReadonlyArray<number> = [];
      constructor(callback: IntersectionObserverCallback) {
        latestCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(window, "IntersectionObserver", {
      writable: true,
      value: ControlledIntersectionObserver,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "IntersectionObserver", {
      writable: true,
      value: originalIO,
    });
  });

  it("calls fetchNextPage only when intersecting, hasNextPage, and not fetching", () => {
    const fetchNextPage = vi.fn();
    const sentinel = document.createElement("div");

    const { rerender } = renderHook(
      ({ hasNext, isFetching }) => {
        const ref = useRef<HTMLElement | null>(sentinel);
        useInfiniteScroll(ref, fetchNextPage, hasNext, isFetching);
      },
      { initialProps: { hasNext: true, isFetching: false } },
    );

    expect(latestCallback).not.toBeNull();
    const fire = (isIntersecting: boolean) => {
      latestCallback!(
        [{ isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    };

    fire(false);
    expect(fetchNextPage).not.toHaveBeenCalled();

    fire(true);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    rerender({ hasNext: false, isFetching: false });
    fire(true);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    rerender({ hasNext: true, isFetching: true });
    fire(true);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});

describe("useThemeToggler", () => {
  it("syncs dark class on documentElement and localStorage", () => {
    useThemeStore.setState({ dark: false });
    const { result } = renderHook(() => useThemeToggler());

    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("dark_mode")).toBe("0");

    act(() => result.current.toggle());
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("dark_mode")).toBe("1");
  });
});

describe("useSound", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ignores own messages, plays for others, and cleans up audio on unmount", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const pause = vi.fn();
    const audioState = { currentTime: 5, src: "/notif.wav" };

    vi.stubGlobal(
      "Audio",
      class {
        volume = 0;
        preload = "";
        play = play;
        pause = pause;
        get currentTime() {
          return audioState.currentTime;
        }
        set currentTime(val: number) {
          audioState.currentTime = val;
        }
        get src() {
          return audioState.src;
        }
        set src(val: string) {
          audioState.src = val;
        }
      },
    );

    const { result, unmount } = renderHook(() => useSound());
    const ownMsg = { id: 1, channelId: 1, senderId: "me", senderAvatar: null, text: "hi", type: "TEXT" as const, createdAt: new Date().toISOString() };
    const otherMsg = { ...ownMsg, id: 2, senderId: "other" };

    result.current(ownMsg, "me");
    result.current(otherMsg, undefined);
    expect(play).not.toHaveBeenCalled();

    result.current(otherMsg, "me");
    expect(play).toHaveBeenCalledTimes(1);
    expect(audioState.currentTime).toBe(0);

    unmount();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(audioState.src).toBe("");
  });
});

describe("useWs", () => {
  const me: CurrentUser = {
    id: "user-1",
    email: "me@test.local",
    firstName: "Alice",
    lastName: "Owl",
    avatar: "/avatar.png",
    isElderOwl: false,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    chatHandlers.clear();
    notifHandlers.clear();
    setChatDesiredSpy.mockClear();
    setNotifDesiredSpy.mockClear();
    vi.stubGlobal(
      "Audio",
      class {
        volume = 0;
        preload = "";
        currentTime = 0;
        src = "";
        play = vi.fn().mockResolvedValue(undefined);
        pause = vi.fn();
      },
    );
    useChatStore.setState({
      chatOpen: false,
      activeChannelId: undefined,
      connectionState: "disconnected",
      typingByChannel: {},
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function makeWrapper(qc: QueryClient, user: CurrentUser | null) {
    return ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <UserContext.Provider value={user}>
          <ToastProvider>{children}</ToastProvider>
        </UserContext.Provider>
      </QueryClientProvider>
    );
  }

  it("disconnects hubs for guests", () => {
    const qc = new QueryClient();
    renderHook(() => useWs(qc), { wrapper: makeWrapper(qc, null) });
    expect(setChatDesiredSpy).toHaveBeenCalledWith(false);
    expect(setNotifDesiredSpy).toHaveBeenCalledWith(false);
  });

  it("handles NewMessage, MessagesRead, UserTyping, and NewNotification events", () => {
    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const now = new Date().toISOString();

    qc.setQueryData<Channel[]>(["channels"], [
      {
        id: 1,
        type: "DIRECT",
        title: null,
        lastMessageAt: now,
        unreadCount: 0,
        lastMessage: null,
        participants: [
          { userId: "user-1", firstName: "Alice", lastName: "Owl", avatar: "/a.png", lastReadMessageId: null },
          { userId: "user-2", firstName: "Bob", lastName: "Owl", avatar: "/b.png", lastReadMessageId: null },
        ],
      },
    ]);
    qc.setQueryData<UiChatMsg[]>(["messages", 1], [
      {
        id: -1,
        tempId: "tmp-1",
        clientStatus: "sending",
        channelId: 1,
        senderId: "user-1",
        senderAvatar: null,
        text: "Optimistic",
        type: "TEXT",
        createdAt: now,
      },
    ]);
    qc.setQueryData<Notification[]>(["notifications"], []);

    renderHook(() => useWs(qc), { wrapper: makeWrapper(qc, me) });

    // Own NewMessage replaces optimistic entry without incrementing unread
    act(() => {
      chatHandlers.get("NewMessage")!({
        id: 10,
        channelId: 1,
        senderId: "user-1",
        senderFirstName: "Alice",
        senderLastName: "Owl",
        senderAvatar: "/a.png",
        text: "Optimistic",
        type: "TEXT",
        createdAt: now,
      });
    });
    expect(qc.getQueryData<UiChatMsg[]>(["messages", 1])!.map((m) => m.id)).toEqual([10]);
    expect(qc.getQueryData<Channel[]>(["channels"])![0].unreadCount).toBe(0);

    // Other sender NewMessage appends and increments unread
    act(() => {
      chatHandlers.get("NewMessage")!({
        id: 11,
        channelId: 1,
        senderId: "user-2",
        senderFirstName: "Bob",
        senderLastName: "Owl",
        senderAvatar: "/b.png",
        text: "Reply!",
        type: "TEXT",
        createdAt: now,
      });
    });
    expect(qc.getQueryData<UiChatMsg[]>(["messages", 1])!.map((m) => m.id)).toEqual([10, 11]);
    expect(qc.getQueryData<Channel[]>(["channels"])![0].unreadCount).toBe(1);

    // MessagesRead updates participant
    act(() => {
      chatHandlers.get("MessagesRead")!({
        channelId: 1,
        userId: "user-2",
        lastReadMessageId: 10,
      });
    });
    expect(
      qc.getQueryData<Channel[]>(["channels"])![0].participants.find((p) => p.userId === "user-2")?.lastReadMessageId,
    ).toBe(10);

    // UserTyping sets typing state and auto-clears after 4000ms
    act(() => {
      chatHandlers.get("UserTyping")!({ channelId: 1, userId: "user-2", isTyping: true });
    });
    expect(useChatStore.getState().typingByChannel[1]).toEqual(["user-2"]);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(useChatStore.getState().typingByChannel[1]).toBeUndefined();

    // NewNotification prepends deduplicated notification and invalidates on FriendAccepted
    const notifPayload = {
      id: 99,
      type: "FriendAccepted",
      isRead: false,
      createdAt: now,
      resourceId: "5",
      actor: { id: "user-2", firstName: "Bob", lastName: "Owl", avatar: "/b.png" },
    };
    act(() => {
      notifHandlers.get("NewNotification")!(notifPayload);
      notifHandlers.get("NewNotification")!(notifPayload);
    });
    expect(qc.getQueryData<Notification[]>(["notifications"])).toHaveLength(1);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["channels"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["friendshipStatus", "user-2"] });
  });
});
