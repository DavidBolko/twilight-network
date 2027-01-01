import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { Grid2X2, User, Users } from "lucide-react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { exploreSearchSchema } from "../../schemas";
import { useDebounce, useInfiniteScroll } from "../../hooks";
import type { CommunityType, PostType, User as AppUser } from "../../types";
import { api } from "../../api";
import { SearchInput } from "../../components/SearchInput";
import Post from "../../components/Post";
import { NothingFound } from "../../components/Errors/NothingFound";
import ErrorComponent from "../../components/ErrorComponent";
import { getFromCdn } from "../../utils";
import UserCard from "../../components/UserCard";

const PAGE_SIZE = 10;

const tabs = [
  { icon: <Grid2X2 size={18} aria-hidden="true" />, name: "Posts" as const },
  { icon: <Users size={18} aria-hidden="true" />, name: "Communities" as const },
  { icon: <User size={18} aria-hidden="true" />, name: "Users" as const },
];

export const Route = createFileRoute("/_main/explore")({
  validateSearch: (search) => exploreSearchSchema.parse(search),
  component: ExplorePage,
});

function ExplorePage() {
  const { tab: activeTabName, q } = useSearch({ from: "/_main/explore" });
  return <ExploreContent key={q ?? ""} initialQuery={q ?? ""} activeTabName={activeTabName} />;
}

function ExploreContent({
  initialQuery,
  activeTabName,
}: {
  initialQuery: string;
  activeTabName: (typeof tabs)[number]["name"];
}) {
  const navigate = useNavigate({ from: "/explore" });
  const [queryString, setQueryString] = useState(initialQuery);
  const query = useDebounce(queryString.trim());
  const encodedQuery = encodeURIComponent(query);

  const postsQ = useInfiniteQuery<PostType[]>({
    queryKey: ["posts-explore", query],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.get(`posts?query=${encodedQuery}&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (lastPage, allPages) =>
      lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
    enabled: activeTabName === "Posts",
    placeholderData: keepPreviousData,
  });

  const comsQ = useInfiniteQuery<CommunityType[]>({
    queryKey: ["communities-explore", query],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.get(`communities?name=${encodedQuery}&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (lastPage, allPages) =>
      lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
    enabled: activeTabName === "Communities",
    placeholderData: keepPreviousData,
  });

  const peopleQ = useInfiniteQuery<AppUser[]>({
    queryKey: ["users-explore", query],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.get(`users?name=${encodedQuery}&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (lastPage, allPages) =>
      lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
    enabled: activeTabName === "Users",
    placeholderData: keepPreviousData,
  });

  const activeQ =
    activeTabName === "Posts" ? postsQ : activeTabName === "Communities" ? comsQ : peopleQ;

  const posts = useMemo(
    () => (activeTabName === "Posts" ? postsQ.data?.pages.flat() ?? [] : []),
    [activeTabName, postsQ.data],
  );
  const coms = useMemo(
    () => (activeTabName === "Communities" ? comsQ.data?.pages.flat() ?? [] : []),
    [activeTabName, comsQ.data],
  );
  const people = useMemo(
    () => (activeTabName === "Users" ? peopleQ.data?.pages.flat() ?? [] : []),
    [activeTabName, peopleQ.data],
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useInfiniteScroll(
    scrollRef,
    activeQ.fetchNextPage,
    activeQ.hasNextPage ?? false,
    activeQ.isFetchingNextPage,
  );

  return (
    <div className="feed-column">
      <header className="page-header">
        <div className="stack stack--0">
          <h1 className="page-header__title">Explore</h1>
          <p className="page-header__sub">Discover posts, communities, and people.</p>
        </div>
      </header>

      <div className="search-card">
        <SearchInput onChange={setQueryString} value={queryString} />
      </div>

      <div className="tabs" role="tablist" aria-label="Explore categories">
        {tabs.map((tab) => (
          <button
            key={tab.name}
            type="button"
            role="tab"
            aria-selected={tab.name === activeTabName}
            onClick={() => navigate({ search: { tab: tab.name, q: queryString.trim() || undefined } })}
            className={`tab ${tab.name === activeTabName ? "tab--active" : ""}`}
          >
            {tab.icon} {tab.name}
          </button>
        ))}
      </div>

      {activeQ.isError && (
        <div className="card">
          <ErrorComponent error={activeQ.error} reset={() => void activeQ.refetch()} compact />
        </div>
      )}

      {!activeQ.isError && activeTabName === "Posts" &&
        (posts.length > 0 ? (
          <ul className="stack stack--md">
            {posts.map((p) => (
              <li key={p.id}>
                <Post {...p} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="card">
            <NothingFound message="No posts found." />
          </div>
        ))}

      {!activeQ.isError && activeTabName === "Communities" &&
        (coms.length > 0 ? (
          <ul className="stack stack--md">
            {coms.map((c) => (
              <li key={c.id}>
                <Link
                  to="/communities/$id"
                  params={{ id: String(c.id) }}
                  search={{ posts: "hot", time: "month" }}
                  className="card card--interactive cluster cluster--md p-4"
                >
                  <img
                    src={c.image ? getFromCdn(c.image) : "/avatar.png"}
                    alt={c.name}
                    loading="lazy"
                    width={40}
                    height={40}
                    className="avatar avatar--md"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{c.name}</p>
                    {c.description && <p className="text-xs muted line-clamp-1">{c.description}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="card">
            <NothingFound message="No communities found." />
          </div>
        ))}

      {!activeQ.isError && activeTabName === "Users" &&
        (people.length > 0 ? (
          <ul className="stack stack--md">
            {people.map((u) => (
              <li key={u.id}>
                <UserCard {...u} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="card">
            <NothingFound message="No users found." />
          </div>
        ))}

      <div ref={scrollRef} className="sentinel" />
    </div>
  );
}
