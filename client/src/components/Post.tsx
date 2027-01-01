import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link2, MessageSquare, Pencil } from "lucide-react";
import { getDisplayName, type PostType } from "../types";
import { formatWhen, getFromCdn } from "../utils";
import { api, ApiError } from "../api";
import LikeButton from "./LikeButton";
import { DeleteButton } from "./DeleteButton";
import { SaveButton } from "./SaveButton";
import Gallery from "./Gallery";
import Modal from "./Modal";
import { useToast, useUser } from "../hooks";

type Props = PostType & {
  refetch?: () => void;
  canModerate?: boolean;
};

export default function Post(props: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useUser();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { id: routeId } = useParams({ strict: false }) as { id?: string };

  const isPostPage = location.pathname.startsWith("/post/");
  const isCommunityPage = location.pathname.startsWith("/communities/");

  const isInCommunityPage = !!props.community && isCommunityPage && routeId === String(props.community.id);
  const showCommunity = !!props.community && !isInCommunityPage;
  const isAuthor = !!currentUser && props.author.id === currentUser.id;
  const canDelete =
    !!currentUser &&
    (isAuthor || !!currentUser.isElderOwl || !!props.canModerate);

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(props.title ?? "");
  const [editText, setEditText] = useState(props.text ?? "");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const authorName = getDisplayName(props.author);
  const title = props.title ?? "";
  const text = props.text ?? "";
  const images = props.images ?? [];

  const hasTitle = title.trim().length > 0;
  const hasText = text.trim().length > 0;
  const hasImages = images.length > 0;

  const when = useMemo(() => formatWhen(props.createdAt), [props.createdAt]);
  const avatarSrc = getFromCdn(props.author.avatar);

  const goToPost = () => {
    if (isPostPage || editOpen) return;
    navigate({ to: "/post/$id", params: { id: String(props.id) } });
  };

  const copyLink = async () => {
    const url = `${window.location.origin}/post/${encodeURIComponent(props.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.info("Link copied");
    } catch {
      toast.error("Couldn't copy link");
    }
  };

  const openEdit = () => {
    setEditTitle(props.title ?? "");
    setEditText(props.text ?? "");
    setEditError(null);
    setEditOpen(true);
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setEditError(null);
    const trimmedText = editText.trim();
    if (!trimmedText && images.length === 0) {
      setEditError("Post cannot be empty.");
      return;
    }

    setSavingEdit(true);
    try {
      const fd = new FormData();
      fd.append("title", editTitle.trim());
      fd.append("text", trimmedText);
      await api.put(`posts/${encodeURIComponent(props.id)}`, fd);
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return typeof key === "string" && key.includes("post");
        },
      });
      setEditOpen(false);
      toast.success("Post updated");
      props.refetch?.();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to update post.";
      setEditError(msg);
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const deletePost = async (): Promise<void> => {
    try {
      await api.delete(`posts/${encodeURIComponent(props.id)}`);
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return typeof key === "string" && key.includes("post");
        },
      });
      toast.success("Post deleted");
      props.refetch?.();
      if (isPostPage) navigate({ to: "/", search: { posts: "hot", time: "all" } });
    } catch (err) {
      toast.error("Failed to delete post");
      throw err;
    }
  };

  return (
    <article
      className={`card post ${!isPostPage ? "card--interactive" : ""}`}
      onClick={goToPost}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (!isPostPage && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          goToPost();
        }
      }}
      tabIndex={isPostPage ? undefined : 0}
    >
      <header className="split">
        <div className="cluster cluster--md min-w-0">
          <img
            src={avatarSrc}
            alt={authorName}
            loading="lazy"
            width={40}
            height={40}
            className="avatar avatar--md"
          />

          <div className="stack stack--0 min-w-0">
            <div className="cluster cluster--xs cluster--wrap">
              <Link
                to="/user/$id"
                params={{ id: props.author.id }}
                search={{ tab: "Posts" }}
                onClick={(e) => e.stopPropagation()}
                className="post__author truncate"
              >
                {authorName}
              </Link>
              {showCommunity && props.community && (
                <>
                  <span className="post__meta">in</span>
                  <Link
                    to="/communities/$id"
                    params={{ id: String(props.community.id) }}
                    search={{ posts: "hot", time: "all" }}
                    onClick={(e) => e.stopPropagation()}
                    className="post__community truncate"
                  >
                    {props.community.name}
                  </Link>
                </>
              )}
              <span className="post__meta">· {when}</span>
            </div>
          </div>
        </div>
      </header>

      <div className="stack">
        {hasTitle && <h2 className="post__title">{title}</h2>}
        {hasText && <p className="post__text">{text}</p>}
        {hasImages && (
          <div className="post__media">
            <Gallery images={images} />
          </div>
        )}
      </div>

      <footer className="post__footer" onClick={(e) => e.stopPropagation()}>
        <div className="cluster cluster--xs">
          <LikeButton id={props.id} count={props.likesCount} filled={props.isLiked} />
          <Link
            to="/post/$id"
            params={{ id: String(props.id) }}
            className="action-pill"
            aria-label={`${props.commentsCount} comments`}
          >
            <MessageSquare size={15} strokeWidth={1.85} aria-hidden="true" />
            <span>{props.commentsCount}</span>
          </Link>
        </div>

        <div className="cluster cluster--xs">
          <button
            type="button"
            className="action-pill"
            aria-label="Copy link"
            title="Copy link"
            onClick={() => void copyLink()}
          >
            <Link2 size={15} strokeWidth={1.85} aria-hidden="true" />
          </button>
          {isAuthor && (
            <button
              type="button"
              className="action-pill"
              aria-label="Edit post"
              title="Edit post"
              onClick={openEdit}
            >
              <Pencil size={14} strokeWidth={1.85} aria-hidden="true" />
            </button>
          )}
          <SaveButton postId={props.id} saved={props.isSaved} />
          <DeleteButton isAuthor={canDelete} onConfirm={deletePost} />
        </div>
      </footer>

      {editOpen && (
        <Modal
          onClose={() => !savingEdit && setEditOpen(false)}
          background={true}
          lightbox={false}
          title="Edit Post"
        >
          <form onSubmit={saveEdit} className="p-4 stack stack--md" noValidate>
            <div className="form-field">
              <label className="form-label" htmlFor={`edit-title-${props.id}`}>
                Title
              </label>
              <input
                id={`edit-title-${props.id}`}
                type="text"
                maxLength={300}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Optional title"
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor={`edit-text-${props.id}`}>
                Text
              </label>
              <textarea
                id={`edit-text-${props.id}`}
                rows={4}
                maxLength={2000}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                placeholder="Write something..."
              />
            </div>

            {editError && (
              <p className="form-alert" role="alert">
                {editError}
              </p>
            )}

            <div className="cluster cluster--end">
              <button
                type="button"
                className="btn"
                onClick={() => setEditOpen(false)}
                disabled={savingEdit}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </article>
  );
}
