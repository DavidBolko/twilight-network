import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { getFromCdn } from "../utils";
import Modal from "./Modal";
import CreateCommunity from "./CreateCommunity";
import type { CommunityType } from "../types";

interface CommunityListProps {
  title: string;
  data: CommunityType[];
  allowCreate?: boolean;
}

const PREVIEW_COUNT = 3;

export default function CommunityList({ title, data, allowCreate }: CommunityListProps) {
  const [collapsed, setCollapsed] = useState(true);
  const [open, setOpen] = useState(false);

  const visibleItems = useMemo(
    () => (collapsed ? data.slice(0, PREVIEW_COUNT) : data),
    [data, collapsed],
  );
  const restCount = Math.max(0, data.length - PREVIEW_COUNT);

  return (
    <div className="panel">
      <div className="split sidebar__section-title">
        <p className="micro-label">{title}</p>
        {allowCreate && (
          <button
            type="button"
            aria-label="Create community"
            onClick={() => setOpen(true)}
            className="btn--icon btn--icon-primary btn--icon-sm"
          >
            <PlusIcon size={15} />
          </button>
        )}
      </div>

      {data.length === 0 && <p className="text-xs p-2 italic muted">Nothing here yet.</p>}

      {visibleItems.map((c) => (
        <Link
          key={c.id}
          to="/communities/$id"
          params={{ id: String(c.id) }}
          search={{ posts: "hot", time: "all" }}
          className="nav-link"
        >
          <img
            className="avatar avatar--xs"
            src={getFromCdn(c.image)}
            alt={c.name}
            loading="lazy"
            width={24}
            height={24}
          />
          <span className="text-sm truncate">{c.name}</span>
        </Link>
      ))}

      {restCount > 0 && (
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="text-xs muted p-2 w-fit"
        >
          {collapsed ? `Show ${restCount} more...` : "Show less"}
        </button>
      )}

      {open && (
        <Modal onClose={() => setOpen(false)} background lightbox={false} title="Create Community">
          <div className="p-4">
            <CreateCommunity setIsOpen={setOpen} />
          </div>
        </Modal>
      )}
    </div>
  );
}
