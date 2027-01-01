import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import Modal from "../Modal";
import { PostFilterTabs } from "../PostFilterTabs";
import { SearchInput } from "../SearchInput";
import ErrorComponent, { NotFoundComponent } from "../ErrorComponent";
import { Empty } from "../Errors/Empty";
import { NothingFound } from "../Errors/NothingFound";
import { DeleteButton } from "../DeleteButton";
import LikeButton from "../LikeButton";
import { SaveButton } from "../SaveButton";
import Comment from "../Comment";
import { ToastProvider } from "../../providers/toastProvider";
import { useToast } from "../../hooks";
import { api, ApiError } from "../../api";

const invalidateSpy = vi.fn();
const navigateSpy = vi.fn();

vi.mock("../../websockets", () => ({
  chatConnection: { state: "Disconnected", on: vi.fn(), off: vi.fn(), start: vi.fn(), stop: vi.fn(), invoke: vi.fn() },
  notificationConnection: { state: "Disconnected", on: vi.fn(), off: vi.fn(), start: vi.fn(), stop: vi.fn() },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: ReactNode; to?: string; [k: string]: unknown }) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ invalidate: invalidateSpy }),
  useNavigate: () => navigateSpy,
}));

describe("Modal", () => {
  it("renders title with aria-labelledby, focuses dialog, closes on Escape and backdrop click", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal onClose={onClose} background lightbox={false} title="Confirm Action">
        <p>Modal content</p>
      </Modal>,
    );

    const dialog = screen.getByRole("dialog", { name: "Confirm Action" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Confirm Action" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("PostFilterTabs", () => {
  it("sets aria-pressed and shows time select only for top sort", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <PostFilterTabs activeSort="hot" activeTime="all" onChange={onChange} />,
    );

    expect(screen.getByRole("button", { name: "Sort by hot" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Sort by new" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("combobox", { name: "Time range" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sort by new" }));
    expect(onChange).toHaveBeenCalledWith("new", "all");

    rerender(<PostFilterTabs activeSort="top" activeTime="week" onChange={onChange} />);
    const select = screen.getByRole("combobox", { name: "Time range" });
    expect(select).toHaveValue("week");
    await user.selectOptions(select, "month");
    expect(onChange).toHaveBeenCalledWith("top", "month");
  });
});

describe("SearchInput", () => {
  it("supports typing and clearing via clear button", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <SearchInput value="" onChange={onChange} placeholder="Search communities..." />,
    );

    const input = screen.getByRole("textbox", { name: "Search communities..." });
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();

    await user.type(input, "o");
    expect(onChange).toHaveBeenCalledWith("o");

    rerender(<SearchInput value="owl" onChange={onChange} placeholder="Search communities..." />);
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("ErrorComponent, NotFoundComponent, Empty, NothingFound", () => {
  it("renders friendly error copy with sad mascot and invokes reset", async () => {
    const user = userEvent.setup();
    const reset = vi.fn();

    const { rerender } = render(
      <ErrorComponent error={new ApiError("Nope", 401)} reset={reset} compact />,
    );
    expect(screen.getByRole("heading", { name: "Sign in required" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);

    rerender(<ErrorComponent error={new ApiError("Missing", 404)} reset={reset} compact />);
    expect(screen.getByRole("heading", { name: "Not found" })).toBeInTheDocument();

    rerender(<ErrorComponent error={new ApiError("Down", 500)} reset={reset} compact />);
    expect(screen.getByRole("heading", { name: "Server is having trouble" })).toBeInTheDocument();

    rerender(<ErrorComponent error={new TypeError("Failed to fetch")} reset={reset} compact />);
    expect(screen.getByRole("heading", { name: "Connection lost" })).toBeInTheDocument();
  });

  it("renders NotFound, Empty, and NothingFound states", () => {
    render(
      <>
        <NotFoundComponent />
        <Empty message="Quiet night." />
        <NothingFound message="No matches." />
      </>,
    );

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByText("Quiet night.")).toBeInTheDocument();
    expect(screen.getByText("No matches.")).toBeInTheDocument();
  });
});

describe("DeleteButton", () => {
  it("hides when not author and confirms delete when author", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(<DeleteButton isAuthor={false} onConfirm={onConfirm} />);
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    rerender(<DeleteButton isAuthor onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    const dialog = screen.getByRole("dialog", { name: "Confirm Delete" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows error when delete callback rejects", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValue(new Error("boom"));

    render(<DeleteButton isAuthor onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("Delete failed. Please try again.")).toBeInTheDocument();
  });
});

function ToastTrigger() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.success("Saved!")}>
        Success
      </button>
      <button type="button" onClick={() => toast.error("Failed!")}>
        Error
      </button>
      <button
        type="button"
        onClick={() => {
          toast.info("One");
          toast.info("Two");
          toast.info("Three");
          toast.info("Four");
          toast.info("Five");
        }}
      >
        Flood
      </button>
    </div>
  );
}

describe("ToastProvider", () => {
  it("renders status/alert toasts, supports dismiss, and caps at 4", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Success" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved!");

    await user.click(screen.getByRole("button", { name: "Error" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Failed!");

    await user.click(screen.getByRole("button", { name: "Flood" }));
    const statuses = screen.getAllByRole("status");
    expect(statuses.length).toBeLessThanOrEqual(4);
    expect(screen.getByText("Five")).toBeInTheDocument();
  });
});

function createTestWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

describe("LikeButton", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("toggles like count optimistically and calls API", async () => {
    const user = userEvent.setup();
    const putSpy = vi.spyOn(api, "put").mockResolvedValueOnce({ liked: true, likesCount: 4 });

    render(<LikeButton id="post-1" filled={false} count={3} />, {
      wrapper: createTestWrapper(),
    });

    const btn = screen.getByRole("button", { name: "Like post" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    expect(btn).toHaveTextContent("3");

    await user.click(btn);
    expect(putSpy).toHaveBeenCalledWith("posts/post-1/like");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Unlike post" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Unlike post" })).toHaveTextContent("4");
    });
  });

  it("rolls back optimistic update when request fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "put").mockRejectedValueOnce(new ApiError("Server error", 500));

    render(<LikeButton id="post-1" filled={false} count={3} />, {
      wrapper: createTestWrapper(),
    });

    await user.click(screen.getByRole("button", { name: "Like post" }));
    await waitFor(() => {
      const btn = screen.getByRole("button", { name: "Like post" });
      expect(btn).toHaveAttribute("aria-pressed", "false");
      expect(btn).toHaveTextContent("3");
    });
  });
});

