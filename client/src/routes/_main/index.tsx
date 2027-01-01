import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useMemo, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { searchSchema } from "../../schemas";
import { api } from "../../api";
import { useInfiniteScroll } from "../../hooks";
import CreatePost from "../../components/CreatePost";
import { PostFilterTabs } from "../../components/PostFilterTabs";
import Post from "../../components/Post";
import { NothingFound } from "../../components/Errors/NothingFound";
import ErrorComponent from "../../components/ErrorComponent";
import { PostListSkeleton, PostSkeleton } from "../../components/Skeleton";
import type { PostType } from "../../types";

type Search = z.infer<typeof searchSchema>;
type PostsPageParam = { page: number; beforeCreatedAt?: string; beforeId?: string };

const PAGE_SIZE = 10;

const fetchPostsPage = async (
  sort: Search["posts"],
  time: Search["time"],
  param: PostsPageParam,
): Promise<PostType[]> => {
  const qs = new URLSearchParams({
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
  sort: Search["posts"],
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

export const Route = createFileRoute("/_main/")({
  component: FeedPage,
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search: { posts, time } }) => ({ posts, time }),
  loader: async ({ context: { queryClient }, deps: { posts, time } }) => {
    await queryClient.ensureInfiniteQueryData({
      queryKey: ["posts", posts, time],
      initialPageParam: { page: 0 } as PostsPageParam,
      queryFn: ({ pageParam }) => fetchPostsPage(posts, time, pageParam),
      getNextPageParam: (lastPage: PostType[], allPages) => getNextPostsParam(posts, lastPage, allPages),
    });
  },
  pendingComponent: () => (
    <div className="feed-column">
      <PostListSkeleton />
    </div>
  ),
});

function FeedPage() {
  const navigate = useNavigate({ from: "/" });
  const { posts: activeSort, time: activeTime } = useSearch({ from: "/_main/" });

  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, isError, error, refetch } =
    useInfiniteQuery({
      queryKey: ["posts", activeSort, activeTime],
      initialPageParam: { page: 0 } as PostsPageParam,
      queryFn: ({ pageParam }) => fetchPostsPage(activeSort, activeTime, pageParam),
      getNextPageParam: (lastPage, allPages) => getNextPostsParam(activeSort, lastPage, allPages),
    });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useInfiniteScroll(scrollRef, fetchNextPage, hasNextPage, isFetchingNextPage);

  const posts = useMemo(() => data?.pages.flat() ?? [], [data]);

  return (
    <div className="feed-column">
      <h1 className="sr-only">Home Feed</h1>

      <div className="composer-card">
        <CreatePost />
      </div>

      <PostFilterTabs
        activeSort={activeSort}
        activeTime={activeTime}
        onChange={(sort, time) => navigate({ search: { posts: sort, time } })}
      />

      {isError ? (
        <div className="card">
          <ErrorComponent error={error} reset={() => void refetch()} compact />
        </div>
      ) : posts.length > 0 ? (
        <ul className="stack stack--md">
          {posts.map((post) => (
            <li key={post.id}>
              <Post {...post} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="card">
          <NothingFound message="No posts found." />
        </div>
      )}
      <div ref={scrollRef} className="sentinel" />
      {isFetchingNextPage && <PostSkeleton />}
    </div>
  );
}
