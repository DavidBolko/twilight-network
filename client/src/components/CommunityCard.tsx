import { useState, type SyntheticEvent } from "react";
import { getFromCdn } from "../utils";
import type { CommunityType } from "../types";
import { Link } from "@tanstack/react-router";
import { api } from "../api";
import { useToast } from "../hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";

type CommunityCardProps = {
  community: CommunityType;
  currentUserId?: string;
};

export default function CommunityCard({ community, currentUserId }: CommunityCardProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const baseIsMember = community.members?.some((m) => m.id === currentUserId) ?? false;
  const baseMembersCount = community.membersCount ?? community.members?.length ?? 0;

  const [override, setOverride] = useState<{
    baseIsMember: boolean;
    baseMembersCount: number;
    isMember: boolean;
    membersCount: number;
  } | null>(null);

  const isSynced =
    override !== null &&
    override.baseIsMember === baseIsMember &&
    override.baseMembersCount === baseMembersCount;

  const isMember = isSynced ? override.isMember : baseIsMember;
  const membersCount = isSynced ? override.membersCount : baseMembersCount;

  const mutation = useMutation({
    mutationFn: () => api.put(`communities/${encodeURIComponent(community.id)}/join`),
    onMutate: () => {
      const prevMember = isMember;
      const prevCount = membersCount;
      setOverride({
        baseIsMember,
        baseMembersCount,
        isMember: !prevMember,
        membersCount: Math.max(0, prevCount + (prevMember ? -1 : 1)),
      });
      return { prevMember, prevCount };
    },
    onSuccess: (_data, _vars, ctx) => {
      if (ctx) {
        toast.success(ctx.prevMember ? "Left community" : "Joined community", {
          description: community.name,
        });
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        setOverride({
          baseIsMember,
          baseMembersCount,
          isMember: ctx.prevMember,
          membersCount: ctx.prevCount,
        });
      }
      toast.error("Couldn't update membership");
      console.error("Failed to update community membership:", err);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["user-communities"] });
      queryClient.invalidateQueries({ queryKey: ["sidebar"] });
      queryClient.invalidateQueries({ queryKey: ["community", community.id] });
      queryClient.invalidateQueries({ queryKey: ["user", currentUserId] });
    },
  });

  const handleJoin = (e: SyntheticEvent) => {
    e.preventDefault();
    if (!currentUserId || mutation.isPending) return;
    mutation.mutate();
  };

  return (
    <div className="card card--interactive split p-4">
      <Link
        className="cluster cluster--lg flex-1 min-w-0"
        to="/communities/$id"
        search={{ posts: "hot", time: "month" }}
        params={{ id: community.id }}
      >
        <img
          src={getFromCdn(community.image)}
          alt={community.name}
          loading="lazy"
          width={64}
          height={64}
          className="avatar avatar--lg"
        />
        <div className="stack stack--0 min-w-0">
          <span className="font-semibold text-base truncate">{community.name}</span>
          {community.description && (
            <span className="text-sm muted line-clamp-1 italic">{community.description}</span>
          )}
          <span className="text-xs muted">{membersCount} members</span>
        </div>
      </Link>

      {currentUserId && (
        <button
          type="button"
          className={`btn ${isMember ? "btn--danger" : "btn--primary"}`}
          onClick={handleJoin}
          disabled={mutation.isPending}
        >
          {isMember ? "Leave" : "Join"}
        </button>
      )}
    </div>
  );
}
