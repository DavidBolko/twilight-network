import { useState, type FormEvent } from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  FolderPlus,
  LayoutDashboard,
  Pencil,
  Settings,
  Shield,
  ShieldOff,
  Tags,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { api, ApiError } from "../../api";
import { useDebounce, useToast, useUser } from "../../hooks";
import Modal from "../../components/Modal";
import { SearchInput } from "../../components/SearchInput";
import { getDisplayName, type CurrentUser } from "../../types";
import { getFromCdn } from "../../utils";

type AdminTab = "Overview" | "Users" | "Communities" | "Categories";

type AdminStats = {
  usersCount: number;
  elderOwlsCount: number;
  communitiesCount: number;
  postsCount: number;
  commentsCount: number;
  messagesCount: number;
};

type AdminUser = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  avatar: string | null;
  isElderOwl: boolean;
  createdAt: string;
  postsCount: number;
  communitiesCount: number;
};

type AdminCommunity = {
  id: string;
  name: string;
  description: string | null;
  image: string | null;
  categoryName: string | null;
  membersCount: number;
  postsCount: number;
  creatorName: string;
};

type CategoryItem = {
  id: number;
  name: string;
};

const TABS: { name: AdminTab; icon: React.ReactNode }[] = [
  { name: "Overview", icon: <LayoutDashboard size={15} /> },
  { name: "Users", icon: <Users size={15} /> },
  { name: "Communities", icon: <Shield size={15} /> },
  { name: "Categories", icon: <Tags size={15} /> },
];

export const Route = createFileRoute("/_main/admin")({
  beforeLoad: async ({ context: { queryClient }, location }) => {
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

    if (!currentUser.isElderOwl) {
      throw redirect({
        to: "/error",
        search: { message: "Only ElderOwl administrators can access this page." },
      });
    }
  },
  component: AdminPage,
});

