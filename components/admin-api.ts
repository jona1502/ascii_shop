import { askedForCode } from "@/lib/two-factor-client";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fields?: Record<string, string> };

/** JSON call to an /api/admin route. Never throws: failures become `ok: false`. */
export async function adminApi<T = Record<string, unknown>>(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body: unknown,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, data: data as T };
    const failure = data as {
      error?: string;
      fields?: Record<string, string>;
      code?: string;
    } | null;
    if (failure) askedForCode(failure);
    return {
      ok: false,
      error: failure?.error ?? "Something went wrong.",
      fields: failure?.fields ?? undefined,
    };
  } catch {
    return { ok: false, error: "The server could not be reached." };
  }
}
