export function PostSkeleton({ withMedia = false }: { withMedia?: boolean }) {
  return (
    <div className="card post stack stack--md" aria-hidden="true">
      <div className="cluster cluster--md">
        <div className="skeleton skeleton--circle skeleton--avatar-md" />
        <div className="stack stack--xs flex-1">
          <div className="skeleton skeleton--line skeleton--line-sm" />
          <div className="skeleton skeleton--line-sm" style={{ width: "28%" }} />
        </div>
      </div>
      <div className="stack">
        <div className="skeleton skeleton--title" />
        <div className="skeleton skeleton--line" />
        <div className="skeleton skeleton--line skeleton--line-short" />
        {withMedia && <div className="skeleton skeleton--media" />}
      </div>
    </div>
  );
}

export function PostListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="stack stack--md" role="status" aria-label="Loading posts">
      {Array.from({ length: count }, (_, idx) => (
        <PostSkeleton key={idx} withMedia={idx === 0} />
      ))}
    </div>
  );
}

export function CommentListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="stack stack--0 divider-list" role="status" aria-label="Loading comments">
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="comment stack" aria-hidden="true">
          <div className="cluster">
            <div className="skeleton skeleton--circle skeleton--avatar-sm" />
            <div className="skeleton skeleton--line-sm" style={{ width: "30%" }} />
          </div>
          <div className="comment__body stack stack--xs">
            <div className="skeleton skeleton--line" />
            <div className="skeleton skeleton--line skeleton--line-short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="feed-column" role="status" aria-label="Loading profile">
      <div className="card card--flush">
        <div className="profile-header__banner" aria-hidden="true" />
        <div className="profile-header__top">
          <div className="stack stack--md flex-1">
            <div className="skeleton skeleton--circle skeleton--avatar-xl" />
            <div className="skeleton skeleton--title" />
            <div className="skeleton skeleton--line" />
            <div className="skeleton skeleton--line skeleton--line-short" />
          </div>
        </div>
      </div>
      <PostListSkeleton count={2} />
    </div>
  );
}
