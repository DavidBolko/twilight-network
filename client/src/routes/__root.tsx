import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useThemeToggler, useWs } from "../hooks";
import ErrorComponent, { NotFoundComponent } from "../components/ErrorComponent";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  errorComponent: ErrorComponent,
  notFoundComponent: NotFoundComponent,
});

function Root() {
  const queryClient = useQueryClient();
  useThemeToggler();
  useWs(queryClient);

  return <Outlet />;
}
