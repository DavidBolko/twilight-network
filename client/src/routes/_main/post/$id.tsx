import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useState, type SyntheticEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Send } from "lucide-react";
import Post from "../../../components/Post";
import { createCommentSchema, type CommentType, type PostType } from "../../../types";
import { api, ApiError } from "../../../api";
import ErrorComponent from "../../../components/ErrorComponent";
import Comment from "../../../components/Comment";
import { CommentListSkeleton, PostListSkeleton } from "../../../components/Skeleton";
import { useUser } from "../../../hooks.tsx";

const fetchPost = (id: string) => api.get<PostType>(`posts/${encodeURIComponent(id)}`);
const fetchComments = (id: string) => api.get<CommentType[]>(`comments/${encodeURIComponent(id)}`);

export const Route = createFileRoute("/_main/post/$id")({
  component: PostPage,
  loader: async ({ context: { queryClient }, params: { id } }) => {
    await queryClient.ensureQueryData({
      queryKey: ["post", id],
      queryFn: () => fetchPost(id),
    });
  },
  pendingComponent: () => (
    <div className="feed-column">
      <PostListSkeleton count={1} />
      <div className="comments-card">
        <CommentListSkeleton />
      </div>
    </div>
  ),
  errorComponent: ErrorComponent,
});

function PostPage() {
  const user = useUser();
  const qc = useQueryClient();
  const { id } = useParams({ from: "/_main/post/$id" });

  const [comment, setComment] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const postQ = useQuery({
    queryKey: ["post", id],
    queryFn: () => fetchPost(id),
    retry: false,
  });

  const commentsQ = useQuery({
    queryKey: ["comments", id],
    queryFn: () => fetchComments(id),
    enabled: !!postQ.data,
    retry: false,
  });

  const sendCommentMutation = useMutation({
    mutationFn: async (content: string) => {
      return api.post<CommentType>("comments", { content: content.trim(), postId: id });
    },
    onMutate: async (rawContent: string) => {
      const trimmed = rawContent.trim();
      await Promise.all([
        qc.cancelQueries({ queryKey: ["comments", id] }),
        qc.cancelQueries({ queryKey: ["post", id] }),
      ]);

      const previousComments = qc.getQueryData<CommentType[]>(["comments", id]);
      const previousPost = qc.getQueryData<PostType>(["post", id]);

      setComment("");
      setErrorMessage(null);

      if (user) {
        const optimisticComment: CommentType = {
          id: -Date.now(),
          content: trimmed,
          createdAt: new Date().toISOString(),
          author: {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            avatar: user.avatar,
          },
        };
        qc.setQueryData<CommentType[]>(["comments", id], (old = []) => [optimisticComment, ...old]);
      }

      qc.setQueryData<PostType>(["post", id], (old) =>
        old ? { ...old, commentsCount: old.commentsCount + 1 } : old,
      );

      return { previousComments, previousPost };
    },
    onError: (err, rawContent, ctx) => {
      if (ctx?.previousComments !== undefined) {
        qc.setQueryData(["comments", id], ctx.previousComments);
      }
      if (ctx?.previousPost !== undefined) {
        qc.setQueryData(["post", id], ctx.previousPost);
      }
      setComment(rawContent);
      setErrorMessage(err instanceof ApiError ? err.message || "Failed to send comment." : "Unexpected error occurred.");
    },
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["comments", id] }),
        qc.invalidateQueries({ queryKey: ["post", id] }),
      ]);
    },
  });

  const isSending = sendCommentMutation.isPending;
  const canSend = !!user && comment.trim().length > 0 && !isSending;

  const handleSendComment = (e: SyntheticEvent) => {
    e.preventDefault();
    const validation = createCommentSchema.safeParse({ content: comment, postId: id });
    if (!validation.success) {
      setErrorMessage(validation.error.issues[0].message);
      return;
    }
    sendCommentMutation.mutate(validation.data.content);
  };

  if (postQ.isLoading) {
    return (
      <div className="feed-column">
        <PostListSkeleton count={1} />
        <div className="comments-card">
          <CommentListSkeleton />
        </div>
      </div>
    );
  }

  if (postQ.error) {
    throw postQ.error instanceof ApiError && postQ.error.status === 404
      ? new Error("Post not found.")
      : postQ.error;
  }

  if (!postQ.data) throw new Error("Post not found.");

  const post = postQ.data;
  const comments = commentsQ.data ?? [];

  return (
    <div className="feed-column">
      <header className="page-header">
        <div className="cluster">
          <Link to="/" search={{ posts: "hot", time: "all" }} className="btn--icon btn--icon-primary" aria-label="Back to feed">
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <h1 className="page-header__title">Post</h1>
        </div>
      </header>

      <Post {...post} refetch={postQ.refetch} />

      <div className="comments-card stack stack--0">
        <div className="cluster p-4 divider-b">
          <p className="font-semibold">Comments</p>
          <span className="text-xs muted">{comments.length}</span>
        </div>

        {!user && (
          <p className="text-xs muted p-4">
            You must be{" "}
            <Link to="/auth/login" search={{ redirect: `/post/${id}` }} className="link-inline">
              logged in
            </Link>{" "}
            to comment.
          </p>
        )}

        <form
          onSubmit={handleSendComment}
          className={`comment-form ${!user ? "comment-form--disabled" : ""}`}
        >
          <textarea
            disabled={!user || isSending}
            aria-label="Write a comment"
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            placeholder={user ? "Write a comment..." : "Login to write a comment"}
          />

          {errorMessage && (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="split">
            <span className={`text-xs ${comment.length > 1000 ? "danger" : "muted"}`}>
              {comment.length}/1000
            </span>
            <button
              type="submit"
              aria-label="Send comment"
              disabled={!canSend}
              className="btn--icon btn--icon-primary"
            >
              {isSending ? (
                <Loader2 size={18} className="spin" aria-hidden="true" />
              ) : (
                <Send size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </form>

        {commentsQ.isLoading ? (
          <CommentListSkeleton />
        ) : comments.length > 0 ? (
          <ul className="stack stack--0 divider-list">
            {comments.map((c) => (
              <li key={c.id} className="hover-row">
                <Comment c={c} postId={String(id)} me={user} refetch={commentsQ.refetch} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted text-sm p-4">No comments yet.</p>
        )}
      </div>
    </div>
  );
}
