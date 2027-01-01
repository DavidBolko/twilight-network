import { SearchIcon, XIcon } from "lucide-react";

type SearchInputProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  onFocus?: () => void;
  onBlur?: () => void;
};

export function SearchInput({ value, onChange, placeholder = "Search...", onFocus, onBlur }: SearchInputProps) {
  return (
    <div className="input-wrap">
      <SearchIcon className="input-icon" aria-hidden="true" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-label={placeholder}
        type="text"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="btn--icon btn--icon-sm search-clear"
        >
          <XIcon size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
