# Twilight Network — Design System (Pure Violet OOCSS)

Refined nocturnal violet Twilight aesthetic built with pure modern CSS (OOCSS, native `@layer`, CSS custom properties, native nesting). **No Tailwind CSS or PostCSS.**

## 1. Visual Direction
- **Atmosphere**: Deep violet-obsidian surfaces (`#0a0a14` / `#121222` / `#19192e`), subtle violet hairline borders, and pure violet accents (`#a78bfa` / `#7359ca` / `#c4b5fd`). Zero yellow/amber tones.
- **Logo**: Original `TWILIGHT` pure text wordmark in `Quicksand` (`700`) with subtle neon violet text-shadow (`--glow-text`), placed in the unified `Topbar`.
- **Clean active states (no badges, no glowing borders or indicator bars)**: Active nav links, tabs, filters, and chat channels use a calm surface tint (`--hover-bg`) without vertical bars, glowing underlines, or border glow. Neon glow is reserved strictly for `.brand-mark`, `.btn--primary:hover`, and `.mascot-frame`.
- **No UI badges/chips**: No unread dots, notification counters, channel count pills, or role/community pill badges. Communities display inline in post meta (`in CommunityName`), roles display as plain uppercase micro-text (`.role-label`).
- **Full 4-sided rounded cards**: Every container (`.card`, `.page-header`, `.composer-card`, `.search-card`, `.filter-bar`, `.tabs`, `.post`, `.comments-card`, `.rail-card`, `.chat-window`) uses complete 4-sided `1px solid var(--border)` borders and rounded corners (`--radius-lg` / `--radius-xl`). Headers scroll naturally with content.
- **Layout Chrome**:
  - **Unified Topbar** (`--topbar-height: 3.5rem`): `TWILIGHT` wordmark, global search form (navigates to `/explore?tab=Posts&q=...`), `NotificationsPopover` (dropdown with outside-click/Escape close, marks read on open; `/notifications` kept as direct-link fallback), theme toggle, user avatar/profile link, and logout (or `Sign In`).
  - **Content-focused Sidebar** (`xl+`): `Feeds` (`Popular`, `Latest`, `Top`, `Explore`, `Saved`), `Communities` (with `+` create modal trigger), and `Managed` (shown only when the user manages at least one community).
  - **Mobile Dock** (`< 80rem`): Bottom navigation bar with `Home`, `Explore`, `Saved`/`Log In`, and `Profile`.
  - **Post detail** (`/post/$id`): Lives inside `_main/` so Topbar, Sidebar/Dock, Chat, and Discover rail remain visible.
- **Purple owl mascot**: Integrated inside `.mascot-frame` (subtle radial violet aura + drop shadow) using `/empty.png` (`Empty`), `/sad.png` (`NothingFound`, `ErrorComponent`), and `/twilight.png` (pure-violet starry `.auth-aside` on `login` and `register`).
- **Floating Chat Widget**: Two-pane rounded floating window (`46rem × 30rem` on `lg+`, full-screen on mobile) with pill launcher, integrated `.chat-search` flush bar, single `"Messages"` title in sidebar header, and pill composer.

## 2. Layer Architecture (`client/src/index.css`)
```css
@layer tokens, base, objects, components, utilities;
```
- `client/src/styles/tokens.css` — semantic Dawn Light (`:root`) & Pure Violet Twilight Dark (`.dark`) variables, spacing, radii, shadows, layout sizes (`--topbar-height`, `--bar-height`).
- `client/src/styles/base.css` — reset, atmospheric violet radial sky glow, typography, restrained form controls, scrollbar, `@keyframes`.
- `client/src/styles/objects.css` — pure structural layout primitives (`.app-shell`, `.app-main`, `.app-aside`, `.feed-column`, `.stack`, `.cluster`, `.split`, `.center-box`, `.divider-*`, `.grid-*`).
- `client/src/styles/components.css` — OOCSS components & BEM modifiers (`.topbar*`, `.notif-popover*`, `.brand-mark`, `.card`, `.page-header`, `.search-card`, `.btn`, `.nav-link`, `.sidebar`, `.dock-nav`, `.avatar`, `.tabs`, `.filter-*`, `.post`, `.composer*`, `.comments-card`, `.comment`, `.gallery`, `.community-header*`, `.profile-header*`, `.chat-*`, `.modal-*`, `.toast-*`, `.twilight-spinner`, `.mascot-frame`, `.auth-*`, `.skeleton*`).
- `client/src/styles/utilities.css` — minimal single-purpose utilities.

## 3. Breakpoints
- `sm`: `40rem` (640px)
- `md`: `48rem` (768px) — Topbar search & user name visible
- `lg`: `64rem` (1024px) — floating desktop chat window
- `xl`: `80rem` (1280px) — Sidebar + Discover rail + floating chat launcher vs mobile Dock
