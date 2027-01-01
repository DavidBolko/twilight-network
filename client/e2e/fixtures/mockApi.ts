import type { Page, Route } from "@playwright/test";

export type MockRole = "elder" | "user" | null;

type MockUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatar: string;
  about: string;
  isElderOwl: boolean;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  createdAt: string;
};

type MockCommunity = {
  id: string;
  name: string;
  description: string;
  image: string;
  categoryId: number;
  categoryName: string;
  membersCount: number;
  postCount: number;
  canManage: boolean;
  creatorId: string;
  members: Array<{
    id: string;
    firstName: string;
    lastName: string;
    avatar: string;
    isNightOwl: boolean;
    isCreator: boolean;
  }>;
};

type MockPost = {
  id: string;
  title: string | null;
  text: string | null;
  type: "Text" | "Image";
  createdAt: string;
  likesCount: number;
  commentsCount: number;
  isLiked: boolean;
  isSaved: boolean;
  images: string[];
  author: { id: string; firstName: string; lastName: string; fullName: string; avatar: string };
  community: { id: string; name: string; image: string } | null;
};

type MockComment = {
  id: number;
  postId: string;
  content: string;
  createdAt: string;
  author: { id: string; firstName: string; lastName: string; fullName: string; avatar: string };
};

const ELDER_ID = "00000000-0000-4000-8000-000000000001";
const DAVID_ID = "00000000-0000-4000-8000-000000000002";
const MAYA_ID = "00000000-0000-4000-8000-000000000003";
const COMM_LOUNGE_ID = "10000000-0000-4000-8000-000000000001";
const COMM_CODE_ID = "10000000-0000-4000-8000-000000000002";
const POST_1_ID = "20000000-0000-4000-8000-000000000001";
const POST_2_ID = "20000000-0000-4000-8000-000000000002";

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

function empty(route: Route, status = 204) {
  return route.fulfill({ status, body: "" });
}

