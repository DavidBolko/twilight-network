import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { api } from "../../api";
import { useNotifications, useUser } from "../../hooks";
import { getDisplayName, type Notification } from "../../types";
import FriendRequestNotif from "../../components/Notifications/FriendRequestNotif";
import { Empty } from "../../components/Errors/Empty";
import { formatWhen } from "../../utils";

export const Route = createFileRoute("/_main/notifications")({
  component: NotificationsPage,
});

function renderNotifBody(n: Notification) {
  return (
    <p className="text-sm">
      <span className="font-semibold">{getDisplayName(n.actor)}</span>{" "}
      {n.type === "FriendAccepted" && "accepted your friend request."}
      {n.type === "PostLiked" && "liked your post."}
      {n.type === "PostComment" && "commented on your post."}
    </p>
  );
}

function NotificationsPage() {
  const user = useUser();
  const queryClient = useQueryClient();
  const { data: notifications = [] } = useNotifications();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const markedRef = useRef(false);

  const visible = filter === "unread" ? notifications.filter((n) => !n.isRead) : notifications;

  useEffect(() => {
    if (!user || markedRef.current || unreadCount === 0 || filter === "unread") return;
    markedRef.current = true;

    api
      .patch("notifications/read-all")
      .then(() => {
        queryClient.setQueryData<Notification[]>(["notifications"], (old = []) =>
          old.map((n) => ({ ...n, isRead: true })),
        );
      })
      .catch((err) => {
        markedRef.current = false;
        console.error("Failed to mark notifications as read:", err);
      });
  }, [user, unreadCount, filter, queryClient]);

  if (!user) {
    return (
      <div className="feed-column">
        <header className="page-header">
          <h1 className="page-header__title">Notifications</h1>
        </header>
        <div className="card center-box py-8">
          <p className="muted">Sign in to view your notifications.</p>
          <Link to="/auth/login" search={{ redirect: "/notifications" }} className="btn btn--primary">
            Log In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="feed-column">
      <header className="page-header">
        <div className="stack stack--0">
          <h1 className="page-header__title">Notifications</h1>
          <p className="page-header__sub">Recent activity and friend requests.</p>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Filter notifications">
        <button
          type="button"
          role="tab"
          aria-selected={filter === "all"}
          onClick={() => setFilter("all")}
          className={`tab ${filter === "all" ? "tab--active" : ""}`}
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "unread"}
          onClick={() => setFilter("unread")}
          className={`tab ${filter === "unread" ? "tab--active" : ""}`}
        >
          Unread {unreadCount > 0 ? `(${unreadCount})` : ""}
        </button>
      </div>

      {visible.length > 0 ? (
        <ul className="stack stack--md">
          {visible.map((n) => (
            <li key={n.id}>
              {n.type === "FriendRequest" ? (
                <FriendRequestNotif resourceId={n.resourceId} actor={n.actor} />
              ) : (n.type === "PostLiked" || n.type === "PostComment") && n.resourceId ? (
                <Link
                  to="/post/$id"
                  params={{ id: n.resourceId }}
                  className="card card--interactive split p-4"
                >
                  {renderNotifBody(n)}
                  <span className="text-xs muted shrink-0">{formatWhen(n.createdAt)}</span>
                </Link>
              ) : n.type === "FriendAccepted" && n.actor?.id ? (
                <Link
                  to="/user/$id"
                  params={{ id: n.actor.id }}
                  search={{ tab: "Posts" }}
                  className="card card--interactive split p-4"
                >
                  {renderNotifBody(n)}
                  <span className="text-xs muted shrink-0">{formatWhen(n.createdAt)}</span>
                </Link>
              ) : (
                <div className="card split p-4">
                  {renderNotifBody(n)}
                  <span className="text-xs muted shrink-0">{formatWhen(n.createdAt)}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="card">
          <Empty />
        </div>
      )}
    </div>
  );
}
