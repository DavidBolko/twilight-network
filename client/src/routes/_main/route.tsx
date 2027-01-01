import { createFileRoute, Outlet } from "@tanstack/react-router";
import Dock from "../../components/Dock";
import Chat from "../../components/Chat/Chat";
import Sidebar from "../../components/Sidebar";
import DiscoverRail from "../../components/DiscoverRail";
import Topbar from "../../components/Topbar";

export const Route = createFileRoute("/_main")({
  component: MainLayout,
});

function MainLayout() {
  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Topbar />

      <div className="app-shell">
        <Sidebar />
        <Dock />

        <main id="main-content" className="app-main" tabIndex={-1}>
          <Outlet />
        </main>

        <Chat />

        <aside className="app-aside">
          <DiscoverRail />
        </aside>
      </div>
    </>
  );
}
