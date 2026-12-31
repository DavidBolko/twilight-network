import { useState } from "react";
import {
  Ban,
  Check,
  Clock,
  MessageCircle,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getDisplayName,
  type FriendshipStatusResponse,
  type User,
} from "../types";
import { getFromCdn } from "../utils";
import { api, ApiError } from "../api";
import { useChatStore } from "../appStores";
import { useToast, useUser } from "../hooks";

interface UserProfileProps {
  data: User;
  friendshipStatus: FriendshipStatusResponse;
}

export const UserProfile = ({ data, friendshipStatus }: UserProfileProps) => {
  const user = useUser();
  const toast = useToast();
  const queryClient = useQueryClient();
  const openChannel = useChatStore((s) => s.openChannel);
  const setChatOpen = useChatStore((s) => s.setChatOpen);

  const isMe = data.id === user?.id;
  const displayName = getDisplayName(data);
  const encodedId = encodeURIComponent(data.id);

  const [pending, setPending] = useState(false);
  const [followPending, setFollowPending] = useState(false);

  const status = friendshipStatus.status;

  const refreshFriendship = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["friendshipStatus", data.id] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["channels"] }),
    ]);

  const runAction = async (fn: () => Promise<void>, fallbackErr: string) => {
    if (!user || isMe || pending) return;
    setPending(true);
    try {
      await fn();
      await refreshFriendship();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : fallbackErr);
    } finally {
      setPending(false);
    }
  };

  const toggleFollow = async () => {
    if (!user || isMe || followPending) return;
    setFollowPending(true);
    try {
      const res = await api.put<{ isFollowing: boolean; followersCount: number }>(
        `users/${encodedId}/follow`,
      );
      queryClient.setQueryData<User>(["user", data.id], (old) =>
        old
          ? { ...old, isFollowing: res.isFollowing, followersCount: res.followersCount }
          : old,
      );
      toast.success(res.isFollowing ? "Following" : "Unfollowed", {
        description: displayName,
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update follow status.");
    } finally {
      setFollowPending(false);
    }
  };

  const handleMessage = () => {
    if (friendshipStatus.channelId) {
      openChannel(friendshipStatus.channelId);
    } else {
      setChatOpen(true);
    }
  };

  return (
    <section className="stack stack--0">
      <div className="profile-header__banner" aria-hidden="true" />
      <div className="profile-header__top">
        <div className="stack stack--md flex-1 min-w-0">
          <img
            src={getFromCdn(data.avatar)}
            className="profile-header__avatar"
            alt={displayName}
            loading="lazy"
            width={88}
            height={88}
          />

          <div className="stack stack--xs min-w-0">
            <h1 className="text-2xl font-bold truncate">{displayName}</h1>
            {data.about ? (
              <p className="post__text muted">{data.about}</p>
            ) : (
              <p className="muted italic text-sm">No bio yet.</p>
            )}
          </div>

          <div className="profile-header__stats">
            <span>
              <strong>{data.followersCount ?? 0}</strong> followers
            </span>
            <span>
              <strong>{data.followingCount ?? 0}</strong> following
            </span>
          </div>
        </div>

        {user && isMe && (
          <Link to="/settings" className="btn btn--ghost">
            <Settings size={16} />
            <span>Edit profile</span>
          </Link>
        )}

        {user && !isMe && (
          <div className="cluster cluster--xs cluster--wrap">
            {status === "blocked_by_other" ? (
              <span className="text-xs muted">Unavailable</span>
            ) : status === "blocked_by_me" ? (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={pending}
                onClick={() =>
                  void runAction(async () => {
                    await api.delete(`friendship/${encodedId}/block`);
                    toast.info("User unblocked", { description: displayName });
                  }, "Failed to unblock user.")
                }
              >
                <Ban size={15} /> Unblock
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`btn ${data.isFollowing ? "btn--ghost" : "btn--primary"}`}
                  disabled={followPending}
                  onClick={() => void toggleFollow()}
                >
                  {data.isFollowing ? <UserCheck size={15} /> : <UserPlus size={15} />}
                  <span>{data.isFollowing ? "Following" : "Follow"}</span>
                </button>

                {status === "none" && (
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn--ghost"
                    onClick={() =>
                      void runAction(async () => {
                        await api.post(`friendship/${encodedId}`);
                        toast.success("Friend request sent", { description: displayName });
                      }, "Failed to send friend request.")
                    }
                  >
                    <UserPlus size={15} /> Add friend
                  </button>
                )}

                {status === "pending_sent" && (
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn--ghost"
                    onClick={() =>
                      void runAction(async () => {
                        await api.delete(`friendship/${encodedId}`);
                        toast.info("Friend request cancelled");
                      }, "Failed to cancel request.")
                    }
                  >
                    <Clock size={15} /> Pending
                  </button>
                )}

                {status === "pending_received" && friendshipStatus.friendshipId && (
                  <>
                    <button
                      type="button"
                      disabled={pending}
                      className="btn btn--primary"
                      onClick={() =>
                        void runAction(async () => {
                          await api.patch(`friendship/${friendshipStatus.friendshipId}/accept`);
                          toast.success("Friend request accepted", { description: displayName });
                        }, "Failed to accept request.")
                      }
                    >
                      <Check size={15} /> Accept
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      className="btn btn--danger"
                      onClick={() =>
                        void runAction(async () => {
                          await api.patch(`friendship/${friendshipStatus.friendshipId}/decline`);
                          toast.info("Friend request declined");
                        }, "Failed to decline request.")
                      }
                    >
                      <X size={15} /> Decline
                    </button>
                  </>
                )}

                {status === "accepted" && (
                  <>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={handleMessage}
                    >
                      <MessageCircle size={15} /> Message
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      className="btn btn--danger"
                      onClick={() =>
                        void runAction(async () => {
                          await api.delete(`friendship/${encodedId}`);
                          toast.info("Friend removed", { description: displayName });
                        }, "Failed to remove friend.")
                      }
                    >
                      <UserMinus size={15} /> Unfriend
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={pending}
                  className="btn--icon btn--icon-danger"
                  title={`Block ${displayName}`}
                  aria-label={`Block ${displayName}`}
                  onClick={() =>
                    void runAction(async () => {
                      await api.post(`friendship/${encodedId}/block`);
                      toast.info("User blocked", { description: displayName });
                    }, "Failed to block user.")
                  }
                >
                  <Ban size={16} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
