/**
 * Keeps a device on the design it chose. With "old design" chosen, a link or
 * bookmark to a page of the new design opens the same page of the old design
 * when it has one (pages only the new design has open as they are). Old-design
 * URLs always open as asked.
 */
export default defineNuxtRouteMiddleware((to) => {
  if (readDesignPreference() !== "classic" || isClassicRoute(to)) return;
  const classic = routeInDesign(to, "classic");
  if (classic) return navigateTo(classic, { replace: true });
});
