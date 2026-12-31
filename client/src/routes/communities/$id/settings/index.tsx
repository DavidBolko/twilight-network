import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  Loader2,
  Save,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserMinus,
} from "lucide-react";
import { api, ApiError } from "../../../../api";
import { useToast, useUser } from "../../../../hooks";
import Modal from "../../../../components/Modal";
import { SearchInput } from "../../../../components/SearchInput";
import {
  ALLOWED_IMAGE_TYPES,
  getDisplayName,
  MAX_IMAGE_SIZE_BYTES,
  type CommunityType,
} from "../../../../types";
import { getFromCdn } from "../../../../utils";

export const Route = createFileRoute("/communities/$id/settings/")({
  component: GeneralSettings,
});

function GeneralSettings() {
  const { id } = Route.useParams();
  const { data: community } = useQuery<CommunityType>({
    queryKey: ["community", id],
    queryFn: () => api.get(`communities/${encodeURIComponent(id)}`),
  });

  if (!community) return null;

  return <CommunitySettingsContent key={community.id} id={id} community={community} />;
}

function CommunitySettingsContent({
  id,
  community,
}: {
  id: string;
  community: CommunityType;
}) {
  const user = useUser();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: categories = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: ["categories"],
    queryFn: () => api.get("categories"),
    staleTime: 5 * 60_000,
  });

  const [name, setName] = useState(community.name);
  const [description, setDescription] = useState(community.description ?? "");
  const [categoryId, setCategoryId] = useState(
    community.categoryId ? String(community.categoryId) : "",
  );
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memberQuery, setMemberQuery] = useState("");
  const [pendingMemberId, setPendingMemberId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const isCreatorOrAdmin = useMemo(() => {
    if (!user) return false;
    if (user.isElderOwl) return true;
    return community.members.some((m) => m.id === user.id && m.isCreator);
  }, [user, community]);

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    const list = [...community.members].sort((a, b) => {
      if (a.isCreator) return -1;
      if (b.isCreator) return 1;
      if (a.isNightOwl && !b.isNightOwl) return -1;
      if (!a.isNightOwl && b.isNightOwl) return 1;
      return getDisplayName(a).localeCompare(getDisplayName(b));
    });
    if (!q) return list;
    return list.filter((m) => getDisplayName(m).toLowerCase().includes(q));
  }, [community.members, memberQuery]);

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setError("Only JPEG, PNG, WebP, and GIF images are allowed.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError("Maximum image size is 8 MB.");
      e.target.value = "";
      return;
    }

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const url = URL.createObjectURL(file);
    previewRef.current = url;
    setImageFile(file);
    setImagePreview(url);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 3 || trimmedName.length > 60) {
      setError("Community name must be between 3 and 60 characters.");
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", trimmedName);
      fd.append("description", description.trim());
      if (categoryId) fd.append("categoryId", categoryId);
      if (imageFile) fd.append("image", imageFile);

      const updated = await api.put<CommunityType>(
        `communities/${encodeURIComponent(id)}`,
        fd,
      );
      queryClient.setQueryData(["community", id], updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sidebar"] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
      ]);

      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
      setImageFile(null);
      setImagePreview(null);
      toast.success("Community updated");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to update community.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleModerator = async (memberId: string, memberName: string, isCurrentlyMod: boolean) => {
    setPendingMemberId(memberId);
    try {
      await api.put(
        `communities/${encodeURIComponent(id)}/moderators/${encodeURIComponent(memberId)}`,
      );
      await queryClient.invalidateQueries({ queryKey: ["community", id] });
      toast.success(
        isCurrentlyMod ? "Night Owl role removed" : "Promoted to Night Owl",
        { description: memberName },
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update role.");
    } finally {
      setPendingMemberId(null);
    }
  };

  const kickMember = async (memberId: string, memberName: string) => {
    setPendingMemberId(memberId);
    try {
      await api.delete(
        `communities/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", id] }),
        queryClient.invalidateQueries({ queryKey: ["sidebar"] }),
      ]);
      toast.success("Member removed", { description: memberName });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to remove member.");
    } finally {
      setPendingMemberId(null);
    }
  };

  const handleDeleteCommunity = async () => {
    setDeleting(true);
    try {
      await api.delete(`communities/${encodeURIComponent(id)}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sidebar"] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
      ]);
      setDeleteOpen(false);
      toast.success("Community deleted", { description: community.name });
      await navigate({ to: "/", search: { posts: "hot", time: "all" } });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete community.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="feed-column">
      <header className="page-header">
        <div className="stack stack--0">
          <h1 className="page-header__title">Community Settings</h1>
          <p className="page-header__sub">{community.name}</p>
        </div>
      </header>

      <section className="card settings-card">
        <div className="stack stack--xs">
          <h2 className="text-lg font-bold">General</h2>
          <p className="text-xs muted">Update the community name, description, category, and icon.</p>
        </div>

        <form onSubmit={handleSave} className="stack stack--lg" noValidate>
          <div className="cluster cluster--lg">
            <label className="upload-avatar" aria-label="Change community image">
              <img
                src={imagePreview ?? getFromCdn(community.image)}
                alt={community.name}
              />
              <span className="settings-avatar__hint" aria-hidden="true">
                <Camera size={14} />
              </span>
              <input
                type="file"
                accept={ALLOWED_IMAGE_TYPES.join(",")}
                onChange={handleImageChange}
                className="sr-only"
              />
            </label>
            <div className="stack stack--0">
              <p className="text-sm font-semibold">Community icon</p>
              <p className="text-xs muted">JPEG, PNG, WebP or GIF up to 8 MB.</p>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="comm-name">
              Name
            </label>
            <input
              id="comm-name"
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="comm-desc">
              Description
            </label>
            <textarea
              id="comm-desc"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this community about?"
            />
            <span className="text-xs muted">{description.length}/500</span>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="comm-category">
              Category
            </label>
            <select
              id="comm-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">No category</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="form-alert">{error}</p>}

          <div className="cluster cluster--end">
            <button type="submit" disabled={saving} className="btn btn--primary">
              {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              Save Changes
            </button>
          </div>
        </form>
      </section>

      <section className="card settings-card">
        <div className="stack stack--xs">
          <h2 className="text-lg font-bold">Members &amp; Night Owls</h2>
          <p className="text-xs muted">
            {community.membersCount} members · Assign moderators or remove disruptive members.
          </p>
        </div>

        <SearchInput value={memberQuery} onChange={setMemberQuery} />

        <ul className="stack stack--xs">
          {filteredMembers.map((member) => {
            const memberName = getDisplayName(member);
            const isBusy = pendingMemberId === member.id;
            const canToggleMod = isCreatorOrAdmin && !member.isCreator;
            const canKick =
              !member.isCreator &&
              member.id !== user?.id &&
              (isCreatorOrAdmin || !member.isNightOwl);

            return (
              <li key={member.id} className="admin-row">
                <Link
                  to="/user/$id"
                  params={{ id: member.id }}
                  search={{ tab: "Posts" }}
                  className="cluster cluster--md min-w-0 flex-1"
                >
                  <img
                    src={getFromCdn(member.avatar)}
                    alt={memberName}
                    className="avatar avatar--sm"
                    loading="lazy"
                  />
                  <div className="stack stack--0 min-w-0">
                    <span className="text-sm font-semibold truncate">{memberName}</span>
                    <div className="cluster cluster--xs">
                      {member.isCreator && (
                        <span className="role-badge role-badge--creator">
                          <ShieldCheck size={11} /> Creator
                        </span>
                      )}
                      {member.isNightOwl && !member.isCreator && (
                        <span className="role-badge role-badge--mod">
                          <Shield size={11} /> Night Owl
                        </span>
                      )}
                      {!member.isCreator && !member.isNightOwl && (
                        <span className="text-xs muted">Member</span>
                      )}
                    </div>
                  </div>
                </Link>

                <div className="cluster cluster--xs shrink-0">
                  {canToggleMod && (
                    <button
                      type="button"
                      className="btn btn--ghost"
                      disabled={isBusy}
                      onClick={() => void toggleModerator(member.id, memberName, member.isNightOwl)}
                    >
                      {member.isNightOwl ? (
                        <>
                          <ShieldOff size={14} /> Demote
                        </>
                      ) : (
                        <>
                          <Shield size={14} /> Promote
                        </>
                      )}
                    </button>
                  )}
                  {canKick && (
                    <button
                      type="button"
                      className="btn btn--danger"
                      disabled={isBusy}
                      onClick={() => void kickMember(member.id, memberName)}
                      aria-label={`Remove ${memberName}`}
                    >
                      <UserMinus size={14} /> Kick
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {isCreatorOrAdmin && (
        <section className="card settings-card danger-zone">
          <div className="stack stack--xs">
            <h2 className="text-lg font-bold">Danger Zone</h2>
            <p className="text-xs muted">
              Deleting this community will permanently remove all its posts and memberships.
            </p>
          </div>
          <div>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={15} /> Delete Community
            </button>
          </div>
        </section>
      )}

      {deleteOpen && (
        <Modal
          onClose={() => !deleting && setDeleteOpen(false)}
          background={true}
          lightbox={false}
          title="Delete Community"
        >
          <div className="p-4 stack stack--lg">
            <h2 className="text-lg font-semibold">Delete {community.name}?</h2>
            <p className="text-sm muted">
              This action cannot be undone. All posts inside this community will be deleted.
            </p>
            <div className="cluster cluster--end">
              <button
                type="button"
                className="btn"
                onClick={() => setDeleteOpen(false)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void handleDeleteCommunity()}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