function AdminPage() {
  const user = useUser();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<AdminTab>("Overview");
  const [userSearch, setUserSearch] = useState("");
  const [communitySearch, setCommunitySearch] = useState("");
  const debouncedUserSearch = useDebounce(userSearch.trim());
  const debouncedCommunitySearch = useDebounce(communitySearch.trim());

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCommunity | null>(null);
  const [deletingCommunity, setDeletingCommunity] = useState(false);

  const [newCategoryName, setNewCategoryName] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState("");

  const statsQ = useQuery<AdminStats>({
    queryKey: ["admin", "stats"],
    queryFn: () => api.get("admin/stats"),
    enabled: !!user?.isElderOwl && tab === "Overview",
  });

  const usersQ = useQuery<AdminUser[]>({
    queryKey: ["admin", "users", debouncedUserSearch],
    queryFn: () =>
      api.get(
        `admin/users?q=${encodeURIComponent(debouncedUserSearch)}&page=0&size=30`,
      ),
    enabled: !!user?.isElderOwl && tab === "Users",
  });

  const communitiesQ = useQuery<AdminCommunity[]>({
    queryKey: ["admin", "communities", debouncedCommunitySearch],
    queryFn: () =>
      api.get(
        `admin/communities?q=${encodeURIComponent(debouncedCommunitySearch)}&page=0&size=30`,
      ),
    enabled: !!user?.isElderOwl && tab === "Communities",
  });

  const categoriesQ = useQuery<CategoryItem[]>({
    queryKey: ["categories"],
    queryFn: () => api.get("categories"),
    enabled: !!user?.isElderOwl && tab === "Categories",
  });

  const toggleElderOwl = async (target: AdminUser) => {
    setBusyUserId(target.id);
    const name = getDisplayName(target);
    try {
      await api.put(`admin/users/${encodeURIComponent(target.id)}/elder-owl`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "stats"] }),
      ]);
      toast.success(
        target.isElderOwl ? "ElderOwl role revoked" : "Promoted to ElderOwl",
        { description: name },
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update role.");
    } finally {
      setBusyUserId(null);
    }
  };

  const confirmDeleteCommunity = async () => {
    if (!deleteTarget) return;
    setDeletingCommunity(true);
    try {
      await api.delete(`communities/${encodeURIComponent(deleteTarget.id)}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "communities"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "stats"] }),
        queryClient.invalidateQueries({ queryKey: ["sidebar"] }),
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
      ]);
      toast.success("Community deleted", { description: deleteTarget.name });
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete community.");
    } finally {
      setDeletingCommunity(false);
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2) {
      toast.error("Category name must be at least 2 characters.");
      return;
    }
    setAddingCategory(true);
    try {
      await api.post("categories", { name: trimmed });
      setNewCategoryName("");
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Category created", { description: trimmed });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to create category.");
    } finally {
      setAddingCategory(false);
    }
  };

  const handleSaveCategory = async (id: number) => {
    const trimmed = editingCatName.trim();
    if (trimmed.length < 2) {
      toast.error("Category name must be at least 2 characters.");
      return;
    }
    try {
      await api.put(`categories/${id}`, { name: trimmed });
      setEditingCatId(null);
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Category updated");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update category.");
    }
  };

  const handleDeleteCategory = async (cat: CategoryItem) => {
    try {
      await api.delete(`categories/${cat.id}`);
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Category deleted", { description: cat.name });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete category.");
    }
  };

  return (
    <div className="feed-column">
      <header className="page-header">
        <div className="stack stack--0">
          <h1 className="page-header__title">Admin Dashboard</h1>
          <p className="page-header__sub">Platform overview, users, communities, and categories.</p>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Admin sections">
        {TABS.map((t) => (
          <button
            key={t.name}
            type="button"
            role="tab"
            aria-selected={tab === t.name}
            onClick={() => setTab(t.name)}
            className={`tab ${tab === t.name ? "tab--active" : ""}`}
          >
            {t.icon} {t.name}
          </button>
        ))}
      </div>

      {tab === "Overview" && (
        <section className="admin-stats">
          <div className="card admin-stat-card">
            <span className="micro-label">Users</span>
            <strong className="admin-stat-card__value">{statsQ.data?.usersCount ?? "—"}</strong>
          </div>
          <div className="card admin-stat-card">
            <span className="micro-label">Elder Owls</span>
            <strong className="admin-stat-card__value">{statsQ.data?.elderOwlsCount ?? "—"}</strong>
          </div>
          <div className="card admin-stat-card">
            <span className="micro-label">Communities</span>
            <strong className="admin-stat-card__value">
              {statsQ.data?.communitiesCount ?? "—"}
            </strong>
          </div>
          <div className="card admin-stat-card">
            <span className="micro-label">Posts</span>
            <strong className="admin-stat-card__value">{statsQ.data?.postsCount ?? "—"}</strong>
          </div>
          <div className="card admin-stat-card">
            <span className="micro-label">Comments</span>
            <strong className="admin-stat-card__value">{statsQ.data?.commentsCount ?? "—"}</strong>
          </div>
          <div className="card admin-stat-card">
            <span className="micro-label">Messages</span>
            <strong className="admin-stat-card__value">{statsQ.data?.messagesCount ?? "—"}</strong>
          </div>
        </section>
      )}

      {tab === "Users" && (
        <section className="card settings-card">
          <SearchInput value={userSearch} onChange={setUserSearch} />
          <ul className="stack stack--xs">
            {(usersQ.data ?? []).map((u) => {
              const name = getDisplayName(u);
              const isSelf = u.id === user?.id;
              return (
                <li key={u.id} className="admin-row">
                  <Link
                    to="/user/$id"
                    params={{ id: u.id }}
                    search={{ tab: "Posts" }}
                    className="cluster cluster--md min-w-0 flex-1"
                  >
                    <img
                      src={getFromCdn(u.avatar)}
                      alt={name}
                      className="avatar avatar--sm"
                      loading="lazy"
                    />
                    <div className="stack stack--0 min-w-0">
                      <span className="text-sm font-semibold truncate">{name}</span>
                      <div className="cluster cluster--xs cluster--wrap">
                        {u.isElderOwl && (
                          <span className="role-badge role-badge--creator">
                            <Shield size={11} /> ElderOwl
                          </span>
                        )}
                        <span className="text-xs muted">
                          {u.postsCount} posts · {u.communitiesCount} communities
                        </span>
                      </div>
                    </div>
                  </Link>

                  <button
                    type="button"
                    className={u.isElderOwl ? "btn btn--danger" : "btn btn--ghost"}
                    disabled={isSelf || busyUserId === u.id}
                    onClick={() => void toggleElderOwl(u)}
                    title={isSelf ? "You cannot revoke your own role" : undefined}
                  >
                    {u.isElderOwl ? (
                      <>
                        <ShieldOff size={14} /> Revoke
                      </>
                    ) : (
                      <>
                        <Shield size={14} /> Make ElderOwl
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === "Communities" && (
        <section className="card settings-card">
          <SearchInput value={communitySearch} onChange={setCommunitySearch} />
          <ul className="stack stack--xs">
            {(communitiesQ.data ?? []).map((c) => (
              <li key={c.id} className="admin-row">
                <Link
                  to="/communities/$id"
                  params={{ id: c.id }}
                  search={{ posts: "hot", time: "month" }}
                  className="cluster cluster--md min-w-0 flex-1"
                >
                  <img
                    src={getFromCdn(c.image)}
                    alt={c.name}
                    className="avatar avatar--sm"
                    loading="lazy"
                  />
                  <div className="stack stack--0 min-w-0">
                    <span className="text-sm font-semibold truncate">{c.name}</span>
                    <span className="text-xs muted truncate">
                      {c.membersCount} members · {c.postsCount} posts
                      {c.categoryName ? ` · ${c.categoryName}` : ""}
                    </span>
                  </div>
                </Link>

                <div className="cluster cluster--xs shrink-0">
                  <Link
                    to="/communities/$id/settings"
                    params={{ id: c.id }}
                    className="btn btn--ghost"
                  >
                    <Settings size={14} /> Manage
                  </Link>
                  <button
                    type="button"
                    className="btn btn--danger"
                    onClick={() => setDeleteTarget(c)}
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "Categories" && (
        <section className="card settings-card">
          <form onSubmit={handleAddCategory} className="cluster cluster--sm">
            <input
              type="text"
              className="flex-1"
              maxLength={50}
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="New category name..."
              aria-label="New category name"
            />
            <button type="submit" className="btn btn--primary" disabled={addingCategory}>
              <FolderPlus size={15} /> Add
            </button>
          </form>

          <ul className="stack stack--xs">
            {(categoriesQ.data ?? []).map((cat) => (
              <li key={cat.id} className="admin-row">
                {editingCatId === cat.id ? (
                  <div className="cluster cluster--xs flex-1">
                    <input
                      type="text"
                      className="flex-1"
                      maxLength={50}
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      aria-label="Edit category name"
                    />
                    <button
                      type="button"
                      className="btn--icon btn--icon-primary"
                      aria-label="Save category"
                      onClick={() => void handleSaveCategory(cat.id)}
                    >
                      <Check size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn--icon"
                      aria-label="Cancel edit"
                      onClick={() => setEditingCatId(null)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-sm font-semibold flex-1 truncate">{cat.name}</span>
                    <div className="cluster cluster--xs shrink-0">
                      <button
                        type="button"
                        className="btn--icon btn--icon-primary"
                        aria-label={`Edit ${cat.name}`}
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setEditingCatName(cat.name);
                        }}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn--icon btn--icon-danger"
                        aria-label={`Delete ${cat.name}`}
                        onClick={() => void handleDeleteCategory(cat)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {deleteTarget && (
        <Modal
          onClose={() => !deletingCommunity && setDeleteTarget(null)}
          background={true}
          lightbox={false}
          title="Delete Community"
        >
          <div className="p-4 stack stack--lg">
            <h2 className="text-lg font-semibold">Delete {deleteTarget.name}?</h2>
            <p className="text-sm muted">
              This will permanently remove the community and all its posts.
            </p>
            <div className="cluster cluster--end">
              <button
                type="button"
                className="btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingCommunity}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void confirmDeleteCommunity()}
                disabled={deletingCommunity}
              >
                {deletingCommunity ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
