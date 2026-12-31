import z from "zod";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024;

export const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const registerSchema = z
  .object({
    firstName: z.string().trim().min(1, "First name is required.").max(100, "First name is too long."),
    lastName: z.string().trim().min(1, "Last name is required.").max(100, "Last name is too long."),
    email: z.string().trim().email("Please enter a valid email address.").max(256, "Email is too long."),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128, "Password is too long."),
    confirmPassword: z.string().min(1, "Please confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const currentUserSchema = z.object({
  id: z.string(),
  email: z.string().email().nullable().optional(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  avatar: z.string().nullable(),
  about: z.string().nullable().optional(),
  isElderOwl: z.boolean().optional().default(false),
});

export const userSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  avatar: z.string().nullable(),
  about: z.string().nullable().optional(),
  followersCount: z.number().optional(),
  followingCount: z.number().optional(),
  isFollowing: z.boolean().optional().default(false),
});

export type FriendshipStatusValue =
  | "none"
  | "pending_sent"
  | "pending_received"
  | "accepted"
  | "blocked_by_me"
  | "blocked_by_other";

export type FriendshipStatusResponse = {
  status: FriendshipStatusValue;
  friendshipId: number | null;
  channelId: number | null;
};

export const communitySummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  image: z.string().nullable(),
});

export const postSchema = z.object({
  id: z.string().uuid(),
  title: z.string().nullable(),
  text: z.string().nullable(),
  type: z.enum(["Text", "Image", "Link", "Video"]),
  createdAt: z.string(),
  likesCount: z.number(),
  commentsCount: z.number(),
  images: z.array(z.string()),
  isLiked: z.boolean().catch(false),
  isSaved: z.boolean().catch(false),
  author: z.object({
    id: z.string(),
    fullName: z.string().nullable().optional(),
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    avatar: z.string().nullable(),
  }),
  community: communitySummarySchema.nullable(),
});

const TITLE_MAX = 300;
const TEXT_MAX = 2000;
const IMAGES_MAX = 10;

export const createPostSchema = z
  .object({
    title: z.string().max(TITLE_MAX, `Title too long (max ${TITLE_MAX}).`).optional(),
    text: z.string().max(TEXT_MAX, `Text too long (max ${TEXT_MAX}).`).optional(),
    images: z
      .array(
        z
          .instanceof(File)
          .refine(
            (file) => (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type),
            "Only JPEG, PNG, WebP, and GIF images are allowed.",
          )
          .refine((file) => file.size <= MAX_IMAGE_SIZE_BYTES, "Maximum image size is 8 MB."),
      )
      .max(IMAGES_MAX, `Maximum number of images is ${IMAGES_MAX}.`)
      .optional(),
  })
  .refine((d) => (d.images?.length ?? 0) > 0 || d.text?.trim(), {
    message: "Text is required when there are no images.",
    path: ["text"],
  });

export const commentSchema = z.object({
  id: z.number(),
  content: z.string().min(1, "Comment cannot be empty.").max(1000, "Comment too long."),
  createdAt: z.string(),
  author: z.object({
    id: z.string(),
    fullName: z.string().nullable().optional(),
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    avatar: z.string().nullable(),
  }),
});

export const createCommentSchema = z.object({
  content: z.string().trim().min(1, "Comment cannot be empty.").max(1000, "Comment too long."),
  postId: z.string().uuid(),
});

export const communitySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(3).max(60),
  description: z.string().max(500).nullable(),
  image: z.string().nullable(),
  categoryId: z.number().nullable(),
  categoryName: z.string().nullable(),
  membersCount: z.number(),
  postCount: z.number().optional().default(0),
  canManage: z.boolean().optional().default(false),
  members: z
    .array(
      z.object({
        id: z.string(),
        firstName: z.string().nullable().optional(),
        lastName: z.string().nullable().optional(),
        avatar: z.string().nullable(),
        isNightOwl: z.boolean(),
        isCreator: z.boolean(),
      }),
    )
    .optional()
    .default([]),
});

export const createCommunitySchema = z.object({
  name: z.string().trim().min(3, "Name must be at least 3 characters.").max(60, "Name is too long."),
  description: z.string().max(500, "Description is too long.").optional(),
  categoryId: z.string().min(1, "Please select a category."),
  image: z
    .instanceof(File)
    .refine((file) => file.size <= 5 * 1024 * 1024, "Max file size is 5MB.")
    .refine(
      (file) => (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type),
      "Only .jpg, .png, .webp and .gif formats are supported.",
    )
    .optional(),
});

export const actorSchema = z.object({
  id: z.string(),
  fullName: z.string().nullable().optional(),
  avatar: z.string().nullable(),
});

export const notificationSchema = z.object({
  id: z.number(),
  type: z.enum(["FriendRequest", "FriendAccepted", "PostLiked", "PostComment"]),
  isRead: z.boolean(),
  createdAt: z.string(),
  resourceId: z.string().nullable(),
  actor: actorSchema.nullable(),
});

export const channelParticipantSchema = z.object({
  userId: z.string(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  avatar: z.string().nullable(),
  lastReadMessageId: z.number().nullable().optional(),
  lastReadAt: z.string().nullable().optional(),
});

export const channelLastMessageSchema = z.object({
  id: z.number(),
  text: z.string().nullable(),
  senderId: z.string().nullable(),
  createdAt: z.string(),
});

export const channelSchema = z.object({
  id: z.number(),
  type: z.union([
    z.literal(0).transform(() => "DIRECT" as const),
    z.literal(1).transform(() => "GROUP" as const),
    z.enum(["DIRECT", "GROUP"]),
  ]),
  title: z.string().nullable(),
  lastMessageAt: z.string().nullable(),
  lastMessage: channelLastMessageSchema.nullable().optional(),
  unreadCount: z.number().optional().default(0),
  participants: z.array(channelParticipantSchema),
});

export const chatMessageSchema = z.object({
  id: z.number(),
  channelId: z.number(),
  text: z.string().nullable(),
  type: z.union([z.number(), z.string()]),
  createdAt: z.string(),
  senderId: z.string().nullable(),
  senderFirstName: z.string().nullable().optional(),
  senderLastName: z.string().nullable().optional(),
  senderAvatar: z.string().nullable(),
});

export function getDisplayName(
  person?: {
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null,
  fallback = "Unknown user",
): string {
  if (!person) return fallback;
  const full = person.fullName?.trim();
  if (full) return full;
  const combined = `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim();
  return combined || fallback;
}

export type Channel = z.infer<typeof channelSchema>;
export type ChannelLastMessage = z.infer<typeof channelLastMessageSchema>;
export type ChannelParticipant = z.infer<typeof channelParticipantSchema>;
export type ChatMsg = z.infer<typeof chatMessageSchema>;
export type UiChatMsg = ChatMsg & {
  clientStatus?: "sending" | "failed";
  tempId?: string;
};
export type Notification = z.infer<typeof notificationSchema>;
export type PostType = z.infer<typeof postSchema>;
export type Actor = z.infer<typeof actorSchema>;
export type CreatePostInput = z.infer<typeof createPostSchema>;
export type CommentType = z.infer<typeof commentSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type CommunityType = z.infer<typeof communitySchema>;
export type CommunitySummary = z.infer<typeof communitySummarySchema>;
export type User = z.infer<typeof userSchema>;
export type CurrentUser = z.infer<typeof currentUserSchema>;
