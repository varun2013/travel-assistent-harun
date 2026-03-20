/**
 * Client-side authenticated fetch helper.
 *
 * Source of truth for the access token is Supabase's auth session.
 * This avoids relying on a hand-rolled localStorage shape that may be
 * inconsistent across login flows/pages.
 */

import { supabase } from "@/lib/supabaseClient";

export class AuthError extends Error {
  constructor(message: string = "Giriş yapmalısın.") {
    super(message);
    this.name = "AuthError";
  }
}

/** Read the current access token from Supabase auth session. */
 export async function getAccessToken(): Promise<string | null> {
   if (!supabase) return null;
   const {
     data: { session },
   } = await supabase.auth.getSession();
   return session?.access_token ?? null;
 }

type FetchOptions = Omit<RequestInit, "headers"> & {
  headers?: Record<string, string>;
};

/**
 * Authenticated fetch — injects Bearer token from stored session.
 */
export async function authedFetch(
  url: string,
  options: FetchOptions = {}
): Promise<Response> {
  // const token = getAccessToken();
  const token = await getAccessToken();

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
