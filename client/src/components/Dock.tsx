import { Link } from "@tanstack/react-router";
import {
  BookmarkIcon,
  CompassIcon,
  HomeIcon,
  LogInIcon,
  MessageCircleIcon,
  UserIcon,
} from "lucide-react";
import { useChatStore } from "../appStores";
import { useChannels, useUser } from "../hooks";

export default function Dock() {
  const user = useUser();
  const chatOpen = useChatStore((s) => s.chatOpen);
  const toggleChat = useChatStore((s) => s.toggleChat);
  const { data: channels = [] } = useChannels();
  const totalUnread = channels.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0);

  return (
    <nav className="dock-nav" aria-label="Mobile navigation">
      <Link
        to="/"
        search={{ posts: "hot", time: "all" }}
        className="dock-link"
        activeProps={{ className: "dock-link dock-link--active" }}
        activeOptions={{ exact: true, includeSearch: false }}
      >
        <HomeIcon size={19} strokeWidth={1.85} aria-hidden="true" />
        Home
      </Link>
      <Link
        to="/explore"
        search={{ tab: "Posts" }}
        className="dock-link"
        activeProps={{ className: "dock-link dock-link--active" }}
      >
        <CompassIcon size={19} strokeWidth={1.85} aria-hidden="true" />
        Explore
      </Link>
      {user && (
        <button
          type="button"
          onClick={toggleChat}
          className={`dock-link ${chatOpen ? "dock-link--active" : ""}`.trim()}
          aria-label={totalUnread > 0 ? `Messages (${totalUnread} unread)` : "Messages"}
          aria-expanded={chatOpen}
        >
          <span className="dock-link__icon">
            <MessageCircleIcon size={19} strokeWidth={1.85} aria-hidden="true" />
            {totalUnread > 0 && (
              <span className="chat-badge" aria-hidden="true">
                {totalUnread > 99 ? "99+" : totalUnread}
              </span>
            )}
          </span>
          Messages
        </button>
      )}
      {user ? (
        <Link
          to="/user/$id"
          params={{ id: user.id }}
          search={{ tab: "Saved" }}
          className="dock-link"
          activeProps={{ className: "dock-link dock-link--active" }}
        >
          <BookmarkIcon size={19} strokeWidth={1.85} aria-hidden="true" />
          Saved
        </Link>
      ) : (
        <Link to="/auth/login" search={{ redirect: "/" }} className="dock-link">
          <LogInIcon size={19} strokeWidth={1.85} aria-hidden="true" />
          Log In
        </Link>
      )}
      {user && (
        <Link
          to="/user/$id"
          params={{ id: user.id }}
          search={{ tab: "Posts" }}
          className="dock-link"
          activeProps={{ className: "dock-link dock-link--active" }}
        >
          <UserIcon size={19} strokeWidth={1.85} aria-hidden="true" />
          Profile
        </Link>
      )}
    </nav>
  );
}
