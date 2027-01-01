import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import Gallery from "../Gallery";
import CreatePost from "../CreatePost";
import CreateCommunity from "../CreateCommunity";
import NotificationsPopover from "../NotificationsPopover";
import { UserContext } from "../../providers/userProvider";
import { ToastProvider } from "../../providers/toastProvider";
import { api } from "../../api";
import type { CurrentUser } from "../../types";

const navigateSpy = vi.fn();

vi.mock("../../websockets", () => ({
  chatConnection: { state: "Disconnected", on: vi.fn(), off: vi.fn(), start: vi.fn(), stop: vi.fn(), invoke: vi.fn() },
  notificationConnection: { state: "Disconnected", on: vi.fn(), off: vi.fn(), start: vi.fn(), stop: vi.fn() },
  initChatLifecycle: vi.fn(),
  initNotificationLifecycle: vi.fn(),
  setChatDesiredConnected: vi.fn(),
  setNotificationDesiredConnected: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: ReactNode; to?: string; [k: string]: unknown }) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => navigateSpy,
}));

const testUser: CurrentUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "alice@test.local",
  firstName: "Alice",
  lastName: "Owl",
  avatar: "/avatar.png",
  isElderOwl: false,
};

function makeWrapper(user: CurrentUser | null = testUser) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <UserContext.Provider value={user}>
        <ToastProvider>{children}</ToastProvider>
      </UserContext.Provider>
    </QueryClientProvider>
  );
}

describe("Gallery", () => {
  it("returns null for empty list, hides arrows for single image, and navigates lightbox for multiple", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<Gallery images={[]} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<Gallery images={["/one.png"]} />);
    expect(screen.getByRole("button", { name: "Open images" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next image" })).not.toBeInTheDocument();

    rerender(<Gallery images={["/one.png", "/two.png"]} />);
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next image" }));
    expect(screen.getByText("2 / 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open images" }));
    expect(screen.getByRole("dialog", { name: "Image Viewer" })).toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(screen.getAllByText("1 / 2").length).toBeGreaterThan(0);
    await user.keyboard("{ArrowLeft}");
    expect(screen.getAllByText("2 / 2").length).toBeGreaterThan(0);
  });
});

describe("CreatePost", () => {
  beforeEach(() => {
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:mock-preview"),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows Sign In prompt for guests", () => {
    render(<CreatePost />, { wrapper: makeWrapper(null) });
    expect(screen.getByText("Sign in to share a thought or image.")).toBeInTheDocument();
  });

  it("rejects invalid file type, attaches/removes valid PNG, and submits FormData", async () => {
    const user = userEvent.setup();
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({ id: "p-1" });

    render(<CreatePost />, { wrapper: makeWrapper(testUser) });

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByText(/Only JPEG, PNG, WebP, and GIF/)).toBeInTheDocument();

    const goodFile = new File([new Uint8Array([1, 2, 3])], "pic.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [goodFile] } });
    expect(await screen.findByText("1/10")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove image" }));
    expect(screen.getByText("0/10")).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "Post content" }), "Hello world");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1);
    });
    expect(postSpy.mock.calls[0][0]).toBe("posts");
    expect(postSpy.mock.calls[0][1]).toBeInstanceOf(FormData);
    expect(screen.getByRole("status")).toHaveTextContent("Post published");
  });
});

describe("CreateCommunity", () => {
  beforeEach(() => {
    navigateSpy.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates required fields and creates community with FormData", async () => {
    const user = userEvent.setup();
    const setIsOpen = vi.fn();
    vi.spyOn(api, "get").mockResolvedValueOnce([{ id: 2, name: "Programming" }]);
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({ id: "comm-123" });

    render(<CreateCommunity setIsOpen={setIsOpen} />, { wrapper: makeWrapper(testUser) });

    await user.click(screen.getByRole("button", { name: "Create Community" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Community title" }), "Night Coders");
    await waitFor(() => expect(screen.getByRole("option", { name: "Programming" })).toBeInTheDocument());
    await user.selectOptions(screen.getByRole("combobox", { name: "Community category" }), "2");
    await user.type(screen.getByRole("textbox", { name: "Community description" }), "Coding after dusk");
    await user.click(screen.getByRole("button", { name: "Create Community" }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1);
      expect(setIsOpen).toHaveBeenCalledWith(false);
      expect(navigateSpy).toHaveBeenCalledWith({
        to: "/communities/$id",
        params: { id: "comm-123" },
        search: { posts: "hot", time: "all" },
      });
    });
    expect(postSpy.mock.calls[0][0]).toBe("communities/create");
    expect(postSpy.mock.calls[0][1]).toBeInstanceOf(FormData);
  });
});

describe("NotificationsPopover", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null for guest", () => {
    render(<NotificationsPopover />, { wrapper: makeWrapper(null) });
    expect(screen.queryByRole("button", { name: /Notifications/i })).not.toBeInTheDocument();
  });

  it("shows unread badge, opens dialog, marks all read, and closes on Escape", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "get").mockResolvedValueOnce([
      {
        id: 1,
        type: "PostLiked",
        isRead: false,
        createdAt: new Date().toISOString(),
        resourceId: "post-1",
        actor: { id: "u-2", firstName: "Bob", lastName: "Owl", avatar: "/avatar.png" },
      },
    ]);
    const patchSpy = vi.spyOn(api, "patch").mockResolvedValueOnce(undefined);

    render(<NotificationsPopover />, { wrapper: makeWrapper(testUser) });

    const bell = await screen.findByRole("button", { name: "Notifications (1 unread)" });
    await user.click(bell);

    expect(screen.getByRole("dialog", { name: "Notifications" })).toBeInTheDocument();
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith("notifications/read-all");
    });

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Notifications" })).not.toBeInTheDocument();
  });
});
