import { createFileRoute, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useMemo, useRef } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { userSearchSchema } from "../../../schemas";
import { api } from "../../../api";
import { useInfiniteScroll, useUser } from "../../../hooks";
import type { CommunityType, FriendshipStatusResponse, PostType, User } from "../../../types";
import Loader from "../../../components/Loader";
import { PostSkeleton, ProfileSkeleton } from "../../../components/Skeleton";
import { UserProfile } from "../../../components/UserProfile";
import Post from "../../../components/Post";
import CommunityCard from "../../../components/CommunityCard";

const PAGE_SIZE = 10;

const DEFAULT_FRIENDSHIP_STATUS: FriendshipStatusResponse = {
  status: "none",
  friendshipId: null,
  channelId: null,
};

export const Route = createFileRoute("/_main/user/$id")({
  validateSearch: (search) => userSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ context: { queryClient }, params, deps: { search } }) => {
    const encodedId = encodeURIComponent(params.id);
    const currentUser = queryClient.getQueryData(["currentUser"]);

    const tasks: Promise<unknown>[] = [
      queryClient.ensureQueryData({
        queryKey: ["user", params.id],
        queryFn: () => api.get(`users/${encodedId}`),
      }),
    ];

    if (currentUser) {
      tasks.push(
        queryClient
          .ensureQueryData<FriendshipStatusResponse>({
            queryKey: ["friendshipStatus", params.id],
            queryFn: () => api.get<FriendshipStatusResponse>(`friendship/${encodedId}/status`),
          })
          .catch(() => DEFAULT_FRIENDSHIP_STATUS),
      );
    }

    if (search.tab === "Posts") {
      tasks.push(
        queryClient.ensureInfiniteQueryData({
          queryKey: ["user-posts", params.id],
          initialPageParam: 0,
          queryFn: ({ pageParam }) =>
            api.get<PostType[]>(`posts?authorId=${encodedId}&page=${pageParam}&size=${PAGE_SIZE}`),
          getNextPageParam: (lastPage: PostType[], allPages) =>
            lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
        }),
      );
    } else if (search.tab === "Communities") {
      tasks.push(
        queryClient.ensureInfiniteQueryData({
          queryKey: ["user-communities", params.id],
          initialPageParam: 0,
          queryFn: ({ pageParam }) =>
            api.get<CommunityType[]>(`communities?userId=${encodedId}&page=${pageParam}&size=${PAGE_SIZE}`),
          getNextPageParam: (lastPage: CommunityType[], allPages) =>
            lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
        }),
      );
    }

    await Promise.all(tasks);
  },
  pendingComponent: ProfileSkeleton,
  component: UserRoute,
});

function UserRoute() {
  const { id } = useParams({ from: "/_main/user/$id" });
  const navigate = useNavigate({ from: "/user/$id" });
  const search = useSearch({ from: "/_main/user/$id" });
  const currentUser = useUser();
  const isMe = currentUser?.id === id;
  const encodedId = encodeURIComponent(id);

  const visibleTabs = useMemo(
    () => (isMe ? (["Posts", "Communities", "Saved"] as const) : (["Posts", "Communities"] as const)),
    [isMe],
  );
  const activeTab = search.tab === "Saved" && !isMe ? "Posts" : search.tab;

  const { data: userData } = useQuery<User>({
    queryKey: ["user", id],
    queryFn: () => api.get(`users/${encodedId}`),
  });

  const { data: friendshipStatus } = useQuery<FriendshipStatusResponse>({
    queryKey: ["friendshipStatus", id],
    queryFn: () => api.get(`friendship/${encodedId}/status`),
    enabled: !!currentUser && !isMe,
  });

  const postsQ = useInfiniteQuery<PostType[]>({
    queryKey: ["user-posts", id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.get(`posts?authorId=${encodedId}&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (lastPage, allPages) =>
      lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
    enabled: activeTab === "Posts",
  });

  const commsQ = useInfiniteQuery<CommunityType[]>({
    queryKey: ["user-communities", id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.get(`communities?userId=${encodedId}&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (lastPage, allPages) =>
      lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
    enabled: activeTab === "Communities",
  });

  const savedQ = useInfiniteQuery<PostType[]>({
    queryKey: ["user-saved", id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.get(`posts?saved=true&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (lastPage, allPages) =>
      lastPage?.length === PAGE_SIZE ? allPages.length : undefined,
    enabled: activeTab === "Saved" && isMe,
  });

  const activeQuery =
    activeTab === "Posts" ? postsQ : activeTab === "Communities" ? commsQ : savedQ;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useInfiniteScroll(
    scrollRef,
    activeQuery.fetchNextPage,
    activeQuery.hasNextPage ?? false,
    activeQuery.isFetchingNextPage,
  );

  const posts = useMemo(() => postsQ.data?.pages.flat() ?? [], [postsQ.data]);
  const communities = useMemo(() => commsQ.data?.pages.flat() ?? [], [commsQ.data]);
  const savedPosts = useMemo(() => savedQ.data?.pages.flat() ?? [], [savedQ.data]);

  if (!userData) {
    return <ProfileSkeleton />;
  }

  return (
    <div className="feed-column">
      <div className="card card--flush">
        <UserProfile
          data={userData}
          friendshipStatus={friendshipStatus ?? DEFAULT_FRIENDSHIP_STATUS}
        />
      </div>

      <nav className="tabs" role="tablist" aria-label="Profile sections">
        {visibleTabs.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={activeTab === cat}
            onClick={() => navigate({ search: (prev) => ({ ...prev, tab: cat }) })}
            className={`tab ${activeTab === cat ? "tab--active" : ""}`}
          >
            {cat}
          </button>
        ))}
      </nav>

      <section className="stack stack--md">
        {activeTab === "Posts" && (
          <>
            {posts.length > 0 ? (
              <ul className="stack stack--md">
                {posts.map((post) => (
                  <li key={post.id}>
                    <Post {...post} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="card">
                <p className="p-4 muted italic text-sm">No posts yet.</p>
              </div>
            )}
            {postsQ.isFetchingNextPage && <PostSkeleton />}
          </>
        )}

        {activeTab === "Communities" && (
          <>
            <div className="stack stack--md">
              {communities.map((com) => (
                <CommunityCard key={com.id} community={com} currentUserId={currentUser?.id} />
              ))}
            </div>
            {commsQ.isFetchingNextPage && (
              <div className="py-8">
                <Loader />
              </div>
            )}
          </>
        )}

        {activeTab === "Saved" && isMe && (
          <>
            {savedPosts.length > 0 ? (
              <ul className="stack stack--md">
                {savedPosts.map((post) => (
                  <li key={post.id}>
                    <Post {...post} />
                  </li>
                ))}
              </ul>
            ) : (
              !savedQ.isLoading && (
                <div className="card">
                  <p className="p-4 muted italic text-sm">No saved posts yet.</p>
                </div>
              )
            )}
            {savedQ.isFetchingNextPage && <PostSkeleton />}
          </>
        )}

        <div ref={scrollRef} className="sentinel" />
      </section>
    </div>
  );
}
