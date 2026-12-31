import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FileText, Loader2, SearchIcon, XIcon } from "lucide-react";
import { api } from "../api";
import { useDebounce } from "../hooks";
import { getDisplayName, type CommunityType, type PostType, type User } from "../types";
import { getFromCdn } from "../utils";

type SearchOption =
  | { kind: "community"; id: string; label: string; sub: string; image?: string | null }
  | { kind: "user"; id: string; label: string; sub: string; image?: string | null }
  | { kind: "post"; id: string; label: string; sub: string };

export default function GlobalSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const trimmed = query.trim();
  const debounced = useDebounce(trimmed, 200);
  const encoded = encodeURIComponent(debounced);
  const searchEnabled = open && debounced.length > 0;

  const communitiesQ = useQuery<CommunityType[]>({
    queryKey: ["quick-search", "communities", debounced],
    queryFn: () => api.get(`communities?name=${encoded}&page=0&size=4`),
    enabled: searchEnabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const usersQ = useQuery<User[]>({
    queryKey: ["quick-search", "users", debounced],
    queryFn: () => api.get(`users?name=${encoded}&page=0&size=4`),
    enabled: searchEnabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const postsQ = useQuery<PostType[]>({
    queryKey: ["quick-search", "posts", debounced],
    queryFn: () => api.get(`posts?query=${encoded}&page=0&size=4`),
    enabled: searchEnabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const isFetching = searchEnabled && (communitiesQ.isFetching || usersQ.isFetching || postsQ.isFetching);

  const groups = useMemo(() => {
    const communities: SearchOption[] = (communitiesQ.data ?? []).map((c) => ({
      kind: "community",
      id: String(c.id),
      label: c.name,
      sub: `${c.membersCount} members`,
      image: c.image,
    }));

    const users: SearchOption[] = (usersQ.data ?? []).map((u) => ({
      kind: "user",
      id: u.id,
      label: getDisplayName(u),
      sub: u.about?.trim() || "Member",
      image: u.avatar,
    }));

    const posts: SearchOption[] = (postsQ.data ?? []).map((p) => ({
      kind: "post",
      id: String(p.id),
      label: p.title?.trim() || p.text?.trim().slice(0, 72) || "Untitled post",
      sub: p.community ? `${getDisplayName(p.author)} in ${p.community.name}` : getDisplayName(p.author),
    }));

    return { communities, users, posts };
  }, [communitiesQ.data, usersQ.data, postsQ.data]);

  const flatItems = useMemo(
    () => [...groups.communities, ...groups.users, ...groups.posts],
    [groups],
  );

  useEffect(() => {
    const handleGlobalKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };

    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const closeAndClearFocus = () => {
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
  };

  const goToOption = (item: SearchOption) => {
    closeAndClearFocus();
    if (item.kind === "community") {
      void navigate({
        to: "/communities/$id",
        params: { id: item.id },
        search: { posts: "hot", time: "all" },
      });
    } else if (item.kind === "user") {
      void navigate({
        to: "/user/$id",
        params: { id: item.id },
        search: { tab: "Posts" },
      });
    } else {
      void navigate({
        to: "/post/$id",
        params: { id: item.id },
      });
    }
  };

  const goToExplore = () => {
    closeAndClearFocus();
    void navigate({
      to: "/explore",
      search: { tab: "Posts", q: trimmed || undefined },
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeAndClearFocus();
      return;
    }

    if (e.key === "ArrowDown") {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
      return;
    }

    if (e.key === "ArrowUp") {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0 && flatItems[activeIndex]) {
        goToOption(flatItems[activeIndex]);
      } else if (trimmed) {
        goToExplore();
      }
    }
  };

  const showPopover = open && trimmed.length > 0;
  const communityOffset = 0;
  const userOffset = groups.communities.length;
  const postOffset = userOffset + groups.users.length;
  const hasResults = flatItems.length > 0;

  return (
    <div ref={anchorRef} className="topbar__search" role="search">
      <div className="input-wrap">
        {isFetching ? (
          <Loader2 className="input-icon spin" aria-hidden="true" />
        ) : (
          <SearchIcon className="input-icon" aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search Twilight..."
          aria-label="Search Twilight"
          aria-expanded={showPopover}
          aria-controls="global-search-results"
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            className="btn--icon btn--icon-sm search-clear"
          >
            <XIcon size={14} />
          </button>
        ) : (
          <span className="search-shortcut" aria-hidden="true">
            Ctrl K
          </span>
        )}
      </div>

      {showPopover && (
        <div id="global-search-results" className="search-popover" role="listbox">
          {!hasResults && !isFetching && debounced === trimmed && (
            <p className="text-sm muted p-3">No matches for &ldquo;{trimmed}&rdquo;.</p>
          )}

          {!hasResults && isFetching && (
            <p className="text-sm muted p-3">Searching...</p>
          )}

          {groups.communities.length > 0 && (
            <div className="search-group">
              <p className="micro-label search-group__title">Communities</p>
              {groups.communities.map((item, idx) => {
                const index = communityOffset + idx;
                return (
                  <button
                    key={`c-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={activeIndex === index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => goToOption(item)}
                    className={`search-item ${activeIndex === index ? "search-item--active" : ""}`}
                  >
                    <img
                      src={getFromCdn(item.kind === "community" ? item.image : undefined)}
                      alt=""
                      className="avatar avatar--sm"
                    />
                    <div className="stack stack--0 min-w-0 flex-1">
                      <span className="text-sm font-semibold truncate">{item.label}</span>
                      <span className="text-xs muted truncate">{item.sub}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {groups.users.length > 0 && (
            <div className="search-group">
              <p className="micro-label search-group__title">People</p>
              {groups.users.map((item, idx) => {
                const index = userOffset + idx;
                return (
                  <button
                    key={`u-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={activeIndex === index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => goToOption(item)}
                    className={`search-item ${activeIndex === index ? "search-item--active" : ""}`}
                  >
                    <img
                      src={getFromCdn(item.kind === "user" ? item.image : undefined)}
                      alt=""
                      className="avatar avatar--sm"
                    />
                    <div className="stack stack--0 min-w-0 flex-1">
                      <span className="text-sm font-semibold truncate">{item.label}</span>
                      <span className="text-xs muted truncate">{item.sub}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {groups.posts.length > 0 && (
            <div className="search-group">
              <p className="micro-label search-group__title">Posts</p>
              {groups.posts.map((item, idx) => {
                const index = postOffset + idx;
                return (
                  <button
                    key={`p-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={activeIndex === index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => goToOption(item)}
                    className={`search-item ${activeIndex === index ? "search-item--active" : ""}`}
                  >
                    <FileText size={16} className="muted shrink-0" aria-hidden="true" />
                    <div className="stack stack--0 min-w-0 flex-1">
                      <span className="text-sm font-semibold truncate">{item.label}</span>
                      <span className="text-xs muted truncate">{item.sub}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="search-popover__footer">
            <button type="button" onClick={goToExplore} className="search-item text-sm link-inline">
              <SearchIcon size={15} aria-hidden="true" />
              <span className="truncate">See all results for &ldquo;{trimmed}&rdquo;</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
