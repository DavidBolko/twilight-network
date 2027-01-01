import { Clock, Flame, Sparkles } from "lucide-react";
import type { z } from "zod";
import { searchSchema } from "../schemas";

type Search = z.infer<typeof searchSchema>;

const icons = {
  new: <Clock size={18} aria-hidden="true" />,
  hot: <Flame size={18} aria-hidden="true" />,
  top: <Sparkles size={18} aria-hidden="true" />,
};

type Props = {
  activeSort: Search["posts"];
  activeTime: Search["time"];
  onChange: (sort: Search["posts"], time: Search["time"]) => void;
};

export function PostFilterTabs({ activeSort, activeTime, onChange }: Props) {
  return (
    <div className="filter-bar">
      <div className="cluster cluster--lg">
        {(["hot", "new", "top"] as Search["posts"][]).map((sort) => (
          <button
            key={sort}
            type="button"
            onClick={() => onChange(sort, activeTime)}
            aria-label={`Sort by ${sort}`}
            aria-pressed={activeSort === sort}
            className={`filter-btn ${activeSort === sort ? "filter-btn--active" : ""}`}
          >
            {icons[sort]}
            <span className="filter-btn__label">{sort}</span>
          </button>
        ))}
      </div>

      {activeSort === "top" && (
        <select
          value={activeTime}
          onChange={(e) => onChange(activeSort, e.target.value as Search["time"])}
          className="filter-select"
          aria-label="Time range"
        >
          <option value="day">Today</option>
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="year">This Year</option>
          <option value="all">All Time</option>
        </select>
      )}
    </div>
  );
}
