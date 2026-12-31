import { useState, type SyntheticEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { HeartIcon } from "lucide-react";
import { api, ApiError } from "../api";

type Props = {
  filled: boolean;
  count: number;
  id: string;
};

type LikeResponse = { liked: boolean; likesCount: number };

export default function LikeButton({ filled: initialFilled, count: initialCount, id }: Props) {
  const navigate = useNavigate();
  const [override, setOverride] = useState<{
    baseFilled: boolean;
    baseCount: number;
    filled: boolean;
    count: number;
  } | null>(null);

  const isSynced =
    override !== null &&
    override.baseFilled === initialFilled &&
    override.baseCount === initialCount;

  const filled = isSynced ? override.filled : initialFilled;
  const count = isSynced ? override.count : initialCount;

  const likeMutation = useMutation<LikeResponse, unknown, void, { prevFilled: boolean; prevCount: number }>({
    mutationFn: () => api.put<LikeResponse>(`posts/${encodeURIComponent(id)}/like`),
    onMutate: () => {
      const prevFilled = filled;
      const prevCount = count;
      setOverride({
        baseFilled: initialFilled,
        baseCount: initialCount,
        filled: !prevFilled,
        count: prevFilled ? Math.max(0, prevCount - 1) : prevCount + 1,
      });
      return { prevFilled, prevCount };
    },
    onSuccess: (res) => {
      if (res) {
        setOverride({
          baseFilled: initialFilled,
          baseCount: initialCount,
          filled: res.liked,
          count: res.likesCount,
        });
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        setOverride({
          baseFilled: initialFilled,
          baseCount: initialCount,
          filled: ctx.prevFilled,
          count: ctx.prevCount,
        });
      }
      if (err instanceof ApiError && err.status === 401) {
        void navigate({ to: "/auth/login", search: { redirect: window.location.pathname } });
      }
    },
  });

  const handleClick = (e: SyntheticEvent) => {
    e.stopPropagation();
    if (!likeMutation.isPending) likeMutation.mutate();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={likeMutation.isPending}
      aria-label={filled ? "Unlike post" : "Like post"}
      aria-pressed={filled}
      className={`action-pill ${filled ? "action-pill--liked" : ""}`}
    >
      <HeartIcon size={15} strokeWidth={1.85} fill={filled ? "currentColor" : "none"} />
      <span>{count}</span>
    </button>
  );
}
