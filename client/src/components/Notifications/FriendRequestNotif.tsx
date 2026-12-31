import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../api";
import { useToast } from "../../hooks";
import { getDisplayName, type Actor } from "../../types";
import { getFromCdn } from "../../utils";

export default function FriendRequestNotif({
  actor,
  resourceId,
}: {
  actor: Actor | null;
  resourceId: string | null;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<"idle" | "accepted" | "declined">("idle");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!actor || !resourceId) return null;

  const displayName = getDisplayName(actor);

  const accept = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await api.patch(`friendship/${encodeURIComponent(resourceId)}/accept`);
      setStatus("accepted");
      toast.success("Friend request accepted", { description: displayName });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["friendshipStatus", actor.id] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["channels"] }),
      ]);
    } catch {
      setError("Failed to accept request.");
      toast.error("Failed to accept request");
    } finally {
      setPending(false);
    }
  };

  const decline = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await api.patch(`friendship/${encodeURIComponent(resourceId)}/decline`);
      setStatus("declined");
      toast.info("Friend request declined");
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch {
      setError("Failed to decline request.");
      toast.error("Failed to decline request");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="card card--interactive cluster cluster--md p-4">
      <img
        src={getFromCdn(actor.avatar)}
        className="avatar avatar--md"
        alt={displayName}
        loading="lazy"
        width={40}
        height={40}
      />
      <div className="stack stack--xs flex-1 min-w-0">
        <p className="text-xs font-bold">{displayName} wants to be your friend.</p>
        {status === "idle" ? (
          <div className="cluster cluster--xs">
            <button type="button" className="btn btn--primary" disabled={pending} onClick={accept}>
              Accept
            </button>
            <button type="button" className="btn btn--danger" disabled={pending} onClick={decline}>
              Decline
            </button>
          </div>
        ) : (
          <p className="text-xs muted">
            {status === "accepted" ? "You are now friends." : "Request declined."}
          </p>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
    </div>
  );
}
