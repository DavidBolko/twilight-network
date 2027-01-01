import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ImageIcon, Loader2, LogIn, SendIcon, XIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { useToast, useUser } from "../hooks";
import { getFromCdn } from "../utils";
import {
  ALLOWED_IMAGE_TYPES,
  createPostSchema,
  getDisplayName,
  MAX_IMAGE_SIZE_BYTES,
  type CreatePostInput,
} from "../types";

const IMAGES_MAX = 10;
const EMPTY_FILES: File[] = [];

type Props = {
  communityId?: string | number;
  onPosted?: () => void;
};

function useImagePreviews(files: File[]) {
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);

  useEffect(() => {
    return () => {
      previews.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [previews]);

  return previews;
}

export default function CreatePost({ communityId, onPosted }: Props) {
  const user = useUser();
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    setError,
    formState: { isSubmitting, errors, isValid },
  } = useForm<CreatePostInput>({
    resolver: zodResolver(createPostSchema),
    defaultValues: { title: "", text: "", images: [] },
    mode: "onChange",
  });

  const files = watch("images") ?? EMPTY_FILES;
  const previews = useImagePreviews(files);

  const createPostMutation = useMutation({
    mutationFn: async (data: CreatePostInput) => {
      const selectedFiles = data.images ?? [];
      const fd = new FormData();

      if (data.title?.trim()) fd.append("title", data.title.trim());
      if (data.text?.trim()) fd.append("text", data.text.trim());
      fd.append("type", selectedFiles.length > 0 ? "Image" : "Text");
      if (communityId) fd.append("communityId", String(communityId));
      selectedFiles.forEach((file) => fd.append("images", file));

      return api.post("posts", fd);
    },
    onSuccess: async () => {
      reset();
      toast.success("Post published");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["posts"] }),
        queryClient.invalidateQueries({ queryKey: ["community-posts"] }),
      ]);
      onPosted?.();
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError ? err.message || "Failed to create post." : "Failed to create post.";
      setError("root", { message: msg });
      toast.error(msg);
    },
  });

  const isPosting = isSubmitting || createPostMutation.isPending;

  const pickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []).filter(
      (f) =>
        (ALLOWED_IMAGE_TYPES as readonly string[]).includes(f.type) &&
        f.size <= MAX_IMAGE_SIZE_BYTES,
    );

    const hasInvalid = (e.target.files?.length ?? 0) !== picked.length;
    setFileError(
      hasInvalid ? "Only JPEG, PNG, WebP, and GIF images up to 8 MB are allowed." : null,
    );
    setValue("images", [...files, ...picked].slice(0, IMAGES_MAX), { shouldValidate: true });
    e.target.value = "";
  };

  const removeFile = (idx: number) => {
    setFileError(null);
    setValue(
      "images",
      files.filter((_, i) => i !== idx),
      { shouldValidate: true },
    );
  };

  const submit = handleSubmit(async (data) => {
    try {
      await createPostMutation.mutateAsync(data);
    } catch {
      // Error surfaced via mutation onError
    }
  });

  if (!user) {
    return (
      <div className="composer-guest">
        <span className="text-sm muted">Sign in to share a thought or image.</span>
        <Link to="/auth/login" search={{ redirect: window.location.pathname }} className="btn btn--primary">
          <LogIn size={15} aria-hidden="true" /> Sign In
        </Link>
      </div>
    );
  }

  return (
    <form className="composer-shell" onSubmit={submit} noValidate>
      <img
        src={getFromCdn(user.avatar)}
        alt={getDisplayName(user)}
        className="avatar avatar--md"
        width={40}
        height={40}
      />

      <div className="stack stack--md flex-1">
        <div className="stack stack--xs">
          <input
            {...register("title")}
            type="text"
            placeholder="Title (optional)"
            aria-label="Post title (optional)"
            className="composer__title"
          />
          <textarea
            {...register("text")}
            placeholder="What's on your mind tonight?"
            aria-label="Post content"
            className="composer__text"
          />
          {previews.length > 0 && (
            <div className="composer__previews">
              {previews.map((url, idx) => (
                <div key={url} className="composer__preview">
                  <img src={url} alt={`Preview ${idx + 1}`} />
                  <button
                    type="button"
                    aria-label="Remove image"
                    className="composer__remove"
                    onClick={() => removeFile(idx)}
                    disabled={isPosting}
                  >
                    <XIcon size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {(errors.title || errors.text || errors.images || fileError || errors.root) && (
          <div className="form-alert" role="alert">
            {errors.title?.message || errors.text?.message || errors.images?.message || fileError || errors.root?.message}
          </div>
        )}

        <div className="split divider-t composer__footer">
          <div className="cluster">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={pickFiles}
            />
            <button
              type="button"
              aria-label="Add images"
              className="btn--icon btn--icon-primary"
              onClick={() => fileRef.current?.click()}
              disabled={isPosting}
              title="Add images"
            >
              <ImageIcon size={18} aria-hidden="true" />
            </button>
            <span className="micro-label">
              {files.length}/{IMAGES_MAX}
            </span>
          </div>

          <button type="submit" aria-label="Publish post" disabled={!isValid || isPosting} className="btn btn--primary">
            {isPosting ? (
              <Loader2 size={16} className="spin" aria-hidden="true" />
            ) : (
              <SendIcon size={16} aria-hidden="true" />
            )}
            <span>Post</span>
          </button>
        </div>
      </div>
    </form>
  );
}
