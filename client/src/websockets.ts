import * as signalR from "@microsoft/signalr";
import type { QueryClient } from "@tanstack/react-query";
import { useChatStore } from "./appStores";

// Same-origin relative URLs: Vite proxies /hubs in dev, reverse proxy routes in prod.
// HttpOnly session cookie is sent automatically with the handshake.
export const chatConnection = new signalR.HubConnectionBuilder()
  .withUrl("/hubs/chat", { withCredentials: true })
  .withAutomaticReconnect([0, 1000, 2000, 5000, 10000])
  .build();

export const notificationConnection = new signalR.HubConnectionBuilder()
  .withUrl("/hubs/notifications", { withCredentials: true })
  .withAutomaticReconnect([0, 1000, 2000, 5000, 10000])
  .build();

const RETRY_DELAYS_MS = [1000, 2000, 5000, 10000];

interface ManagedHub {
  name: string;
  connection: signalR.HubConnection;
  desired: boolean;
  running: boolean;
  retryAttempt: number;
  retryTimer: ReturnType<typeof setTimeout> | null;
  onStateChange?: (state: "connected" | "reconnecting" | "disconnected") => void;
}

function clearRetry(hub: ManagedHub) {
  if (hub.retryTimer !== null) {
    clearTimeout(hub.retryTimer);
    hub.retryTimer = null;
  }
}

function scheduleRetry(hub: ManagedHub) {
  if (!hub.desired || hub.retryTimer !== null) return;
  const delay = RETRY_DELAYS_MS[Math.min(hub.retryAttempt, RETRY_DELAYS_MS.length - 1)];
  hub.retryAttempt += 1;
  hub.retryTimer = setTimeout(() => {
    hub.retryTimer = null;
    if (hub.desired) {
      void reconcileHub(hub);
    }
  }, delay);
}

async function reconcileHub(hub: ManagedHub) {
  if (hub.running) return;
  hub.running = true;

  try {
    while (true) {
      const target = hub.desired;
      const state = hub.connection.state;

      if (target) {
        if (state === signalR.HubConnectionState.Connected) {
          hub.retryAttempt = 0;
          clearRetry(hub);
          hub.onStateChange?.("connected");
          break;
        }
        if (
          state === signalR.HubConnectionState.Connecting ||
          state === signalR.HubConnectionState.Reconnecting
        ) {
          break;
        }
        if (state === signalR.HubConnectionState.Disconnecting) {
          // Wait briefly for in-flight stop before retrying start
          await new Promise((resolve) => setTimeout(resolve, 100));
          continue;
        }
        try {
          await hub.connection.start();
          hub.retryAttempt = 0;
          clearRetry(hub);
          if (hub.desired) {
            hub.onStateChange?.("connected");
          }
        } catch (err) {
          console.error(`${hub.name} SignalR start failed:`, err);
          if (hub.desired) {
            hub.onStateChange?.("disconnected");
            scheduleRetry(hub);
          }
          break;
        }
      } else {
        clearRetry(hub);
        hub.retryAttempt = 0;
        if (state === signalR.HubConnectionState.Disconnected) {
          hub.onStateChange?.("disconnected");
          break;
        }
        try {
          await hub.connection.stop();
        } catch {
          // Ignore stop errors during teardown
        }
        hub.onStateChange?.("disconnected");
      }

      if (hub.desired === target) {
        break;
      }
    }
  } finally {
    hub.running = false;
  }
}

const chatHub: ManagedHub = {
  name: "Chat",
  connection: chatConnection,
  desired: false,
  running: false,
  retryAttempt: 0,
  retryTimer: null,
  onStateChange: (state) => useChatStore.getState().setConnectionState(state),
};

const notificationHub: ManagedHub = {
  name: "Notification",
  connection: notificationConnection,
  desired: false,
  running: false,
  retryAttempt: 0,
  retryTimer: null,
};

export function setChatDesiredConnected(desired: boolean) {
  chatHub.desired = desired;
  if (!desired) {
    clearRetry(chatHub);
    chatHub.retryAttempt = 0;
  }
  // Defer reconciliation to a microtask so StrictMode's synchronous cleanup+remount
  // cancels the pending disconnect instead of tearing down an in-flight handshake.
  queueMicrotask(() => {
    if (chatHub.desired === desired) {
      void reconcileHub(chatHub);
    }
  });
}

export function setNotificationDesiredConnected(desired: boolean) {
  notificationHub.desired = desired;
  if (!desired) {
    clearRetry(notificationHub);
    notificationHub.retryAttempt = 0;
  }
  queueMicrotask(() => {
    if (notificationHub.desired === desired) {
      void reconcileHub(notificationHub);
    }
  });
}

let chatLifecycleWired = false;
let notifLifecycleWired = false;

export function initChatLifecycle(queryClient: QueryClient) {
  if (chatLifecycleWired) return;
  chatLifecycleWired = true;

  chatConnection.onreconnecting(() => {
    useChatStore.getState().setConnectionState("reconnecting");
  });

  chatConnection.onreconnected(() => {
    chatHub.retryAttempt = 0;
    clearRetry(chatHub);
    useChatStore.getState().setConnectionState("connected");
    queryClient.invalidateQueries({ queryKey: ["channels"] });
    const activeChannelId = useChatStore.getState().activeChannelId;
    if (activeChannelId !== undefined) {
      queryClient.invalidateQueries({ queryKey: ["messages", activeChannelId] });
    }
  });

  chatConnection.onclose(() => {
    useChatStore.getState().setConnectionState("disconnected");
    if (chatHub.desired) {
      scheduleRetry(chatHub);
    }
  });
}

export function initNotificationLifecycle(queryClient: QueryClient) {
  if (notifLifecycleWired) return;
  notifLifecycleWired = true;

  notificationConnection.onreconnected(() => {
    notificationHub.retryAttempt = 0;
    clearRetry(notificationHub);
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  });

  notificationConnection.onclose(() => {
    if (notificationHub.desired) {
      scheduleRetry(notificationHub);
    }
  });
}
