import { MutationCache, QueryCache, QueryClient } from "@tanstack/vue-query";
import { isUnauthorizedError } from "./errors";
import { endSession } from "./session";
import { paths } from "~/classic/utils/paths";

let redirecting = false;

/**
 * Clears the (expired or revoked) session cookie and sends the user to the
 * login page, preserving the current location so they can be returned after
 * signing back in.
 */
function redirectToLogin(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname === paths.login() || redirecting) return;
  redirecting = true;

  const redirectTo = window.location.pathname + window.location.search;
  void endSession().finally(() => {
    window.location.href = `${paths.login()}?redirectTo=${encodeURIComponent(redirectTo)}`;
  });
}

/**
 * The old design's query client, set up as SaBai.Web's `makeQueryClient`:
 * kept in memory only, two retries, no refetch on window focus. It is separate
 * from the new design's client (plugins/api.ts), which is saved for offline use
 * and caches differently.
 *
 * A 401 from the API means the session is missing, expired or was revoked, so
 * we bounce to the login page from a single place rather than in every hook.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (isUnauthorizedError(error)) redirectToLogin();
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (isUnauthorizedError(error)) redirectToLogin();
      },
    }),
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: (failureCount, error) =>
          !isUnauthorizedError(error) && failureCount < 2,
      },
    },
  });
}

let client: QueryClient | undefined;

/** One client for as long as the page is loaded, like the one SaBai.Web's `_app` holds. */
export function getClassicQueryClient(): QueryClient {
  if (!client) {
    client = makeQueryClient();
    client.mount();
  }
  return client;
}
