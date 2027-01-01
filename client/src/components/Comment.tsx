import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "../api";
import { useToast } from "../hooks";
import { getFromCdn } from "../utils";
import { DeleteButton } from "./DeleteButton";
import { createCommentSchema, getDisplayName, type CommentType, type CurrentUser } from "../types";

type Props = {
  c: CommentType;
  postId: string;
  me: CurrentUser | null;
  refetch: () => Promise<unknown>;
};

export default function Comment({ c, postId, me, refetch }: Props) {
  const toast = useToast();
  const canEdit = !!me && (me.id === c.author.id || !!me.isElderOwl);
  const canDelete = canEdit;
  const authorName = getDisplayName(c.author);

  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(c.content);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const start = () => {
    setEditing(true);
    setContent(c.content);
    setErr(null);
  };
  const cancel = () => {
    setEditing(false);
    setContent(c.content);
    setErr(null);
  };

  const save = async () => {
    const validation = createCommentSchema.safeParse({ content: content.trim(), postId });
    if (!validation.success) {
      setErr(validation.error.issues[0].message);
      return;
    }

    setSaving(true);
    setErr(null);
    try {
      await api.put(`comments/${c.id}`, { content: validation.data.content });
      setEditing(false);
      toast.success("Comment updated");
      await refetch();
    } catch {
      setErr("Failed to edit comment.");
      toast.error("Failed to edit comment");
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    setErr(null);
    try {
      await api.delete(`comments/${c.id}`);
      if (editing) setEditing(false);
      toast.success("Comment deleted");
      await refetch();
    } catch {
      setErr("Failed to delete comment.");
      toast.error("Failed to delete comment");
      throw new Error("Failed to delete comment.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="comment">
      <div className="split">
        <div className="cluster">
          <img
            src={getFromCdn(c.author.avatar)}
            className="avatar avatar--sm"
            alt={authorName}
            loading="lazy"
            width={32}
            height={32}
          />
          <Link to="/user/$id" params={{ id: c.author.id }} search={{ tab: "Posts" }} className="post__author text-sm">
            {authorName}
          </Link>
        </div>

        <div className="cluster cluster--xs" onClick={(e) => e.stopPropagation()}>
          {canEdit && !editing && (
            <button type="button" className="link-inline text-xs" onClick={start} disabled={saving || deleting}>
              Edit
            </button>
          )}
          <DeleteButton isAuthor={canDelete} onConfirm={del} />
        </div>
      </div>

      {!editing ? (
        <>
          <p className="comment__body">{c.content}</p>
          {err && (
            <p className="form-error comment__body" role="alert">
              {err}
            </p>
          )}
        </>
      ) : (
        <div className="comment__editor">
          <textarea
            value={content}
            aria-label="Edit comment"
            onChange={(e) => {
              setContent(e.target.value);
              if (err) setErr(null);
            }}
            className={err ? "input-error" : ""}
            disabled={saving || deleting}
            placeholder="Edit your comment..."
          />
          {err && (
            <p className="form-error" role="alert">
              {err}
            </p>
          )}
          <div className="cluster cluster--end">
            <button type="button" className="btn" onClick={cancel} disabled={saving || deleting}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={save}
              disabled={saving || deleting || !content.trim()}
            >
              {saving ? <Loader2 size={14} className="spin" /> : "Save"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
