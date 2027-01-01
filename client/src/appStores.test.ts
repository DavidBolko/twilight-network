import { beforeEach, describe, expect, it } from "vitest";
import { useChatStore, useThemeStore } from "./appStores";

describe("useChatStore", () => {
  beforeEach(() => {
    useChatStore.setState({
      chatOpen: false,
      activeChannelId: undefined,
      connectionState: "disconnected",
      typingByChannel: {},
    });
  });

  it("controls chat visibility and active channel", () => {
    useChatStore.getState().toggleChat();
    expect(useChatStore.getState().chatOpen).toBe(true);

    useChatStore.getState().setChatOpen(false);
    expect(useChatStore.getState().chatOpen).toBe(false);

    useChatStore.getState().openChannel(42);
    expect(useChatStore.getState().chatOpen).toBe(true);
    expect(useChatStore.getState().activeChannelId).toBe(42);

    useChatStore.getState().setConnectionState("connected");
    expect(useChatStore.getState().connectionState).toBe("connected");
  });

  it("adds, deduplicates, removes, and clears typing indicators", () => {
    const store = useChatStore.getState();

    store.setUserTyping(1, "alice", true);
    store.setUserTyping(1, "alice", true);
    store.setUserTyping(1, "bob", true);
    expect(useChatStore.getState().typingByChannel[1]).toEqual(["alice", "bob"]);

    store.setUserTyping(1, "alice", false);
    expect(useChatStore.getState().typingByChannel[1]).toEqual(["bob"]);

    store.setUserTyping(1, "bob", false);
    expect(useChatStore.getState().typingByChannel[1]).toBeUndefined();

    store.setUserTyping(2, "carol", true);
    store.clearTypingForChannel(2);
    expect(useChatStore.getState().typingByChannel).toEqual({});

    // Safe no-op for missing channel
    store.clearTypingForChannel(999);
    expect(useChatStore.getState().typingByChannel).toEqual({});
  });
});

describe("useThemeStore", () => {
  it("toggles and sets dark mode flag", () => {
    useThemeStore.getState().setDark(true);
    expect(useThemeStore.getState().dark).toBe(true);

    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().dark).toBe(false);

    useThemeStore.getState().setDark(true);
    expect(useThemeStore.getState().dark).toBe(true);
  });
});
