import { useQuery, useQueryClient, type QueryClient } from "@tanstack/vue-query";
import { toast } from "vue-sonner";
import {
  saBaiAPIEndpointsAuthLogoutPostEndpoint,
  saBaiAPIEndpointsAuthWhoAmIGetEndpoint,
} from "@sabai/sdk/clients";
import type { SaBaiAPIEndpointsAuthUserResponse } from "@sabai/sdk/types";
import { clearOfflineData, ownOutboxItems, startOfflineSync } from "~/offline/runtime";
import { timeStartup } from "~/offline/startupTiming";

export type StaffUser = SaBaiAPIEndpointsAuthUserResponse & { tags?: string[] };

export const ADMIN_ROLE = "admin";

const CACHED_USER_KEY = "sabai.cachedUser";

function readCachedUser(): StaffUser | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StaffUser;
  } catch {
    return null;
  }
}

function writeCachedUser(user: StaffUser | null) {
  if (typeof localStorage === "undefined") return;
  try {
    if (user) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

/** Signed-in user query. A 401 here is handled by the route middleware, not the global redirect. */
export function currentUserQueryOptions() {
  return {
    queryKey: queryKeys.currentUser(),
    queryFn: async ({ signal }: { signal?: AbortSignal }) => {
      try {
        const user = await saBaiAPIEndpointsAuthWhoAmIGetEndpoint({ ...apiConfig, signal })
          .unwrap()
          .then((x) => x.user);
        writeCachedUser(user);
        return user;
      } catch (error) {
        if (isUnauthorizedError(error)) {
          writeCachedUser(null);
          throw error;
        }
        // Offline / network failure: keep working with the last signed-in staff user.
        const cached = readCachedUser();
        if (cached) return cached;
        throw error;
      }
    },
    // Roles change rarely; the API re-checks the session on every request anyway.
    staleTime: 5 * 60 * 1000,
    retry: false,
    // Not saved with the offline cache: on start-up the session is asked for
    // afresh (falling back to the cached user above when offline).
    meta: { skipAuthRedirect: true, persist: false },
  };
}

/** Whether this page load has asked the API who is signed in yet. */
let sessionAsked = false;

/**
 * Opening the app: asks the API who is signed in. When this device remembers
 * a signed-in user, the app opens as them at once and the answer arrives in
 * the background, so a slow or dead connection does not hold up the first
 * screen (it used to wait up to the request timeout). If the session turns
 * out to have ended, `onSessionEnded` runs.
 *
 * Without a remembered user, or with `trustRemembered` false, nothing is
 * assumed and the caller waits for the answer as before. The login page does
 * not trust the remembered user: a 401 on any request sends the browser
 * there, possibly before this check has forgotten the user, and opening the
 * app as them again would bounce between the two pages.
 */
function openSession(
  queryClient: QueryClient,
  { trustRemembered, onSessionEnded }: { trustRemembered: boolean; onSessionEnded: () => void },
): void {
  if (sessionAsked) return;
  sessionAsked = true;
  const options = currentUserQueryOptions();
  // Signed in on this page (the login page set it): nothing to ask.
  if (queryClient.getQueryData(options.queryKey) !== undefined) return;
  const cached = trustRemembered ? readCachedUser() : null;
  if (!cached) {
    // The route guard's own `whoami` (below) is the first; time it.
    void timeStartup("Session checked", () => queryClient.fetchQuery(options)).catch(() => {});
    return;
  }
  // Stale from the start, so the question below is always asked.
  queryClient.setQueryData(options.queryKey, cached, { updatedAt: 0 });
  timeStartup("Session checked (in the background)", () => queryClient.fetchQuery({ ...options, staleTime: 0 }))
    .catch((error) => {
      if (!isUnauthorizedError(error)) return;
      queryClient.removeQueries({ queryKey: options.queryKey });
      onSessionEnded();
    });
}

/**
 * The session ended while the app was open as the remembered user: a full
 * page load of the login page, which also drops what is in memory.
 */
function leaveForLogin(): void {
  const { pathname, search } = window.location;
  const classic = pathname === "/classic" || pathname.startsWith("/classic/");
  const login = classic ? "/classic/login" : "/login";
  if (pathname === login) return;
  window.location.href = `${login}?redirectTo=${encodeURIComponent(pathname + search)}`;
}

/**
 * Resolves the session for route guards: the user this page already knows,
 * the user this device remembers (see {@link openSession}), or a fresh
 * `whoami`. Returns null when signed out.
 */
export async function loadCurrentUser(
  queryClient: QueryClient,
  {
    offlinePrefetch = true,
    trustRemembered = true,
  }: {
    offlinePrefetch?: boolean;
    /** False on the login pages: see {@link openSession}. */
    trustRemembered?: boolean;
  } = {},
): Promise<StaffUser | null> {
  try {
    if (import.meta.client) openSession(queryClient, { trustRemembered, onSessionEnded: leaveForLogin });
    const user = await queryClient.ensureQueryData(currentUserQueryOptions());
    // Remembered from here on, so the next opening of the app does not wait
    // for the network (signing in sets the user without asking `whoami`).
    if (user && import.meta.client && !readCachedUser()) writeCachedUser(user);
    // Signed in: tell the offline layer who it is (only their queued writes are
    // sent; another user's cached data is dropped), send queued writes and
    // download the offline working set when due.
    if (user && import.meta.client) startOfflineSync({ id: user.id, name: user.nickname || user.userName }, user.roles, { prefetch: offlinePrefetch });
    return user;
  } catch (error) {
    if (isUnauthorizedError(error)) return null;
    const cached = readCachedUser();
    if (cached) return cached;
    throw error;
  }
}

export function isAdmin(user: StaffUser | null | undefined): boolean {
  return !!user?.roles.includes(ADMIN_ROLE);
}

export function useCurrentUser() {
  const query = useQuery(currentUserQueryOptions());
  return {
    ...query,
    user: computed(() => query.data.value ?? null),
    isAdmin: computed(() => isAdmin(query.data.value)),
  };
}

/**
 * For the old design's sign-out (app/classic/lib/api/session.ts), once the API
 * has ended the session: the route guard stops treating the user as signed in,
 * and the patient data the new design keeps on this device is removed. Writes
 * that have not been sent yet stay queued for when their author signs in again
 * (the old design has no screen to ask about them).
 */
export async function forgetSignedInUser(queryClient: QueryClient): Promise<void> {
  writeCachedUser(null);
  if (ownOutboxItems().length === 0) await clearOfflineData().catch(console.error);
  clearAllFormDrafts();
  clearRecentPatients();
  queryClient.clear();
}

/**
 * Ends the session on the API (clears the HttpOnly cookie), then removes
 * everything this device keeps for the user — cached data, queued writes,
 * drafts — and goes to the login page. Writes that have not been sent yet
 * would be lost, so it asks first.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  const signOut = async (options?: { force?: boolean }) => {
    // Only this user's own writes; other users' parked writes stay on the device.
    const unsent = import.meta.client ? ownOutboxItems().length : 0;
    if (unsent > 0 && options?.force !== true) {
      toast.warning(
        `${unsent} change${unsent === 1 ? " hasn't" : "s haven't"} been sent yet. Signing out deletes ${unsent === 1 ? "it" : "them"} from this device.`,
        {
          description: "Connect and open Sync to send them first.",
          duration: 15_000,
          action: { label: "Delete and sign out", onClick: () => void signOut({ force: true }) },
        },
      );
      return;
    }

    // Notifications belong to the person signed in: stop them on this device
    // (while the session can still say so) before it is handed to someone else.
    await stopPushOnThisDevice().catch(console.error);
    try {
      await saBaiAPIEndpointsAuthLogoutPostEndpoint({ ...apiConfig, throwOnError: true });
    } catch (error) {
      console.error(error);
    }
    writeCachedUser(null);
    // Cached and queued patient data must not stay on a shared device.
    await clearOfflineData().catch(console.error);
    // Drafts and recent patients hold patient data too.
    clearAllFormDrafts();
    clearRecentPatients();
    queryClient.clear();
    await navigateTo(paths.login());
  };
  return signOut;
}
