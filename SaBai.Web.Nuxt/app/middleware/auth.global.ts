import { toast } from "vue-sonner";

/** The old design (pages under /classic) has its own sign-in page and home. */
const CLASSIC_LOGIN = "/classic/login";
const CLASSIC_HOME = "/classic";

/**
 * Route protection. The session is an HttpOnly cookie JavaScript cannot read,
 * so the guard asks the API who is signed in — in the background when the app
 * opens, so a page load never waits for the network (see `loadCurrentUser`).
 * Pages with `definePageMeta({ requiresAdmin: true })` are admin-only.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const { $queryClient } = useNuxtApp();
  const classic = isClassicRoute(to);
  const isLoginRoute = to.path === paths.login() || to.path === CLASSIC_LOGIN;
  const nuxtApp = useNuxtApp();
  const user = await loadCurrentUser($queryClient, {
    offlinePrefetch: !classic,
    onLoginPage: isLoginRoute,
    // The login page was shown without waiting to hear who is signed in;
    // someone is, so carry on to where they were going.
    onAlreadySignedIn: () => nuxtApp.runWithContext(() => {
      const current = useRouter().currentRoute.value;
      if (current.path !== paths.login() && current.path !== CLASSIC_LOGIN) return;
      const redirectTo = current.query.redirectTo;
      const home = isClassicRoute(current) ? CLASSIC_HOME : paths.home();
      return navigateTo(typeof redirectTo === "string" && /^\/(?!\/)/.test(redirectTo) ? redirectTo : home);
    }),
  });

  if (!user && !isLoginRoute) {
    return navigateTo({ path: classic ? CLASSIC_LOGIN : paths.login(), query: { redirectTo: to.fullPath } });
  }

  if (user && isLoginRoute) {
    return navigateTo(classic ? CLASSIC_HOME : paths.home());
  }

  if (to.meta.requiresAdmin && !isAdmin(user)) {
    // On a full page load the toaster has not mounted yet; wait for the app.
    onNuxtReady(() => toast.error("Only admins can open that page."));
    return navigateTo(paths.home());
  }
});

declare module "#app" {
  interface PageMeta {
    /** Only users with the admin role may open this page. */
    requiresAdmin?: boolean;
  }
}
