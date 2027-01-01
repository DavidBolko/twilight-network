import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "./api";

const fetchMock = vi.fn<typeof fetch>();

describe("api client", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends credentials, X-Requested-With, and JSON Content-Type for object bodies", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const data = await api.post<{ ok: boolean }>("/posts", { text: "hello" });
    expect(data).toEqual({ ok: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/json",
    });
    expect(init?.body).toBe(JSON.stringify({ text: "hello" }));
  });

  it("omits Content-Type header for FormData bodies", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 204 }),
    );

    const fd = new FormData();
    fd.append("title", "Pic");
    const res = await api.put("posts/1", fd);
    expect(res).toBeUndefined();

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.headers).toEqual({
      "X-Requested-With": "XMLHttpRequest",
    });
    expect(init?.body).toBe(fd);
  });

  it("normalizes leading slashes and handles non-JSON responses", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("ok", {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    );

    const res = await api.get("///health");
    expect(res).toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/health");
  });

  it("extracts ApiError message from JSON object, title, JSON string, and plain text", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Forbidden action" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(api.delete("posts/1")).rejects.toMatchObject({
      name: "Error",
      message: "Forbidden action",
      status: 403,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ title: "Validation failed" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(api.patch("users/me", {})).rejects.toMatchObject({
      message: "Validation failed",
      status: 400,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify("Already exists"), {
        status: 409,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(api.post("categories", {})).rejects.toMatchObject({
      message: "Already exists",
      status: 409,
    });

    fetchMock.mockResolvedValueOnce(
      new Response("Server exploded", {
        status: 500,
        headers: { "content-type": "text/plain" },
      }),
    );
    try {
      await api.get("boom");
      expect.fail("Should have thrown ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(500);
      expect((err as ApiError).message).toBe("Server exploded");
    }
  });
});
