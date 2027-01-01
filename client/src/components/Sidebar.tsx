import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookmarkIcon, Compass, Home, Settings, Shield } from "lucide-react";
import { api } from "../api";
import { type CommunityType } from "../types";
import CommunityList from "./CommunityList";
import { useUser } from "../hooks";

export default function Sidebar() {
  const user = useUser();

  const communities = useQuery<CommunityType[]>({
    queryKey: ["sidebar", user?.id],
    queryFn: () => api.get(`communities?userId=${encodeURIComponent(user!.id)}&page=0&size=50`),
    staleTime: 60_000,
    enabled: !!user,
  });

  const ownedCommunities = useMemo(
    () => (communities.data ?? []).filter((c) => c.canManage),
    [communities.data],
  );

  return (
    <nav className="sidebar" aria-label="Main navigation">
      <ul className="stack stack--xs">
        <li>
          <Link
            to="/"
            search={{ posts: "hot", time: "all" }}
            className="nav-link"
            activeProps={{ className: "nav-link nav-link--glow" }}
            activeOptions={{ exact: true, includeSearch: false }}
          >
            <Home size={18} strokeWidth={1.85} aria-hidden="true" /> Home
          </Link>
        </li>
        <li>
          <Link
            to="/explore"
            search={{ tab: "Posts" }}
            className="nav-link"
            activeProps={{ className: "nav-link nav-link--glow" }}
          >
            <Compass size={18} strokeWidth={1.85} aria-hidden="true" /> Explore
          </Link>
        </li>
        {user && (
          <li>
            <Link
              to="/user/$id"
              params={{ id: user.id }}
              search={{ tab: "Saved" }}
              className="nav-link"
              activeProps={{ className: "nav-link nav-link--glow" }}
              activeOptions={{ exact: true, includeSearch: true }}
            >
              <BookmarkIcon size={18} strokeWidth={1.85} aria-hidden="true" /> Saved
            </Link>
          </li>
        )}
      </ul>

      {user && (
        <div className="sidebar__communities">
          <CommunityList title="Communities" allowCreate={true} data={communities.data ?? []} />
          {ownedCommunities.length > 0 && (
            <CommunityList title="Managed" data={ownedCommunities} />
          )}
        </div>
      )}

      {user && (
        <ul className="sidebar__footer stack stack--xs">
          <li>
            <Link
              to="/settings"
              className="nav-link"
              activeProps={{ className: "nav-link nav-link--glow" }}
            >
              <Settings size={18} strokeWidth={1.85} aria-hidden="true" /> Settings
            </Link>
          </li>
          {user.isElderOwl && (
            <li>
              <Link
                to="/admin"
                className="nav-link"
                activeProps={{ className: "nav-link nav-link--glow" }}
              >
                <Shield size={18} strokeWidth={1.85} aria-hidden="true" /> Admin
              </Link>
            </li>
          )}
        </ul>
      )}
    </nav>
  );
}
