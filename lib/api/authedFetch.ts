/**
 * Client-side authenticated fetch helper.
 *
 * Source of truth for the access token is Supabase's auth session.
 * This avoids relying on a hand-rolled localStorage shape that may be
 * inconsistent across login flows/pages.
 */

export class AuthError extends Error {
  constructor(message: string = "Giriş yapmalısın.") {
    super(message);
    this.name = "AuthError";
  }
}
/** Read access_token from the stored session. */
export function getAccessToken(): string | null {
  try {
    const raw = localStorage.getItem("travelmind_session");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.access_token ?? null;
  } catch {
    return null;
  }
}

type FetchOptions = Omit<RequestInit, "headers"> & {
  headers?: Record<string, string>;
};

/**
 * Authenticated fetch — injects Bearer token from stored session.
 */
export function authedFetch(
  url: string,
  options: FetchOptions = {}
): Promise<Response> {
  const token = getAccessToken();
  if (!token) {
    throw new AuthError();
  }

  const headers: Record<string, string> = {
    ...options.headers,
    Authorization: `Bearer ${token}`,
  };

  // Add Content-Type for POST/PATCH/PUT if body exists and not already set
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  return fetch(url, { ...options, headers });
}

/**
 * Convenience: authedFetch + parse JSON + check ok field.
 *
 * Returns the parsed JSON body.
 * Throws AuthError on 401, or Error with the server error string otherwise.
 */
export async function authedJson<T = Record<string, unknown>>(
  url: string,
  options: FetchOptions = {}
): Promise<T> {
  const res = await authedFetch(url, options);
  const json = await res.json();

  if (res.status === 401) {
    throw new AuthError(json.error ?? "Giriş yapmalısın.");
  }

  if (!res.ok || json.ok === false) {
    throw new Error(json.error ?? "Beklenmeyen bir hata oluştu.");
  }

  return json as T;
}
