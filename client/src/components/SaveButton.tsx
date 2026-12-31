import { useState, type SyntheticEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookmarkIcon } from "lucide-react";
import { api, ApiError } from "../api";
import { useToast } from "../hooks";

interface SaveButtonProps {
  postId: string;
  saved: boolean;
}

type SaveResponse = { saved: boolean };

export const SaveButton = ({ postId, saved }: SaveButtonProps) => {
  const navigate = useNavigate();
  const toast = useToast();
  const [override, setOverride] = useState<{ base: boolean; value: boolean } | null>(null);

  const isSaved = override !== null && override.base === saved ? override.value : saved;

  const saveMutation = useMutation<SaveResponse, unknown, void, { prevSaved: boolean }>({
    mutationFn: () => api.put<SaveResponse>(`posts/${encodeURIComponent(postId)}/save`),
    onMutate: () => {
      const prevSaved = isSaved;
      setOverride({ base: saved, value: !prevSaved });
      return { prevSaved };
    },
    onSuccess: (res) => {
      if (res) {
        setOverride({ base: saved, value: res.saved });
        toast.success(res.saved ? "Saved to bookmarks" : "Removed from bookmarks");
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx) setOverride({ base: saved, value: ctx.prevSaved });
      if (err instanceof ApiError && err.status === 401) {
        void navigate({ to: "/auth/login", search: { redirect: window.location.pathname } });
        return;
      }
      toast.error("Couldn't update bookmark");
    },
  });

  const handleClick = (e: SyntheticEvent) => {
    e.stopPropagation();
    if (!saveMutation.isPending) saveMutation.mutate();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={saveMutation.isPending}
      aria-label={isSaved ? "Remove saved post" : "Save post"}
      aria-pressed={isSaved}
      className={`action-pill ${isSaved ? "action-pill--saved" : ""}`}
    >
      <BookmarkIcon size={15} strokeWidth={1.85} fill={isSaved ? "currentColor" : "none"} />
    </button>
  );
};
