import { createContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { currentUserSchema, type CurrentUser } from "../types";

// eslint-disable-next-line react-refresh/only-export-components
export const UserContext = createContext<CurrentUser | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery<CurrentUser | null>({
    queryKey: ["currentUser"],
    queryFn: async () => {
      try {
        const response = await api.get("users/me");
        return currentUserSchema.parse(response);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          return null;
        }
        console.error("Failed to load current user:", error);
        return null;
      }
    },
    retry: false,
    staleTime: 1000 * 60 * 5,
  });

  // Render immediately so route loaders fetch in parallel with GET /users/me (zero waterfall)
  return <UserContext.Provider value={data ?? null}>{children}</UserContext.Provider>;
}