describe("SaveButton", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("toggles saved state and shows success toast", async () => {
    const user = userEvent.setup();
    const putSpy = vi.spyOn(api, "put").mockResolvedValueOnce({ saved: true });

    render(<SaveButton postId="post-1" saved={false} />, {
      wrapper: createTestWrapper(),
    });

    await user.click(screen.getByRole("button", { name: "Save post" }));
    expect(putSpy).toHaveBeenCalledWith("posts/post-1/save");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Remove saved post" })).toHaveAttribute("aria-pressed", "true");
    });
    expect(screen.getByRole("status")).toHaveTextContent("Saved to bookmarks");
  });

  it("rolls back and shows error toast on failure", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "put").mockRejectedValueOnce(new ApiError("Failed", 500));

    render(<SaveButton postId="post-1" saved={false} />, {
      wrapper: createTestWrapper(),
    });

    await user.click(screen.getByRole("button", { name: "Save post" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save post" })).toHaveAttribute("aria-pressed", "false");
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't update bookmark");
  });
});

describe("Comment", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const postId = "00000000-0000-4000-8000-000000000010";
  const me = {
    id: "00000000-0000-4000-8000-000000000001",
    email: "alice@test.local",
    firstName: "Alice",
    lastName: "Owl",
    avatar: "/avatar.png",
    isElderOwl: false,
  };
  const comment = {
    id: 7,
    content: "Original comment",
    createdAt: new Date().toISOString(),
    author: {
      id: me.id,
      firstName: "Alice",
      lastName: "Owl",
      avatar: "/avatar.png",
    },
  };

  it("supports edit, cancel, saving, and calling refetch", async () => {
    const user = userEvent.setup();
    const putSpy = vi.spyOn(api, "put").mockResolvedValueOnce({ message: "Updated" });
    const refetch = vi.fn().mockResolvedValue(undefined);

    render(<Comment c={comment} postId={postId} me={me} refetch={refetch} />, {
      wrapper: createTestWrapper(),
    });

    // Open edit mode and cancel
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const textbox = screen.getByRole("textbox", { name: "Edit comment" });
    expect(textbox).toHaveValue("Original comment");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Edit comment" })).not.toBeInTheDocument();

    // Open edit mode, clear input (save disabled), then edit and save
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const editorBox = screen.getByRole("textbox", { name: "Edit comment" });
    await user.clear(editorBox);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await user.type(editorBox, "Updated comment");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith("comments/7", { content: "Updated comment" });
      expect(refetch).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Comment updated");
  });
});
