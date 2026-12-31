import { describe, expect, it } from "vitest";
import {
  formatChannelTime,
  formatChatDayLabel,
  formatChatFullDate,
  formatChatTime,
  formatWhen,
  getFromCdn,
} from "./utils";
import {
  createCommentSchema,
  createPostSchema,
  getDisplayName,
  loginSchema,
  registerSchema,
} from "./types";
import { exploreSearchSchema } from "./schemas";

describe("getFromCdn", () => {
  it("falls back to anonymous avatar for empty or unsafe URLs", () => {
    expect(getFromCdn(null)).toBe("/anonymous.png");
    expect(getFromCdn("")).toBe("/anonymous.png");
    expect(getFromCdn("javascript:alert(1)")).toBe("/anonymous.png");
    expect(getFromCdn("data:image/png;base64,abc")).toBe("/anonymous.png");
    expect(getFromCdn("//evil.example/x.png")).toBe("/anonymous.png");
  });

  it("keeps safe absolute and relative paths", () => {
    expect(getFromCdn("https://cdn.example.com/a.webp")).toBe("https://cdn.example.com/a.webp");
    expect(getFromCdn("/uploads/posts/abc.webp")).toBe("/uploads/posts/abc.webp");
    expect(getFromCdn("avatar.png")).toBe("/avatar.png");
  });
});

describe("formatWhen", () => {
  it("handles missing or invalid dates", () => {
    expect(formatWhen("")).toBe("");
    expect(formatWhen("not-a-date")).toBe("");
  });

  it("formats recent timestamps concisely", () => {
    const tenSecondsAgo = new Date(Date.now() - 10_000).toISOString();
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    expect(formatWhen(tenSecondsAgo)).toMatch(/^\d+s$/);
    expect(formatWhen(fiveMinutesAgo)).toBe("5m");
  });
});

describe("chat date formatters", () => {
  it("handles missing or invalid dates", () => {
    expect(formatChatTime("")).toBe("");
    expect(formatChatFullDate("invalid")).toBe("");
    expect(formatChatDayLabel(undefined)).toBe("");
    expect(formatChannelTime("")).toBe("");
  });

  it("formats day labels relative to now", () => {
    const now = new Date(2026, 11, 31, 12, 0, 0);
    const today = new Date(2026, 11, 31, 9, 15, 0).toISOString();
    const yesterday = new Date(2026, 11, 30, 18, 0, 0).toISOString();
    const earlier = new Date(2026, 11, 10, 10, 0, 0).toISOString();

    expect(formatChatDayLabel(today, now)).toBe("Today");
    expect(formatChatDayLabel(yesterday, now)).toBe("Yesterday");
    expect(formatChatDayLabel(earlier, now)).toBeTruthy();

    expect(formatChannelTime(today, now)).toBe(formatChatTime(today));
    expect(formatChannelTime(yesterday, now)).toBe("Yesterday");
    expect(formatChannelTime(earlier, now)).toBeTruthy();
  });
});

describe("getDisplayName", () => {
  it("prefers fullName, then firstName + lastName, then fallback", () => {
    expect(getDisplayName({ fullName: "Night Owl", firstName: "A", lastName: "B" })).toBe("Night Owl");
    expect(getDisplayName({ firstName: "Ada", lastName: "Lovelace" })).toBe("Ada Lovelace");
    expect(getDisplayName(null, "Guest")).toBe("Guest");
  });
});

describe("validation schemas", () => {
  it("validates login and register inputs", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "secret" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "bad", password: "" }).success).toBe(false);

    expect(
      registerSchema.safeParse({
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.com",
        password: "password123",
        confirmPassword: "mismatch",
      }).success,
    ).toBe(false);
  });

  it("validates post and comment payloads", () => {
    expect(createPostSchema.safeParse({ title: "", text: "", images: [] }).success).toBe(false);
    expect(createPostSchema.safeParse({ title: "Hi", text: "Hello twilight", images: [] }).success).toBe(true);
    expect(
      createCommentSchema.safeParse({
        content: "  Nice post  ",
        postId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(true);
    expect(
      createCommentSchema.safeParse({
        content: "",
        postId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(false);
  });

  it("parses explore search query safely", () => {
    expect(exploreSearchSchema.parse({ tab: "Communities", q: "owl" })).toEqual({
      tab: "Communities",
      q: "owl",
    });
    expect(exploreSearchSchema.parse({ tab: "Invalid" })).toEqual({
      tab: "Posts",
      q: undefined,
    });
  });
});
