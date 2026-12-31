const BASE_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(url: string, method: string, body?: unknown): Promise<T> {
  const isFormData = body instanceof FormData;
  const normalizedUrl = url.replace(/^\/+/, "");

  const headers: HeadersInit = {
    "X-Requested-With": "XMLHttpRequest",
    ...(!isFormData && { "Content-Type": "application/json" }),
  };

  const res = await fetch(`${BASE_URL}/${normalizedUrl}`, {
    method,
    credentials: "include",
    headers,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let message = "Request failed.";
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = await res.json().catch(() => null);
      if (typeof data === "string" && data.trim()) {
        message = data;
      } else if (data && typeof data === "object") {
        const obj = data as { message?: string; title?: string };
        message = obj.message ?? obj.title ?? message;
      }
    } else {
      const text = await res.text().catch(() => "");
      if (text.trim()) message = text;
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204 || res.headers.get("content-length") === "0") {
    return undefined as T;
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return undefined as T;
  }

  return res.json();
}

export const api = {
  get: <T>(url: string) => apiFetch<T>(url, "GET"),
  post: <T>(url: string, body?: unknown) => apiFetch<T>(url, "POST", body),
  put: <T>(url: string, body?: unknown) => apiFetch<T>(url, "PUT", body),
  patch: <T>(url: string, body?: unknown) => apiFetch<T>(url, "PATCH", body),
  delete: <T>(url: string) => apiFetch<T>(url, "DELETE"),
};
