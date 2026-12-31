import { useMemo, useState } from "react";
import { Users, BookOpen, ShieldCheck, Shield, ShieldOff, Settings, UserMinus } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { getDisplayName, type CommunityType, type CurrentUser } from "../types";
import { getFromCdn } from "../utils";
import { api } from "../api";
import { useToast } from "../hooks";
import Modal from "./Modal";

type Props = {
  community: CommunityType;
  me: CurrentUser | null;
};

export default function CommunityHeader({ community, me }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [showMembers, setShowMembers] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const isMember = community.members?.some((m) => m.id === me?.id) ?? false;
  const isCreatorOrAdmin =
    !!me &&
    (!!me.isElderOwl || (community.members?.some((m) => m.id === me.id && m.isCreator) ?? false));
  const canModerateMembers = !!me && (community.canManage || !!me.isElderOwl);

  const toggleModerator = async (memberId: string, name: string, isMod: boolean) => {
    setBusyMemberId(memberId);
    try {
      await api.put(
        `communities/${encodeURIComponent(community.id)}/moderators/${encodeURIComponent(memberId)}`,
      );
      await qc.invalidateQueries({ queryKey: ["community", community.id] });
      toast.success(isMod ? "Night Owl role removed" : "Promoted to Night Owl", {
        description: name,
      });
    } catch {
      toast.error("Failed to update role");
    } finally {
      setBusyMemberId(null);
    }
  };

  const kickMember = async (memberId: string, name: string) => {
    setBusyMemberId(memberId);
    try {
      await api.delete(
        `communities/${encodeURIComponent(community.id)}/members/${encodeURIComponent(memberId)}`,
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["community", community.id] }),
        qc.invalidateQueries({ queryKey: ["sidebar"] }),
      ]);
      toast.success("Member removed", { description: name });
    } catch {
      toast.error("Failed to remove member");
    } finally {
      setBusyMemberId(null);
    }
  };

  const joinMutation = useMutation({
    mutationFn: () => api.put(`communities/${encodeURIComponent(community.id)}/join`),
    onMutate: async () => {
      if (!me) return {};
      await qc.cancelQueries({ queryKey: ["community", community.id] });
      const previous = qc.getQueryData<CommunityType>(["community", community.id]);

      if (previous) {
        const alreadyMember = previous.members?.some((m) => m.id === me.id) ?? false;
        const nextMembers = alreadyMember
          ? (previous.members ?? []).filter((m) => m.id !== me.id)
          : [
              ...(previous.members ?? []),
              {
                id: me.id,
                firstName: me.firstName,
                lastName: me.lastName,
                avatar: me.avatar,
                isNightOwl: false,
                isCreator: false,
              },
            ];

        qc.setQueryData<CommunityType>(["community", community.id], {
          ...previous,
          members: nextMembers,
          membersCount: Math.max(0, previous.membersCount + (alreadyMember ? -1 : 1)),
        });
      }

      return { previous, wasMember: previous?.members?.some((m) => m.id === me.id) ?? false };
    },
    onSuccess: (_data, _vars, ctx) => {
      if (ctx?.wasMember !== undefined) {
        toast.success(ctx.wasMember ? "Left community" : "Joined community", {
          description: community.name,
        });
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(["community", community.id], ctx.previous);
      }
      toast.error("Couldn't update membership");
      console.error("Failed to toggle community membership:", err);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["community", community.id] });
      qc.invalidateQueries({ queryKey: ["sidebar"] });
    },
  });

  const orderedMembers = useMemo(
    () =>
      [...(community.members ?? [])].sort((a, b) => {
        if (a.isCreator) return -1;
        if (b.isCreator) return 1;
        if (a.isNightOwl && !b.isNightOwl) return -1;
        if (!a.isNightOwl && b.isNightOwl) return 1;
        return 0;
      }),
    [community.members],
  );

  const handleJoinClick = () => {
    if (!me) {
      void navigate({ to: "/auth/login", search: { redirect: `/communities/${community.id}` } });
      return;
    }
    joinMutation.mutate();
  };

  return (
    <div className="stack stack--0 w-full">
      <div className="community-header__banner" aria-hidden="true" />
      <div className="community-header__top">
        <img
          src={getFromCdn(community.image)}
          className="community-header__avatar"
          alt={community.name}
          loading="lazy"
          width={128}
          height={128}
        />

        <div className="stack stack--md flex-1 min-w-0">
          <div className="cluster cluster--md cluster--wrap">
            <h1 className="community-header__title truncate">{community.name}</h1>
            {me && community.canManage && (
              <Link
                to="/communities/$id/settings"
                params={{ id: community.id }}
                className="btn--icon btn--icon-primary"
                title="Community Settings"
                aria-label="Community Settings"
              >
                <Settings size={22} />
              </Link>
            )}
          </div>

          {community.description && (
            <p className="muted text-sm italic line-clamp-2">{community.description}</p>
          )}

          <div>
            <button
              type="button"
              onClick={handleJoinClick}
              disabled={joinMutation.isPending}
              className={`btn btn--wide ${isMember ? "btn--danger" : "btn--primary"}`}
            >
              {isMember ? "Leave" : "Join"}
            </button>
          </div>
        </div>
      </div>

      <div className="community-header__stats">
        <button type="button" onClick={() => setShowMembers(true)} className="community-header__stat hover-row">
          <span className="cluster muted">
            <Users size={14} />
            <span className="micro-label">Members</span>
          </span>
          <span className="text-base font-black">{community.membersCount}</span>
        </button>

        <div className="community-header__stat">
          <span className="cluster muted">
            <BookOpen size={14} />
            <span className="micro-label">Posts</span>
          </span>
          <span className="text-base font-black">{community.postCount}</span>
        </div>
      </div>

      {showMembers && (
        <Modal onClose={() => setShowMembers(false)} background={true} lightbox={false} title="Community Members">
          <div className="member-list">
            {orderedMembers.map((member) => {
              const name = getDisplayName(member);
              const isBusy = busyMemberId === member.id;
              const canToggleMod = isCreatorOrAdmin && !member.isCreator;
              const canKick =
                canModerateMembers &&
                !member.isCreator &&
                member.id !== me?.id &&
                (isCreatorOrAdmin || !member.isNightOwl);

              return (
                <div key={member.id} className="member-row">
                  <Link
                    to="/user/$id"
                    params={{ id: member.id }}
                    search={{ tab: "Posts" }}
                    className="cluster cluster--md min-w-0 flex-1"
                    onClick={() => setShowMembers(false)}
                  >
                    <img
                      src={getFromCdn(member.avatar)}
                      className="avatar avatar--md"
                      alt={name}
                      loading="lazy"
                      width={40}
                      height={40}
                    />
                    <div className="stack stack--0 min-w-0">
                      <span className="font-bold text-sm truncate">{name}</span>
                      {(member.isCreator || member.isNightOwl) ? (
                        <span className="role-label">
                          {member.isCreator ? <ShieldCheck size={12} /> : <Shield size={12} />}
                          {member.isCreator ? "Creator" : "Night Owl"}
                        </span>
                      ) : (
                        <span className="micro-label">Member</span>
                      )}
                    </div>
                  </Link>

                  {(canToggleMod || canKick) && (
                    <div className="cluster cluster--xs shrink-0">
                      {canToggleMod && (
                        <button
                          type="button"
                          className="btn--icon btn--icon-primary"
                          disabled={isBusy}
                          title={member.isNightOwl ? "Remove Night Owl" : "Promote to Night Owl"}
                          aria-label={
                            member.isNightOwl
                              ? `Demote ${name}`
                              : `Promote ${name} to Night Owl`
                          }
                          onClick={() => void toggleModerator(member.id, name, member.isNightOwl)}
                        >
                          {member.isNightOwl ? <ShieldOff size={15} /> : <Shield size={15} />}
                        </button>
                      )}
                      {canKick && (
                        <button
                          type="button"
                          className="btn--icon btn--icon-danger"
                          disabled={isBusy}
                          title="Kick member"
                          aria-label={`Remove ${name}`}
                          onClick={() => void kickMember(member.id, name)}
                        >
                          <UserMinus size={15} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}
