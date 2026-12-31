import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BellIcon } from "lucide-react";
import { api } from "../api";
import { useNotifications, useUser } from "../hooks";
import { getDisplayName, type Notification } from "../types";
import { formatWhen } from "../utils";
import FriendRequestNotif from "./Notifications/FriendRequestNotif";

function renderNotifText(n: Notification) {
  return (
    <p className="text-sm">
      <span className="font-semibold">{getDisplayName(n.actor)}</span>{" "}
      {n.type === "FriendAccepted" && "accepted your friend request."}
      {n.type === "PostLiked" && "liked your post."}
      {n.type === "PostComment" && "commented on your post."}
    </p>
  );
}

export default function NotificationsPopover() {
  const user = useUser();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const markedRef = useRef(false);

  const { data: notifications = [], isLoading } = useNotifications();
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      markedRef.current = false;
      return;
    }
    if (!user || markedRef.current || unreadCount === 0) return;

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
  }, [open, user, unreadCount, queryClient]);

  if (!user) return null;

  return (
    <div ref={anchorRef} className="popover-anchor">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="btn--icon btn--icon-primary notif-bell-btn"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notifications"
      >
        <BellIcon size={18} strokeWidth={1.85} />
        {unreadCount > 0 && (
          <span className="chat-badge" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="notif-popover" role="dialog" aria-label="Notifications">
          <div className="notif-popover__header">
            <h2 className="text-sm font-bold">Notifications</h2>
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="link-inline text-xs"
            >
              View all
            </Link>
          </div>

          <div className="notif-popover__list">
            {isLoading ? (
              <p className="text-xs muted p-4">Loading...</p>
            ) : notifications.length === 0 ? (
              <p className="text-sm muted p-4">No notifications yet.</p>
            ) : (
              notifications.slice(0, 15).map((n) => {
                if (n.type === "FriendRequest") {
                  return <FriendRequestNotif key={n.id} resourceId={n.resourceId} actor={n.actor} />;
                }

                const className = `notif-item ${!n.isRead ? "notif-item--unread" : ""}`.trim();

                if ((n.type === "PostLiked" || n.type === "PostComment") && n.resourceId) {
                  return (
                    <Link
                      key={n.id}
                      to="/post/$id"
                      params={{ id: n.resourceId }}
                      onClick={() => setOpen(false)}
                      className={`${className} notif-item--link`}
                    >
                      {renderNotifText(n)}
                      <span className="text-xs muted shrink-0">{formatWhen(n.createdAt)}</span>
                    </Link>
                  );
                }

                if (n.type === "FriendAccepted" && n.actor?.id) {
                  return (
                    <Link
                      key={n.id}
                      to="/user/$id"
                      params={{ id: n.actor.id }}
                      search={{ tab: "Posts" }}
                      onClick={() => setOpen(false)}
                      className={`${className} notif-item--link`}
                    >
                      {renderNotifText(n)}
                      <span className="text-xs muted shrink-0">{formatWhen(n.createdAt)}</span>
                    </Link>
                  );
                }

                return (
                  <div key={n.id} className={className}>
                    {renderNotifText(n)}
                    <span className="text-xs muted shrink-0">{formatWhen(n.createdAt)}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
