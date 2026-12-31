# Agents Guide — Twilight Network

Operational guide for engineers and coding agents working in `twilight-network`.

## 1. Quick Orientation

- **`client/`**: React 19.3 + TypeScript 6.0 + Vite 8 + TanStack Router/Query + Zustand + pure modern OOCSS (`client/src/styles/`) + SignalR 11.
- **`server/`**: ASP.NET Core (`.NET 11.0`) + EF Core 11 + Npgsql 11 (PostgreSQL 16) + SignalR + `SixLabors.ImageSharp` 4.x.
- **Local DB**: Local PostgreSQL 16 on `localhost:5432` (`appsettings.Development.json` uses `postgres` / `admin123`). Production connection strings must come from environment variables.
- **Auth**: Native HttpOnly Cookie Auth (`twilight_session`), `IPasswordHasher<ApplicationUser>`, `X-Requested-With: XMLHttpRequest` CSRF mitigation, and same-origin proxy (`/api`, `/hubs`, `/uploads`).

See [architecture.md](architecture.md) for endpoints/entities/routes and [design.md](design.md) for OOCSS layers, tokens, and component classes.

## 2. Common Commands

Run from the repository root (`package.json` + `scripts/dev.mjs`):

```bash
npm run dev          # Start backend (.NET) and frontend (Vite) together
npm run dev:watch    # Start backend with hot-reload + frontend together
npm run dev:server   # Backend only (http://localhost:5277)
npm run dev:client   # Frontend only (http://localhost:5173)
npm run db:migrate -- <MigrationName>
npm run db:update    # Apply EF Core migrations to local PostgreSQL
npm run db:seed      # Seed categories and demo data (idempotent)
npm run build        # Build backend and frontend
npm run lint         # Run ESLint on client/
npm run audit        # Check NuGet and npm vulnerabilities
npm run setup        # Restore backend and install frontend dependencies
```

## 3. Backend Guardrails (`server/`)

1. Decorate protected endpoints and SignalR hubs with `[Authorize]` and verify ownership/membership server-side (`ChannelParticipants`, community membership, author/`ElderOwl`).
2. Never return raw EF entities — always project to DTOs (never expose `PasswordHash` or `Email`).
3. User ID claim is `"sub"`. SignalR uses `SubUserIdProvider`.
4. Add `.AsNoTracking()` on every read query; never put `.Include()` before `.Select()`. Clamp `page >= 0`, `size` to `1..50`, and apply deterministic `.OrderBy(...)` before `.Skip()`/`.Take()`.
5. Use filtered includes or separate `COUNT` queries instead of loading full `Likes`/`SavedBy` collections.
6. Validate image uploads in `ImageService` via content-type allowlist, `Image.IdentifyAsync` format/dimension checks, metadata stripping, and canonicalized paths inside `wwwroot/uploads/`.
7. **ImageSharp 4.x license**: Release builds require a Six Labors license key (`SixLaborsLicenseKey` / `sixlabors.lic`, free community license for OSS / small projects < $1M revenue).
8. Keep dependencies pinned to patched stable versions; do not auto-upgrade major versions blindly. Never commit production credentials.

## 4. Frontend Guardrails (`client/`)

1. **No Tailwind CSS**: Style exclusively using OOCSS layers in `client/src/styles/{tokens,base,objects,components,utilities}.css`. Use semantic CSS variables (`var(--bg)`, `var(--surface)`, `var(--border)`, `var(--text)`, `var(--muted)`, `var(--primary)`, `var(--danger)`).
2. Keep Zod schemas in `client/src/types.ts` aligned with backend DTOs (`Guid` strings, `firstName`/`lastName`/`fullName`, string notification types). Use `getDisplayName(...)`.
3. Send `credentials: "include"` and `"X-Requested-With": "XMLHttpRequest"` via `client/src/api.ts`; sanitize login `redirect` params to relative paths only.
4. Wrap query params with `encodeURIComponent(...)` and pass media keys through `getFromCdn(...)`.
5. Attach `ref={scrollRef}` to a sentinel element outside `<ul>` when using `useInfiniteScroll`.
6. Clean up `URL.createObjectURL`, `setTimeout`, and `Audio` instances in `useEffect` cleanups.
7. Keep dark and light mode contrast and keyboard accessibility (`aria-label`, `type="button"`, `<li>` inside `<ul>`, `alt`, `focus-visible`).
8. Do not add unused default exports to route files (breaks TanStack Router code-splitting).

## 5. Domain Glossary

- **`ElderOwl`**: Global moderator/admin role (`ApplicationUser.IsElderOwl`, emitted as `"roles": "ElderOwl"` claim).
- **`NightOwls`**: Per-community moderators (M:N table `CommunityNightOwls`).
- **`DIRECT` channel**: Private chat channel created (idempotently) between two users when a friendship request is accepted.
- **Soft delete**: `Post` and `Comment` use `IsDeleted` with EF Core global query filters (`!IsDeleted`).
