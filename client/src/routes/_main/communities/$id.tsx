import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useMemo, useRef } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { searchSchema } from "../../../schemas";
import { api } from "../../../api";
import { useInfiniteScroll, useUser } from "../../../hooks";
import type { CommunityType, PostType } from "../../../types";
import { PostListSkeleton, PostSkeleton } from "../../../components/Skeleton";
import CommunityHeader from "../../../components/CommunityHeader";
import CreatePost from "../../../components/CreatePost";
import { PostFilterTabs } from "../../../components/PostFilterTabs";
import Post from "../../../components/Post";
import { NothingFound } from "../../../components/Errors/NothingFound";

type PostsPageParam = { page: number; beforeCreatedAt?: string; beforeId?: string };

const PAGE_SIZE = 10;

const fetchCommunityPosts = async (
  id: string,
  sort: string,
  time: string,
  param: PostsPageParam,
): Promise<PostType[]> => {
  const qs = new URLSearchParams({
    communityId: id,
    sort,
    time,
    size: String(PAGE_SIZE),
  });
  if (sort === "new" && param.beforeCreatedAt && param.beforeId) {
    qs.set("beforeCreatedAt", param.beforeCreatedAt);
    qs.set("beforeId", param.beforeId);
  } else {
    qs.set("page", String(param.page));
  }
  return api.get(`posts?${qs.toString()}`);
};

const getNextPostsParam = (
  sort: string,
  lastPage: PostType[],
  allPages: PostType[][],
): PostsPageParam | undefined => {
  if (!lastPage || lastPage.length < PAGE_SIZE) return undefined;
  if (sort === "new") {
    const last = lastPage[lastPage.length - 1];
    return { page: allPages.length, beforeCreatedAt: last.createdAt, beforeId: last.id };
  }
  return { page: allPages.length };
};

export const Route = createFileRoute("/_main/communities/$id")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search: { posts, time } }) => ({ posts, time }),
  loader: async ({ context: { queryClient }, params: { id }, deps: { posts, time } }) => {
    await Promise.all([
      queryClient.ensureQueryData({
        queryKey: ["community", id],
        queryFn: () => api.get(`communities/${encodeURIComponent(id)}`),
      }),
      queryClient.ensureInfiniteQueryData({
        queryKey: ["community-posts", id, posts, time],
        initialPageParam: { page: 0 } as PostsPageParam,
        queryFn: ({ pageParam }) => fetchCommunityPosts(id, posts, time, pageParam),
        getNextPageParam: (lastPage: PostType[], allPages) => getNextPostsParam(posts, lastPage, allPages),
      }),
    ]);
  },
  component: CommunityPage,
  pendingComponent: () => (
    <div className="feed-column">
      <PostListSkeleton />
    </div>
  ),
});

function CommunityPage() {
  const { id } = useParams({ from: "/_main/communities/$id" });
  const navigate = useNavigate({ from: "/communities/$id" });
  const { posts: activeSort, time: activeTime } = Route.useSearch();
  const user = useUser();

  const { data: community } = useQuery<CommunityType>({
    queryKey: ["community", id],
    queryFn: () => api.get(`communities/${encodeURIComponent(id)}`),
  });

  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ["community-posts", id, activeSort, activeTime],
    initialPageParam: { page: 0 } as PostsPageParam,
    queryFn: ({ pageParam }) => fetchCommunityPosts(id, activeSort, activeTime, pageParam),
    getNextPageParam: (lastPage, allPages) => getNextPostsParam(activeSort, lastPage, allPages),
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useInfiniteScroll(scrollRef, fetchNextPage, hasNextPage, isFetchingNextPage);

  const posts = useMemo(() => data?.pages.flat() ?? [], [data]);

  if (!community) {
    return (
      <div className="feed-column">
        <PostListSkeleton />
      </div>
    );
  }

  return (
    <div className="feed-column">
      <div className="card card--flush">
        <CommunityHeader community={community} me={user} />
      </div>

      <div className="composer-card">
        <CreatePost communityId={id} />
      </div>

      <PostFilterTabs
        activeSort={activeSort}
        activeTime={activeTime}
        onChange={(sort, time) => navigate({ search: { posts: sort, time } })}
      />

      <div className="stack stack--md flex-1">
        {posts.length > 0 ? (
          <ul className="stack stack--md">
            {posts.map((post) => (
              <li key={post.id}>
                <Post {...post} canModerate={community.canManage} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="card">
            <NothingFound message="No posts found in this community." />
          </div>
        )}

        <div ref={scrollRef} className="sentinel" />

        {isFetchingNextPage && <PostSkeleton />}
      </div>
    </div>
  );
}
