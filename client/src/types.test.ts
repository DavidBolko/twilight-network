import { describe, expect, it } from "vitest";
import {
  createCommentSchema,
  createCommunitySchema,
  createPostSchema,
  currentUserSchema,
  getDisplayName,
  loginSchema,
  registerSchema,
} from "./types";
import { exploreSearchSchema, searchSchema, userSearchSchema } from "./schemas";

function makeFile(name: string, type: string, sizeBytes = 1024): File {
  return new File([new Uint8Array(sizeBytes)], name, { type });
}

describe("auth and user schemas", () => {
  it("validates login and register inputs", () => {
    expect(loginSchema.safeParse({ email: "user@twilight.local", password: "secret" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "invalid", password: "secret" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "user@twilight.local", password: "" }).success).toBe(false);

    expect(
      registerSchema.safeParse({
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.com",
        password: "password123",
        confirmPassword: "password123",
      }).success,
    ).toBe(true);

    expect(
      registerSchema.safeParse({
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.com",
        password: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);
  });

  it("parses current user and computes display names", () => {
    const parsed = currentUserSchema.parse({
      id: "00000000-0000-4000-8000-000000000001",
      email: "elder@admin.com",
      firstName: "Elder",
      lastName: "Admin",
      avatar: "/twilight.png",
      isElderOwl: true,
    });
    expect(parsed.isElderOwl).toBe(true);

    expect(getDisplayName({ fullName: "Full Name", firstName: "A", lastName: "B" })).toBe("Full Name");
    expect(getDisplayName({ firstName: "Ada", lastName: "Lovelace" })).toBe("Ada Lovelace");
    expect(getDisplayName({ firstName: "Solo" })).toBe("Solo");
    expect(getDisplayName(undefined, "Fallback")).toBe("Fallback");
  });
});

describe("content and community schemas", () => {
  it("validates createPostSchema with text and image rules", () => {
    expect(createPostSchema.safeParse({ title: "", text: "", images: [] }).success).toBe(false);
    expect(createPostSchema.safeParse({ title: "", text: "Hello", images: [] }).success).toBe(true);
    expect(
      createPostSchema.safeParse({
        title: "",
        text: "",
        images: [makeFile("pic.png", "image/png")],
      }).success,
    ).toBe(true);
    expect(
      createPostSchema.safeParse({
        title: "",
        text: "Ok",
        images: [makeFile("bad.svg", "image/svg+xml")],
      }).success,
    ).toBe(false);
    expect(
      createPostSchema.safeParse({
        title: "",
        text: "Ok",
        images: [makeFile("huge.png", "image/png", 9 * 1024 * 1024)],
      }).success,
    ).toBe(false);
  });

  it("validates createCommentSchema and createCommunitySchema", () => {
    expect(
      createCommentSchema.safeParse({
        content: "Nice!",
        postId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(true);
    expect(
      createCommentSchema.safeParse({
        content: "   ",
        postId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(false);

    expect(
      createCommunitySchema.safeParse({
        name: "Night Owls",
        description: "Cozy community",
        categoryId: "1",
        image: makeFile("cover.webp", "image/webp"),
      }).success,
    ).toBe(true);
    expect(
      createCommunitySchema.safeParse({
        name: "ab",
        description: "",
        categoryId: "",
      }).success,
    ).toBe(false);
  });
});

describe("route search schemas", () => {
  it("falls back safely on invalid search parameters", () => {
    expect(searchSchema.parse({ posts: "invalid", time: "bogus" })).toEqual({
      posts: "hot",
      time: "all",
    });
    expect(userSearchSchema.parse({ tab: "Unknown" })).toEqual({ tab: "Posts" });
    expect(exploreSearchSchema.parse({ tab: "Users", q: "ada" })).toEqual({
      tab: "Users",
      q: "ada",
    });
  });
});
