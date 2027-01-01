import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2Icon } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api.ts";
import { createCommunitySchema } from "../types.ts";
import { useToast } from "../hooks.tsx";

type Props = {
  setIsOpen: (open: boolean) => void;
};

export default function CreateCommunity({ setIsOpen }: Props) {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [image, setImage] = useState<File | undefined>();
  const [preview, setPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [categoryId, setCategoryId] = useState("");

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: () => api.get<{ id: number; name: string }[]>("categories"),
    staleTime: 5 * 60_000,
  });

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const file = e.target.files?.[0];
    if (!file) return;

    const result = createCommunitySchema.shape.image.safeParse(file);
    if (!result.success) {
      setError(result.error.issues[0].message);
      e.target.value = "";
      return;
    }

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const nextPreview = URL.createObjectURL(file);
    previewRef.current = nextPreview;
    setImage(file);
    setPreview(nextPreview);
  };

  const createCom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const validation = createCommunitySchema.safeParse({
      name: title,
      description: desc,
      categoryId,
      image,
    });
    if (!validation.success) {
      setError(validation.error.issues[0].message);
      return;
    }

    try {
      setIsUploading(true);
      const form = new FormData();
      form.append("name", title.trim());
      form.append("description", desc.trim());
      form.append("categoryId", categoryId);
      if (image) form.append("image", image);

      const community = await api.post<{ id: string }>("communities/create", form);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["sidebar"] }),
      ]);
      setIsOpen(false);
      toast.success("Community created", { description: title.trim() });
      await navigate({
        to: "/communities/$id",
        params: { id: community.id },
        search: { posts: "hot", time: "all" },
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "An unexpected error occurred.";
      setError(msg);
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const errStr = error.toLowerCase();
  const getOutline = (fields: string[]) => (fields.some((f) => errStr.includes(f)) ? "input-error" : "");

  return (
    <form onSubmit={createCom} noValidate className="stack stack--lg">
      <div className="cluster cluster--lg">
        <label className={`upload-avatar ${getOutline(["image", "file"])}`} aria-label="Upload community icon">
          {preview ? (
            <img src={preview} alt="Community preview" />
          ) : (
            <span className="text-xs muted">Upload</span>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={handleImageSelect}
          />
        </label>
        <input
          type="text"
          placeholder="Community title"
          aria-label="Community title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={`flex-1 ${getOutline(["name", "title"])}`}
        />
      </div>

      <select
        className={getOutline(["category"])}
        aria-label="Community category"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">Select category</option>
        {categoriesQ.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <textarea
        placeholder="Describe your community..."
        aria-label="Community description"
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
        className={getOutline(["description"])}
        rows={4}
      />

      {error && (
        <p className="form-alert" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn btn--primary w-full" disabled={isUploading}>
        {isUploading ? <Loader2Icon size={18} className="spin" /> : "Create Community"}
      </button>
    </form>
  );
}
