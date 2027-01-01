import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

type FakeConn = {
  state: string;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onreconnecting: ReturnType<typeof vi.fn>;
  onreconnected: ReturnType<typeof vi.fn>;
  onclose: ReturnType<typeof vi.fn>;
  handlers: {
    reconnecting: (() => void)[];
    reconnected: (() => void)[];
    close: (() => void)[];
  };
};

function makeFakeConnection(): FakeConn {
  const handlers = {
    reconnecting: [] as (() => void)[],
    reconnected: [] as (() => void)[],
    close: [] as (() => void)[],
  };
  return {
    state: "Disconnected",
    handlers,
    start: vi.fn().mockImplementation(async function (this: FakeConn) {
      this.state = "Connected";
    }),
    stop: vi.fn().mockImplementation(async function (this: FakeConn) {
      this.state = "Disconnected";
    }),
    onreconnecting: vi.fn((cb: () => void) => handlers.reconnecting.push(cb)),
    onreconnected: vi.fn((cb: () => void) => handlers.reconnected.push(cb)),
    onclose: vi.fn((cb: () => void) => handlers.close.push(cb)),
  };
}

let builtConnections: FakeConn[] = [];

vi.mock("@microsoft/signalr", () => ({
  HubConnectionState: {
    Disconnected: "Disconnected",
    Connecting: "Connecting",
    Connected: "Connected",
    Disconnecting: "Disconnecting",
    Reconnecting: "Reconnecting",
  },
  HubConnectionBuilder: class {
    withUrl() {
      return this;
    }
    withAutomaticReconnect() {
      return this;
    }
    build() {
      const conn = makeFakeConnection();
      builtConnections.push(conn);
      return conn;
    }
  },
}));

describe("websockets lifecycle", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    builtConnections = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("connects, disconnects, retries on failed start, and cancels retry when desired is false", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { useChatStore } = await import("./appStores");
    useChatStore.setState({
      chatOpen: false,
      activeChannelId: 7,
      connectionState: "disconnected",
      typingByChannel: {},
    });
    const ws = await import("./websockets");
    const chatConn = builtConnections[0];

    chatConn.start.mockRejectedValueOnce(new Error("network down"));

    ws.setChatDesiredConnected(true);
    await vi.runAllTicks();
    await Promise.resolve();
    await Promise.resolve();

    expect(chatConn.start).toHaveBeenCalledTimes(1);
    expect(useChatStore.getState().connectionState).toBe("disconnected");
    expect(errSpy).toHaveBeenCalled();

    // Retry fires after 1000ms and succeeds
    await vi.advanceTimersByTimeAsync(1000);
    expect(chatConn.start).toHaveBeenCalledTimes(2);
    expect(useChatStore.getState().connectionState).toBe("connected");

    // Disconnect stops connection
    ws.setChatDesiredConnected(false);
    await vi.runAllTicks();
    await Promise.resolve();
    expect(chatConn.stop).toHaveBeenCalledTimes(1);
    expect(useChatStore.getState().connectionState).toBe("disconnected");

    // Failed start then immediate cancel prevents retry
    chatConn.start.mockRejectedValueOnce(new Error("temporary"));
    ws.setChatDesiredConnected(true);
    await vi.runAllTicks();
    await Promise.resolve();
    expect(chatConn.start).toHaveBeenCalledTimes(3);

    ws.setChatDesiredConnected(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(chatConn.start).toHaveBeenCalledTimes(3);
  });

  it("handles chat and notification lifecycle callbacks", async () => {
    const { useChatStore } = await import("./appStores");
    useChatStore.setState({
      chatOpen: false,
      activeChannelId: 7,
      connectionState: "disconnected",
      typingByChannel: {},
    });
    const ws = await import("./websockets");
    const chatConn = builtConnections[0];
    const notifConn = builtConnections[1];

    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    ws.initChatLifecycle(qc);
    ws.initNotificationLifecycle(qc);

    chatConn.handlers.reconnecting.forEach((cb) => cb());
    expect(useChatStore.getState().connectionState).toBe("reconnecting");

    chatConn.handlers.reconnected.forEach((cb) => cb());
    expect(useChatStore.getState().connectionState).toBe("connected");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["channels"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["messages", 7] });

    chatConn.handlers.close.forEach((cb) => cb());
    expect(useChatStore.getState().connectionState).toBe("disconnected");

    notifConn.handlers.reconnected.forEach((cb) => cb());
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["notifications"] });
  });
});