export async function setupMockApi(page: Page, options: { loggedInAs?: MockRole } = {}) {
  const users: MockUser[] = [
    {
      id: ELDER_ID,
      email: "elder@admin.com",
      firstName: "Elder",
      lastName: "Admin",
      fullName: "Elder Admin",
      avatar: "/twilight.png",
      about: "ElderOwl keeping Twilight calm.",
      isElderOwl: true,
      followersCount: 12,
      followingCount: 4,
      isFollowing: false,
      createdAt: "2026-01-01T00:00:00Z",
    },
    {
      id: DAVID_ID,
      email: "david@twilight.local",
      firstName: "David",
      lastName: "Kováč",
      fullName: "David Kováč",
      avatar: "/avatar.png",
      about: "Full-stack builder.",
      isElderOwl: false,
      followersCount: 8,
      followingCount: 3,
      isFollowing: false,
      createdAt: "2026-01-10T00:00:00Z",
    },
    {
      id: MAYA_ID,
      email: "maya@twilight.local",
      firstName: "Maya",
      lastName: "Chen",
      fullName: "Maya Chen",
      avatar: "/anonymous.png",
      about: "Night photographer.",
      isElderOwl: false,
      followersCount: 5,
      followingCount: 2,
      isFollowing: false,
      createdAt: "2026-01-15T00:00:00Z",
    },
  ];

  let currentUserId: string | null =
    options.loggedInAs === "elder"
      ? ELDER_ID
      : options.loggedInAs === "user"
        ? DAVID_ID
        : null;

  const categories = [
    { id: 1, name: "General" },
    { id: 2, name: "Programming" },
    { id: 3, name: "Gaming" },
  ];

  const communities: MockCommunity[] = [
    {
      id: COMM_LOUNGE_ID,
      name: "Twilight Lounge",
      description: "General late-night conversations.",
      image: "/twilight.png",
      categoryId: 1,
      categoryName: "General",
      membersCount: 2,
      postCount: 1,
      canManage: true,
      creatorId: ELDER_ID,
      members: [
        { id: ELDER_ID, firstName: "Elder", lastName: "Admin", avatar: "/twilight.png", isNightOwl: false, isCreator: true },
        { id: DAVID_ID, firstName: "David", lastName: "Kováč", avatar: "/avatar.png", isNightOwl: false, isCreator: false },
      ],
    },
    {
      id: COMM_CODE_ID,
      name: "Code & Systems",
      description: ".NET, React, and pure OOCSS.",
      image: "/avatar.png",
      categoryId: 2,
      categoryName: "Programming",
      membersCount: 2,
      postCount: 1,
      canManage: true,
      creatorId: DAVID_ID,
      members: [
        { id: DAVID_ID, firstName: "David", lastName: "Kováč", avatar: "/avatar.png", isNightOwl: false, isCreator: true },
        { id: MAYA_ID, firstName: "Maya", lastName: "Chen", avatar: "/anonymous.png", isNightOwl: true, isCreator: false },
      ],
    },
  ];

  const posts: MockPost[] = [
    {
      id: POST_1_ID,
      title: "Welcome to Twilight Network",
      text: "No noise, no algorithmic clutter. Enjoy the night.",
      type: "Text",
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
      likesCount: 5,
      commentsCount: 1,
      isLiked: false,
      isSaved: false,
      images: [],
      author: { id: ELDER_ID, firstName: "Elder", lastName: "Admin", fullName: "Elder Admin", avatar: "/twilight.png" },
      community: { id: COMM_LOUNGE_ID, name: "Twilight Lounge", image: "/twilight.png" },
    },
    {
      id: POST_2_ID,
      title: "Pure OOCSS Architecture Notes",
      text: "Tokens, base, objects, components, and utilities keep styles clean.",
      type: "Text",
      createdAt: new Date(Date.now() - 7200_000).toISOString(),
      likesCount: 3,
      commentsCount: 0,
      isLiked: false,
      isSaved: false,
      images: [],
      author: { id: DAVID_ID, firstName: "David", lastName: "Kováč", fullName: "David Kováč", avatar: "/avatar.png" },
      community: { id: COMM_CODE_ID, name: "Code & Systems", image: "/avatar.png" },
    },
  ];

  const comments: MockComment[] = [
    {
      id: 1,
      postId: POST_1_ID,
      content: "Cozy dark theme!",
      createdAt: new Date(Date.now() - 1800_000).toISOString(),
      author: { id: DAVID_ID, firstName: "David", lastName: "Kováč", fullName: "David Kováč", avatar: "/avatar.png" },
    },
  ];

  const notifications = [
    {
      id: 1,
      type: "FriendRequest",
      isRead: false,
      createdAt: new Date(Date.now() - 600_000).toISOString(),
      resourceId: "10",
      actor: { id: MAYA_ID, fullName: "Maya Chen", avatar: "/anonymous.png" },
    },
    {
      id: 2,
      type: "PostLiked",
      isRead: false,
      createdAt: new Date(Date.now() - 1200_000).toISOString(),
      resourceId: POST_1_ID,
      actor: { id: DAVID_ID, fullName: "David Kováč", avatar: "/avatar.png" },
    },
  ];

  const channels = [
    {
      id: 1,
      type: "DIRECT",
      title: null,
      lastMessageAt: new Date(Date.now() - 300_000).toISOString(),
      unreadCount: 1,
      participants: [
        { userId: ELDER_ID, firstName: "Elder", lastName: "Admin", fullName: "Elder Admin", avatar: "/twilight.png", lastReadMessageId: 1 },
        { userId: DAVID_ID, firstName: "David", lastName: "Kováč", fullName: "David Kováč", avatar: "/avatar.png", lastReadMessageId: 1 },
      ],
      lastMessage: {
        id: 2,
        channelId: 1,
        senderId: DAVID_ID,
        text: "Hey! Ready for testing chat.",
        type: "TEXT",
        createdAt: new Date(Date.now() - 300_000).toISOString(),
      },
    },
  ];

  const messages: Array<{
    id: number;
    channelId: number;
    senderId: string;
    senderFirstName: string;
    senderLastName: string;
    senderAvatar: string;
    text: string;
    type: string;
    createdAt: string;
  }> = [
    {
      id: 1,
      channelId: 1,
      senderId: ELDER_ID,
      senderFirstName: "Elder",
      senderLastName: "Admin",
      senderAvatar: "/twilight.png",
      text: "Welcome to Twilight!",
      type: "TEXT",
      createdAt: new Date(Date.now() - 600_000).toISOString(),
    },
    {
      id: 2,
      channelId: 1,
      senderId: DAVID_ID,
      senderFirstName: "David",
      senderLastName: "Kováč",
      senderAvatar: "/avatar.png",
      text: "Hey! Ready for testing chat.",
      type: "TEXT",
      createdAt: new Date(Date.now() - 300_000).toISOString(),
    },
  ];

  const friendshipStatusByUser: Record<string, { status: string; friendshipId: number | null; channelId: number | null }> = {
    [DAVID_ID]: { status: "accepted", friendshipId: 1, channelId: 1 },
    [MAYA_ID]: { status: "none", friendshipId: null, channelId: null },
  };

  let nextPostSeq = 3;
  let nextCommentSeq = 2;
  let nextMsgSeq = 3;
  let nextCatSeq = 4;

  const getCurrentUser = () => users.find((u) => u.id === currentUserId) ?? null;

  await page.route("**/hubs/**", (route) => route.fulfill({ status: 404, body: "" }));

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = req.method().toUpperCase();

    // Auth
    if (path === "/auth/login" && method === "POST") {
      const body = req.postDataJSON() as { email?: string; password?: string };
      const match = users.find((u) => u.email.toLowerCase() === (body.email ?? "").toLowerCase());
      if (!match || body.password !== "admin123") {
        return json(route, { message: "Invalid email or password." }, 401);
      }
      currentUserId = match.id;
      return json(route, match);
    }

    if (path === "/auth/register" && method === "POST") {
      const body = req.postDataJSON() as { firstName: string; lastName: string; email: string };
      const newUser: MockUser = {
        id: `00000000-0000-4000-8000-${String(users.length + 1).padStart(12, "0")}`,
        email: body.email,
        firstName: body.firstName,
        lastName: body.lastName,
        fullName: `${body.firstName} ${body.lastName}`,
        avatar: "/avatar.png",
        about: "",
        isElderOwl: false,
        followersCount: 0,
        followingCount: 0,
        isFollowing: false,
        createdAt: new Date().toISOString(),
      };
      users.push(newUser);
      currentUserId = newUser.id;
      return json(route, newUser, 201);
    }

    if (path === "/auth/logout" && method === "POST") {
      currentUserId = null;
      return empty(route);
    }

    // Users
    if (path === "/users/me" && method === "GET") {
      const me = getCurrentUser();
      return me ? json(route, me) : json(route, { message: "Unauthorized" }, 401);
    }

    if (path === "/users/me" && method === "PUT") {
      const me = getCurrentUser();
      if (!me) return json(route, { message: "Unauthorized" }, 401);
      const raw = req.postData() ?? "";
      const extract = (key: string) => {
        const m = raw.match(new RegExp(`name="${key}"\\r?\\n\\r?\\n([^\\r]*)`));
        return m ? m[1] : undefined;
      };
      me.firstName = extract("firstName") ?? me.firstName;
      me.lastName = extract("lastName") ?? me.lastName;
      me.fullName = `${me.firstName} ${me.lastName}`.trim();
      me.about = extract("about") ?? me.about;
      return json(route, me);
    }

    if (path === "/users/me/password" && method === "PUT") {
      return json(route, { message: "Password updated" });
    }

    if (path === "/users/me/delete" && method === "POST") {
      const body = req.postDataJSON() as { password?: string };
      if (body.password !== "admin123") {
        return json(route, { message: "Incorrect password." }, 400);
      }
      currentUserId = null;
      return empty(route);
    }

    if (path === "/users" && method === "GET") {
      const q = (url.searchParams.get("name") ?? "").toLowerCase();
      return json(route, users.filter((u) => !q || u.fullName.toLowerCase().includes(q)));
    }

    const followMatch = path.match(/^\/users\/([^/]+)\/follow$/);
    if (followMatch && method === "PUT") {
      const target = users.find((u) => u.id === decodeURIComponent(followMatch[1]));
      if (!target) return json(route, { message: "Not found" }, 404);
      target.isFollowing = !target.isFollowing;
      target.followersCount += target.isFollowing ? 1 : -1;
      return json(route, { isFollowing: target.isFollowing, followersCount: target.followersCount });
    }

    const userMatch = path.match(/^\/users\/([^/]+)$/);
    if (userMatch && method === "GET") {
      const target = users.find((u) => u.id === decodeURIComponent(userMatch[1]));
      return target ? json(route, target) : json(route, { message: "Not found" }, 404);
    }

    // Categories
    if (path === "/categories" && method === "GET") {
      return json(route, categories);
    }
    if (path === "/categories" && method === "POST") {
      const body = req.postDataJSON() as { name: string };
      const cat = { id: nextCatSeq++, name: body.name.trim() };
      categories.push(cat);
      return json(route, cat, 201);
    }
    const catMatch = path.match(/^\/categories\/(\d+)$/);
    if (catMatch && method === "PUT") {
      const cat = categories.find((c) => c.id === Number(catMatch[1]));
      if (!cat) return json(route, { message: "Not found" }, 404);
      const body = req.postDataJSON() as { name: string };
      cat.name = body.name.trim();
      return json(route, cat);
    }
    if (catMatch && method === "DELETE") {
      const idx = categories.findIndex((c) => c.id === Number(catMatch[1]));
      if (idx >= 0) categories.splice(idx, 1);
      return empty(route);
    }

    // Communities
    if (path === "/communities" && method === "GET") {
      const q = (url.searchParams.get("name") ?? "").toLowerCase();
      const userId = url.searchParams.get("userId");
      let list = communities;
      if (userId) list = list.filter((c) => c.members.some((m) => m.id === userId));
      if (q) list = list.filter((c) => c.name.toLowerCase().includes(q));
      return json(route, list);
    }

    if (path === "/communities/create" && method === "POST") {
      const me = getCurrentUser();
      if (!me) return json(route, { message: "Unauthorized" }, 401);
      const raw = req.postData() ?? "";
      const extract = (key: string) => {
        const m = raw.match(new RegExp(`name="${key}"\\r?\\n\\r?\\n([^\\r]*)`));
        return m ? m[1] : "";
      };
      const id = `10000000-0000-4000-8000-${String(communities.length + 1).padStart(12, "0")}`;
      const catId = Number(extract("categoryId")) || 1;
      communities.push({
        id,
        name: extract("name") || "New Community",
        description: extract("description"),
        image: "/twilight.png",
        categoryId: catId,
        categoryName: categories.find((c) => c.id === catId)?.name ?? "General",
        membersCount: 1,
        postCount: 0,
        canManage: true,
        creatorId: me.id,
        members: [{ id: me.id, firstName: me.firstName, lastName: me.lastName, avatar: me.avatar, isNightOwl: false, isCreator: true }],
      });
      return json(route, { id }, 201);
    }

    const commJoinMatch = path.match(/^\/communities\/([^/]+)\/join$/);
    if (commJoinMatch && method === "PUT") {
      const me = getCurrentUser();
      const comm = communities.find((c) => c.id === commJoinMatch[1]);
      if (!me || !comm) return json(route, { message: "Not found" }, 404);
      const existing = comm.members.findIndex((m) => m.id === me.id);
      if (existing >= 0) {
        comm.members.splice(existing, 1);
      } else {
        comm.members.push({ id: me.id, firstName: me.firstName, lastName: me.lastName, avatar: me.avatar, isNightOwl: false, isCreator: false });
      }
      comm.membersCount = comm.members.length;
      return empty(route, 200);
    }

    const commModMatch = path.match(/^\/communities\/([^/]+)\/moderators\/([^/]+)$/);
    if (commModMatch && method === "PUT") {
      const comm = communities.find((c) => c.id === commModMatch[1]);
      const mem = comm?.members.find((m) => m.id === commModMatch[2]);
      if (!mem) return json(route, { message: "Not found" }, 404);
      mem.isNightOwl = !mem.isNightOwl;
      return json(route, { isNightOwl: mem.isNightOwl });
    }

    const commKickMatch = path.match(/^\/communities\/([^/]+)\/members\/([^/]+)$/);
    if (commKickMatch && method === "DELETE") {
      const comm = communities.find((c) => c.id === commKickMatch[1]);
      if (comm) {
        comm.members = comm.members.filter((m) => m.id !== commKickMatch[2]);
        comm.membersCount = comm.members.length;
      }
      return empty(route);
    }

    const commMatch = path.match(/^\/communities\/([^/]+)$/);
    if (commMatch && method === "GET") {
      const comm = communities.find((c) => c.id === commMatch[1]);
      return comm ? json(route, comm) : json(route, { message: "Not found" }, 404);
    }
    if (commMatch && method === "PUT") {
      const comm = communities.find((c) => c.id === commMatch[1]);
      if (!comm) return json(route, { message: "Not found" }, 404);
      const raw = req.postData() ?? "";
      const extract = (key: string) => {
        const m = raw.match(new RegExp(`name="${key}"\\r?\\n\\r?\\n([^\\r]*)`));
        return m ? m[1] : undefined;
      };
      comm.name = extract("name") ?? comm.name;
      comm.description = extract("description") ?? comm.description;
      return json(route, comm);
    }
    if (commMatch && method === "DELETE") {
      const idx = communities.findIndex((c) => c.id === commMatch[1]);
      if (idx >= 0) communities.splice(idx, 1);
      return empty(route);
    }

    // Posts
    if (path === "/posts" && method === "GET") {
      const page = Number(url.searchParams.get("page") ?? 0);
      if (page > 0) return json(route, []);
      const q = (url.searchParams.get("query") ?? "").toLowerCase();
      const authorId = url.searchParams.get("authorId");
      const communityId = url.searchParams.get("communityId");
      const saved = url.searchParams.get("saved") === "true";
      let list = [...posts];
      if (q) list = list.filter((p) => (p.title ?? "").toLowerCase().includes(q) || (p.text ?? "").toLowerCase().includes(q));
      if (authorId) list = list.filter((p) => p.author.id === authorId);
      if (communityId) list = list.filter((p) => p.community?.id === communityId);
      if (saved) list = list.filter((p) => p.isSaved);
      return json(route, list);
    }

    if (path === "/posts" && method === "POST") {
      const me = getCurrentUser();
      if (!me) return json(route, { message: "Unauthorized" }, 401);
      const raw = req.postData() ?? "";
      const extract = (key: string) => {
        const m = raw.match(new RegExp(`name="${key}"\\r?\\n\\r?\\n([^\\r]*)`));
        return m ? m[1] : undefined;
      };
      const id = `20000000-0000-4000-8000-${String(nextPostSeq++).padStart(12, "0")}`;
      const commId = extract("communityId");
      const comm = commId ? communities.find((c) => c.id === commId) : undefined;
      const hasImages = raw.includes('name="images"');
      posts.unshift({
        id,
        title: extract("title") || null,
        text: extract("text") || null,
        type: hasImages ? "Image" : "Text",
        createdAt: new Date().toISOString(),
        likesCount: 0,
        commentsCount: 0,
        isLiked: false,
        isSaved: false,
        images: hasImages ? ["/twilight.png"] : [],
        author: { id: me.id, firstName: me.firstName, lastName: me.lastName, fullName: me.fullName, avatar: me.avatar },
        community: comm ? { id: comm.id, name: comm.name, image: comm.image } : null,
      });
      return json(route, { id, message: "Post created successfully" }, 201);
    }

    const likeMatch = path.match(/^\/posts\/([^/]+)\/like$/);
    if (likeMatch && method === "PUT") {
      const post = posts.find((p) => p.id === likeMatch[1]);
      if (!post) return json(route, { message: "Not found" }, 404);
      post.isLiked = !post.isLiked;
      post.likesCount += post.isLiked ? 1 : -1;
      return json(route, { liked: post.isLiked, likesCount: post.likesCount });
    }

    const saveMatch = path.match(/^\/posts\/([^/]+)\/save$/);
    if (saveMatch && method === "PUT") {
      const post = posts.find((p) => p.id === saveMatch[1]);
      if (!post) return json(route, { message: "Not found" }, 404);
      post.isSaved = !post.isSaved;
      return json(route, { saved: post.isSaved });
    }

    const postMatch = path.match(/^\/posts\/([^/]+)$/);
    if (postMatch && method === "GET") {
      const post = posts.find((p) => p.id === postMatch[1]);
      return post ? json(route, post) : json(route, { message: "Not found" }, 404);
    }
    if (postMatch && method === "PUT") {
      const post = posts.find((p) => p.id === postMatch[1]);
      if (!post) return json(route, { message: "Not found" }, 404);
      const raw = req.postData() ?? "";
      const extract = (key: string) => {
        const m = raw.match(new RegExp(`name="${key}"\\r?\\n\\r?\\n([^\\r]*)`));
        return m ? m[1] : undefined;
      };
      post.title = extract("title") ?? post.title;
      post.text = extract("text") ?? post.text;
      return json(route, post);
    }
    if (postMatch && method === "DELETE") {
      const idx = posts.findIndex((p) => p.id === postMatch[1]);
      if (idx >= 0) posts.splice(idx, 1);
      return empty(route);
    }

    // Comments
    if (path === "/comments" && method === "POST") {
      const me = getCurrentUser();
      if (!me) return json(route, { message: "Unauthorized" }, 401);
      const body = req.postDataJSON() as { content: string; postId: string };
      const c: MockComment = {
        id: nextCommentSeq++,
        postId: body.postId,
        content: body.content.trim(),
        createdAt: new Date().toISOString(),
        author: { id: me.id, firstName: me.firstName, lastName: me.lastName, fullName: me.fullName, avatar: me.avatar },
      };
      comments.unshift(c);
      const post = posts.find((p) => p.id === body.postId);
      if (post) post.commentsCount += 1;
      return json(route, c, 201);
    }

    const commentIdMatch = path.match(/^\/comments\/(\d+)$/);
    if (commentIdMatch && method === "PUT") {
      const c = comments.find((x) => x.id === Number(commentIdMatch[1]));
      if (c) {
        const body = req.postDataJSON() as { content: string };
        c.content = body.content;
      }
      return json(route, { message: "Updated" });
    }
    if (commentIdMatch && method === "DELETE") {
      const idx = comments.findIndex((x) => x.id === Number(commentIdMatch[1]));
      if (idx >= 0) comments.splice(idx, 1);
      return json(route, { message: "Deleted" });
    }

    const commentsByPostMatch = path.match(/^\/comments\/([^/]+)$/);
    if (commentsByPostMatch && method === "GET") {
      return json(route, comments.filter((c) => c.postId === commentsByPostMatch[1]));
    }

    // Notifications
    if (path === "/notifications" && method === "GET") {
      return currentUserId ? json(route, notifications) : json(route, { message: "Unauthorized" }, 401);
    }
    if (path === "/notifications/read-all" && method === "PATCH") {
      notifications.forEach((n) => (n.isRead = true));
      return empty(route, 200);
    }

    // Friendships
    const fStatusMatch = path.match(/^\/friendship\/([^/]+)\/status$/);
    if (fStatusMatch && method === "GET") {
      return json(route, friendshipStatusByUser[fStatusMatch[1]] ?? { status: "none", friendshipId: null, channelId: null });
    }
    const fAcceptMatch = path.match(/^\/friendship\/([^/]+)\/accept$/);
    if (fAcceptMatch && method === "PATCH") {
      return empty(route, 200);
    }
    const fBlockMatch = path.match(/^\/friendship\/([^/]+)\/block$/);
    if (fBlockMatch && method === "POST") {
      friendshipStatusByUser[fBlockMatch[1]] = { status: "blocked_by_me", friendshipId: null, channelId: null };
      return empty(route, 200);
    }
    if (fBlockMatch && method === "DELETE") {
      friendshipStatusByUser[fBlockMatch[1]] = { status: "none", friendshipId: null, channelId: null };
      return empty(route);
    }
    const fSendMatch = path.match(/^\/friendship\/([^/]+)$/);
    if (fSendMatch && method === "POST") {
      friendshipStatusByUser[fSendMatch[1]] = { status: "pending_sent", friendshipId: 99, channelId: null };
      return empty(route, 200);
    }
    if (fSendMatch && method === "DELETE") {
      friendshipStatusByUser[fSendMatch[1]] = { status: "none", friendshipId: null, channelId: null };
      return empty(route);
    }

    // Channels & Messages
    if (path === "/channels" && method === "GET") {
      return currentUserId ? json(route, channels) : json(route, { message: "Unauthorized" }, 401);
    }
    const chReadMatch = path.match(/^\/channels\/(\d+)\/read$/);
    if (chReadMatch && method === "POST") {
      const ch = channels.find((c) => c.id === Number(chReadMatch[1]));
      if (ch) ch.unreadCount = 0;
      return json(route, {
        channelId: Number(chReadMatch[1]),
        lastReadMessageId: messages.filter((m) => m.channelId === Number(chReadMatch[1])).at(-1)?.id ?? null,
        lastReadAt: new Date().toISOString(),
      });
    }
    const chMsgMatch = path.match(/^\/channels\/(\d+)\/messages$/);
    if (chMsgMatch && method === "GET") {
      return json(route, messages.filter((m) => m.channelId === Number(chMsgMatch[1])));
    }
    if (chMsgMatch && method === "POST") {
      const me = getCurrentUser();
      if (!me) return json(route, { message: "Unauthorized" }, 401);
      const targetChannelId = Number(chMsgMatch[1]);
      const body = req.postDataJSON() as { text: string };
      const msg = {
        id: nextMsgSeq++,
        channelId: targetChannelId,
        senderId: me.id,
        senderFirstName: me.firstName,
        senderLastName: me.lastName,
        senderAvatar: me.avatar,
        text: body.text,
        type: "TEXT",
        createdAt: new Date().toISOString(),
      };
      messages.push(msg);
      const ch = channels.find((c) => c.id === targetChannelId);
      if (ch) {
        ch.lastMessageAt = msg.createdAt;
        ch.lastMessage = {
          id: msg.id,
          channelId: msg.channelId,
          senderId: msg.senderId,
          text: msg.text,
          type: msg.type,
          createdAt: msg.createdAt,
        };
      }
      return json(route, msg, 200);
    }

    // Admin
    if (path === "/admin/stats" && method === "GET") {
      return json(route, {
        usersCount: users.length,
        elderOwlsCount: users.filter((u) => u.isElderOwl).length,
        communitiesCount: communities.length,
        postsCount: posts.length,
        commentsCount: comments.length,
        messagesCount: messages.length,
      });
    }
    if (path === "/admin/users" && method === "GET") {
      return json(route, users.map((u) => ({ ...u, postsCount: posts.filter((p) => p.author.id === u.id).length, communitiesCount: 1 })));
    }
    const elderToggleMatch = path.match(/^\/admin\/users\/([^/]+)\/elder-owl$/);
    if (elderToggleMatch && method === "PUT") {
      const u = users.find((x) => x.id === elderToggleMatch[1]);
      if (u) u.isElderOwl = !u.isElderOwl;
      return json(route, { isElderOwl: u?.isElderOwl ?? false });
    }
    if (path === "/admin/communities" && method === "GET") {
      return json(route, communities.map((c) => ({ ...c, postsCount: c.postCount, creatorName: "Elder Admin" })));
    }

    return json(route, { message: `Unhandled mock route: ${method} ${path}` }, 404);
  });

  return {
    ELDER_ID,
    DAVID_ID,
    MAYA_ID,
    COMM_LOUNGE_ID,
    POST_1_ID,
  };
}
