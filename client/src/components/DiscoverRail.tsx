import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Compass } from "lucide-react";
import { api } from "../api";
import type { CommunityType } from "../types";
import { getFromCdn } from "../utils";

export default function DiscoverRail() {
  const { data: communities = [] } = useQuery<CommunityType[]>({
    queryKey: ["discover-communities"],
    queryFn: () => api.get("communities?page=0&size=5"),
    staleTime: 120_000,
  });

  if (communities.length === 0) return null;

  return (
    <div className="rail-sticky">
      <section className="rail-card">
        <div className="rail-card__header">
          <span className="cluster cluster--xs">
            <Compass size={14} className="muted" aria-hidden="true" />
            <h2 className="micro-label">Discover</h2>
          </span>
          <Link to="/explore" search={{ tab: "Communities" }} className="link-inline text-xs">
            View all
          </Link>
        </div>

        <ul className="stack stack--0">
          {communities.map((c) => (
            <li key={c.id}>
              <Link
                to="/communities/$id"
                params={{ id: c.id }}
                search={{ posts: "hot", time: "all" }}
                className="rail-item"
              >
                <img
                  src={getFromCdn(c.image)}
                  alt={c.name}
                  className="avatar avatar--sm"
                  loading="lazy"
                  width={32}
                  height={32}
                />
                <div className="stack stack--0 min-w-0">
                  <span className="text-sm font-semibold truncate">{c.name}</span>
                  <span className="text-xs muted">{c.membersCount} members</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
