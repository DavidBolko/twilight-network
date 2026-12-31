import { Link } from "@tanstack/react-router";
import { getDisplayName, type User } from "../types";
import { getFromCdn } from "../utils";

export default function UserCard({ firstName, lastName, avatar, id }: User) {
  const displayName = getDisplayName({ firstName, lastName });
  return (
    <Link to="/user/$id" params={{ id }} search={{ tab: "Posts" }} className="card card--interactive cluster cluster--md p-4">
      <img
        className="avatar avatar--md"
        src={getFromCdn(avatar)}
        alt={displayName}
        loading="lazy"
        width={40}
        height={40}
      />
      <p className="font-semibold truncate">{displayName}</p>
    </Link>
  );
}
