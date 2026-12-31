import { create } from "zustand";

export type ChatConnectionState = "connected" | "reconnecting" | "disconnected";

interface ChatStore {
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  toggleChat: () => void;
  activeChannelId: number | undefined;
  setActiveChannelId: (id: number | undefined) => void;
  openChannel: (id: number) => void;
  connectionState: ChatConnectionState;
  setConnectionState: (state: ChatConnectionState) => void;
  typingByChannel: Record<number, string[]>;
  setUserTyping: (channelId: number, userId: string, isTyping: boolean) => void;
  clearTypingForChannel: (channelId: number) => void;
}

export const useChatStore = create<ChatStore>((set) => ({
  chatOpen: false,
  setChatOpen: (open) => set({ chatOpen: open }),
  toggleChat: () => set((s) => ({ chatOpen: !s.chatOpen })),
  activeChannelId: undefined,
  setActiveChannelId: (id) => set({ activeChannelId: id }),
  openChannel: (id) => set({ chatOpen: true, activeChannelId: id }),
  connectionState: "disconnected",
  setConnectionState: (connectionState) => set({ connectionState }),
  typingByChannel: {},
  setUserTyping: (channelId, userId, isTyping) =>
    set((s) => {
      const current = s.typingByChannel[channelId] ?? [];
      if (isTyping) {
        if (current.includes(userId)) return s;
        return {
          typingByChannel: {
            ...s.typingByChannel,
            [channelId]: [...current, userId],
          },
        };
      }
      if (!current.includes(userId)) return s;
      const next = current.filter((id) => id !== userId);
      const nextMap = { ...s.typingByChannel };
      if (next.length === 0) {
        delete nextMap[channelId];
      } else {
        nextMap[channelId] = next;
      }
      return { typingByChannel: nextMap };
    }),
  clearTypingForChannel: (channelId) =>
    set((s) => {
      if (!(channelId in s.typingByChannel)) return s;
      const nextMap = { ...s.typingByChannel };
      delete nextMap[channelId];
      return { typingByChannel: nextMap };
    }),
}));

interface ThemeStore {
  dark: boolean;
  setDark: (dark: boolean) => void;
  toggle: () => void;
}

function getInitialDark(): boolean {
  if (typeof window === "undefined") return true;
  const saved = localStorage.getItem("dark_mode");
  return saved === null ? true : saved === "1";
}

export const useThemeStore = create<ThemeStore>((set) => ({
  dark: getInitialDark(),
  setDark: (dark) => set({ dark }),
  toggle: () => set((s) => ({ dark: !s.dark })),
}));
