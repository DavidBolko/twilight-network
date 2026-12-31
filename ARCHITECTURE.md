# Twilight Network — Architecture

Current architecture of `twilight-network`.

## 1. System Overview & Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| **Frontend** | React 19.3, TypeScript 6.0, Vite 8.4, React Compiler | SPA in `client/`, dev proxy (`/api`, `/hubs`, `/uploads`), `babel-plugin-react-compiler`, manual chunks (`tanstack`, `signalr`, `zod`). TS pinned to `6.0.x` until `typescript-eslint` supports TS 7. |
| **Routing** | `@tanstack/react-router` (v1.172) | File-based routing (`autoCodeSplitting: true`), typed `RouterContext` (`{ queryClient }`), `defaultPreload: "intent"`, `defaultViewTransition: true`. |
| **Server State** | `@tanstack/react-query` (v5.109) | `staleTime: 30_000`, `retry: 1`, optimistic `useMutation` for likes/saves/comments/community joins, keyset cursor pagination for `"new"` feed. |
| **Client State** | `zustand` (v5.1), React Context | `useChatStore` (`chatOpen`), `useThemeStore` (`dark_mode`), `UserContext`, `ToastContext`. |
| **Forms & Validation** | `react-hook-form` (v7.94), `zod` (v4.6), `@hookform/resolvers` | Synced with backend DTOs (`Guid` strings, `fullName`/`firstName`/`lastName`, enum strings). |
| **API Type Codegen** | `@hey-api/openapi-ts` | Configured in `client/openapi-ts.config.ts` (`npm run api:gen` against running `/openapi/v1.json` → `client/src/api/generated/`). |
| **Testing** | Vitest | Unit tests for utils, display names, and Zod schemas (`npm run test`). |
| **Styling** | Pure modern CSS (OOCSS + `@layer` + CSS variables + nesting) | Located in `client/src/styles/` (no Tailwind/PostCSS). |
| **Icons / Media** | `lucide-react`, native HTML5 `Audio` | Notification sound `/notif.wav` via `useSound()` (no `howler`). |
| **Real-Time Client** | `@microsoft/signalr` (v11.0) | Same-origin `/hubs/chat` & `/hubs/notifications` with `withCredentials: true`. |
| **Authentication** | Native HttpOnly Cookie Auth | `twilight_session` (`HttpOnly`, `SameSite=Lax`, `Secure` outside Dev), `IPasswordHasher<ApplicationUser>`, `X-Requested-With` CSRF guard. |
| **Backend** | ASP.NET Core (`.NET 11.0`) | Web API in `server/` with `/health`, Brotli/Gzip response compression, and immutable `Cache-Control` for `/uploads/*`. |
| **ORM / Database** | EF Core 11, Npgsql 11, PostgreSQL 16 | Local Postgres (`localhost:5432`, `admin123` in `appsettings.Development.json`), PostgreSQL full-text search (`ToTsVector` + `WebSearchToTsQuery` with `ILike` fallback) + keyset cursor pagination. |
| **Image Processing** | `SixLabors.ImageSharp` (v4.1.4) | Managed C#; format allowlist (JPEG/PNG/WebP/GIF), dimension/pixel cap, `AutoOrient`, metadata strip, WebP quality 80, canonicalized paths. |

## 2. Backend (`server/`)

- **Pipeline (`Program.cs`)**: `AddControllers`, `AddOpenApi`, `AddProblemDetails`, `AddHealthChecks` (`/health`), `AddSignalR`, `AddResponseCompression` (Brotli/Gzip over HTTPS), `SubUserIdProvider`, `IPasswordHasher<ApplicationUser>`, `ImageService`, `ChannelService`, Cookie Auth (`twilight_session`), `X-Requested-With: XMLHttpRequest` CSRF middleware, rate limiting (`120 req/min` global, `10 req/min` `"auth"` policy), CORS from config, immutable static caching on `/uploads/*`, `UseExceptionHandler`, `UseHttpsRedirection` (non-Dev).
- **Hubs**: `ChatHub` (`/hubs/chat`, `[Authorize]` + `ChannelParticipants` membership check), `NotificationHub` (`/hubs/notifications`, `[Authorize]`, `SubUserIdProvider`).
- **Controllers**: `AuthController`, `CategoriesController`, `ChannelsController`, `CommentsController`, `CommunitiesController`, `FriendshipController`, `MessagesController`, `NotificationsController`, `PostsController` (FTS + keyset cursor pagination on `sort=new`), `UsersController`. All protected endpoints carry `[Authorize]`, all read queries use `.AsNoTracking()`, pagination clamped to `1..50` with deterministic `OrderBy`, DTO projections everywhere.
- **Data Model (`AppDbContext.cs`)**: 11 entities, `!IsDeleted` global filters on `Post`/`Comment`, composite/unique indexes (`Community.Name`, `Category.Name`, `Friendship(RequesterId, AddresseeId)`, `ChannelParticipant.UserId`, `Notification(UserId, CreatedAt)`, `Notification(UserId, IsRead)`, `Message(ChannelId, CreatedAt)`, `Post(CreatedAt)`, `Post(CommunityId, CreatedAt)`, `Post(AuthorId, CreatedAt)`, `Comment(PostId, CreatedAt)`, `Channel(LastMessageAt)`).

## 3. Frontend (`client/`)

- **Provider Tree**: `StrictMode` → `QueryClientProvider` → `UserProvider` → `ToastProvider` → `RouterProvider` (with `context={{ queryClient }}`).
- **Routes**: `_main` (`/`, `/explore`, `/notifications`, `/post/$id`, `/communities/$id`, `/user/$id`), `/communities/$id/settings` (auth + `canManage` guard), `/auth/login`, `/auth/register`, `/auth/logout`, `/error`.
- **Proxy (`vite.config.ts`)**: Dev server proxies `/api`, `/hubs` (WebSockets), and `/uploads` to `http://localhost:5277`.
- **Styles**: `client/src/index.css` imports `styles/{tokens,base,objects,components,utilities}.css`.
