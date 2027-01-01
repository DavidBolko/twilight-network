import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { useToast } from "../../hooks";
import Loader from "../../components/Loader";

export const Route = createFileRoute("/auth/logout")({
  component: Logout,
});

function Logout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const didRunRef = useRef(false);

  useEffect(() => {
    if (didRunRef.current) return;
    didRunRef.current = true;

    const logout = async () => {
      try {
        await api.post("auth/logout");
      } catch {
        // Ignore if session already expired
      } finally {
        queryClient.setQueryData(["currentUser"], null);
        queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "currentUser" });
        toast.info("Signed out");
        await navigate({ to: "/", search: { posts: "hot", time: "all" } });
      }
    };

    void logout();
  }, [queryClient, navigate, toast]);

  return (
    <div className="pt-64">
      <Loader />
    </div>
  );
}
