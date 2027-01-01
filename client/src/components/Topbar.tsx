import { Link } from "@tanstack/react-router";
import { LogIn, LogOut, Moon, Settings, Shield, Sun } from "lucide-react";
import { useThemeStore } from "../appStores";
import { useUser } from "../hooks";
import { getDisplayName } from "../types";
import { getFromCdn } from "../utils";
import GlobalSearch from "./GlobalSearch";
import NotificationsPopover from "./NotificationsPopover";

export default function Topbar() {
  const user = useUser();
  const dark = useThemeStore((s) => s.dark);
  const toggleTheme = useThemeStore((s) => s.toggle);

  const userName = getDisplayName(user, "Account");

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Link to="/" search={{ posts: "hot", time: "all" }} className="brand-mark shrink-0">
          TWILIGHT
        </Link>

        <GlobalSearch />

        <div className="topbar__actions">
          {user && <NotificationsPopover />}

          {user?.isElderOwl && (
            <Link
              to="/admin"
              aria-label="Admin dashboard"
              title="Admin"
              className="btn--icon btn--icon-primary"
            >
              <Shield size={18} strokeWidth={1.85} aria-hidden="true" />
            </Link>
          )}

          {user && (
            <Link
              to="/settings"
              aria-label="Settings"
              title="Settings"
              className="btn--icon btn--icon-primary"
            >
              <Settings size={18} strokeWidth={1.85} aria-hidden="true" />
            </Link>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            title={dark ? "Dawn mode" : "Twilight mode"}
            className="btn--icon btn--icon-primary"
          >
            {dark ? (
              <Sun size={18} strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.85} aria-hidden="true" />
            )}
          </button>

          {user ? (
            <>
              <Link
                to="/user/$id"
                params={{ id: user.id }}
                search={{ tab: "Posts" }}
                className="topbar__user"
                aria-label={userName}
              >
                <img
                  src={getFromCdn(user.avatar)}
                  className="avatar avatar--sm"
                  alt={userName}
                  width={32}
                  height={32}
                />
                <span className="topbar__user-name truncate">{userName}</span>
              </Link>
              <Link
                to="/auth/logout"
                aria-label="Logout"
                title="Logout"
                className="btn--icon btn--icon-danger"
              >
                <LogOut size={18} strokeWidth={1.85} aria-hidden="true" />
              </Link>
            </>
          ) : (
            <Link to="/auth/login" search={{ redirect: "/" }} className="btn btn--primary">
              <LogIn size={15} strokeWidth={1.85} aria-hidden="true" /> Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
