import { forgetSignedInUser } from "~/composables/useCurrentUser";

/**
 * Session handling for the SaBai API (SaBai.Web's lib/api/session.ts).
 *
 * `POST /auth/login` sets an HttpOnly cookie (ASP.NET Core Identity). The
 * browser reaches the API through this app's `/api` proxy, so the cookie
 * belongs to this origin and every SDK request sends it automatically.
 */
export const SESSION_COOKIE_NAME = "sabai.auth";

/**
 * Asks the API to clear the session cookie. JavaScript cannot delete an
 * HttpOnly cookie itself, so this is the only way to sign out.
 *
 * The route guard and the new design remember who is signed in, so that is
 * forgotten too (with the patient data the new design keeps on this device).
 */
export async function endSession(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    // Offline or API down: the cookie expires on its own.
  }
  await forgetSignedInUser(useNuxtApp().$queryClient);
}
