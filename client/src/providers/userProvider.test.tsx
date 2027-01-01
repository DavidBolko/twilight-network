import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("../websockets", () => ({
  chatConnection: { state: "Disconnected", on: vi.fn(), off: vi.fn(), start: vi.fn(), stop: vi.fn(), invoke: vi.fn() },
  notificationConnection: { state: "Disconnected", on: vi.fn(), off: vi.fn(), start: vi.fn(), stop: vi.fn() },
  initChatLifecycle: vi.fn(),
  initNotificationLifecycle: vi.fn(),
  setChatDesiredConnected: vi.fn(),
  setNotificationDesiredConnected: vi.fn(),
}));

import { api, ApiError } from "../api";
import { useUser } from "../hooks";
import { UserProvider } from "./userProvider";

function Probe() {
  const user = useUser();
  return <div data-testid="user">{user ? user.email : "guest"}</div>;
}

function renderWithProvider() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <UserProvider>
        <Probe />
      </UserProvider>
    </QueryClientProvider>,
  );
}

describe("UserProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("provides parsed user on 200", async () => {
    vi.spyOn(api, "get").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000001",
      email: "alice@test.local",
      firstName: "Alice",
      lastName: "Owl",
      avatar: "/avatar.png",
      isElderOwl: false,
    });

    renderWithProvider();
    await waitFor(() => {
      expect(screen.getByTestId("user")).toHaveTextContent("alice@test.local");
    });
  });

  it("provides null on 401 ApiError", async () => {
    vi.spyOn(api, "get").mockRejectedValueOnce(new ApiError("Unauthorized", 401));
    renderWithProvider();
    await waitFor(() => {
      expect(screen.getByTestId("user")).toHaveTextContent("guest");
    });
  });

  it("provides null and logs on unexpected 500 error", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "get").mockRejectedValueOnce(new ApiError("Boom", 500));
    renderWithProvider();
    await waitFor(() => {
      expect(screen.getByTestId("user")).toHaveTextContent("guest");
      expect(errSpy).toHaveBeenCalled();
    });
  });
});
