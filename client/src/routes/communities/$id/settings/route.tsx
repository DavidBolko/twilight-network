import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { ArrowLeft, BellIcon, Compass, Home } from "lucide-react";
import { api } from "../../../../api";
import type { CommunityType, CurrentUser } from "../../../../types";

export const Route = createFileRoute("/communities/$id/settings")({
  beforeLoad: async ({ context: { queryClient }, params, location }) => {
    const currentUser = await queryClient
      .ensureQueryData<CurrentUser | null>({
        queryKey: ["currentUser"],
        queryFn: () => api.get<CurrentUser>("users/me").catch(() => null),
      })
      .catch(() => null);

    if (!currentUser) {
      throw redirect({
        to: "/auth/login",
        search: { redirect: location.href },
      });
    }

    const community = await queryClient.ensureQueryData<CommunityType>({
      queryKey: ["community", params.id],
      queryFn: () => api.get(`communities/${encodeURIComponent(params.id)}`),
    });

    if (!community.canManage && !currentUser.isElderOwl) {
      throw redirect({
        to: "/error",
        search: { message: "You do not have permission to manage this community." },
      });
    }
  },
  component: SettingsLayout,
});

function SettingsLayout() {
  const { id } = Route.useParams();
  return (
    <div className="settings-shell">
      <aside className="settings-nav stack">
        <Link to="/" search={{ posts: "hot", time: "all" }} className="brand-mark p-2">
          TWILIGHT
        </Link>
        <nav>
          <ul className="stack stack--xs">
            <li>
              <Link
                to="/communities/$id"
                params={{ id }}
                search={{ posts: "hot", time: "month" }}
                className="nav-link"
              >
                <ArrowLeft size={18} /> Back to Community
              </Link>
            </li>
            <li>
              <Link
                to="/"
                search={{ posts: "hot", time: "all" }}
                className="nav-link"
                activeProps={{ className: "nav-link nav-link--glow" }}
                activeOptions={{ exact: true }}
              >
                <Home size={18} /> Home
              </Link>
            </li>
            <li>
              <Link
                to="/explore"
                search={{ tab: "Posts" }}
                className="nav-link"
                activeProps={{ className: "nav-link nav-link--glow" }}
              >
                <Compass size={18} /> Explore
              </Link>
            </li>
            <li>
              <Link
                to="/notifications"
                className="nav-link"
                activeProps={{ className: "nav-link nav-link--glow" }}
              >
                <BellIcon size={18} /> Notifications
              </Link>
            </li>
          </ul>
        </nav>
      </aside>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
