import type { RouteLocationNormalized, RouteLocationRaw } from "vue-router";

/** Which of the two designs this device opens: the current one, or the old one under /classic. */
export type Design = "new" | "classic";

const STORAGE_KEY = "sabai.design";

/** Route names of the old design's pages are the new design's, prefixed. */
const CLASSIC_ROUTE_PREFIX = "classic-";

export function readDesignPreference(): Design {
  if (typeof localStorage === "undefined") return "new";
  try {
    return localStorage.getItem(STORAGE_KEY) === "classic" ? "classic" : "new";
  } catch {
    return "new";
  }
}

function writeDesignPreference(design: Design) {
  try {
    localStorage.setItem(STORAGE_KEY, design);
  } catch {
    // Storage blocked: the switch still works for this visit.
  }
}

export function isClassicRoute(route: Pick<RouteLocationNormalized, "path">): boolean {
  return route.path === "/classic" || route.path.startsWith("/classic/");
}

/**
 * The same page in the other design (same params and query), or undefined when
 * that design has no such page (the old design has no account, sync or
 * analytics pages; every old page exists in the new design).
 */
export function routeInDesign(route: RouteLocationNormalized, design: Design): RouteLocationRaw | undefined {
  const name = typeof route.name === "string" ? route.name : undefined;
  if (!name) return undefined;
  const isClassic = name === "classic" || name.startsWith(CLASSIC_ROUTE_PREFIX);
  if (isClassic === (design === "classic")) return undefined;

  // The new design's station worklists are its patient list with a station
  // filter; the old design has a page per station.
  const station = route.query.station;
  if (design === "classic" && name === "patient" && typeof station === "string") {
    const stationPage = `${CLASSIC_ROUTE_PREFIX}${station}`;
    if (/^[a-z-]+$/.test(station) && useRouter().hasRoute(stationPage)) return { name: stationPage };
  }

  const target = design === "classic"
    ? (name === "index" ? "classic" : `${CLASSIC_ROUTE_PREFIX}${name}`)
    : (name === "classic" ? "index" : name.slice(CLASSIC_ROUTE_PREFIX.length));
  if (!useRouter().hasRoute(target)) return undefined;
  return { name: target, params: route.params, query: route.query, hash: route.hash };
}

/**
 * Switching between the new design and the old one ("Switch back to old
 * design" in the sidebar, "Try the new design" in the old one). The choice is
 * remembered on this device: links and bookmarks then open in the chosen
 * design (middleware/design.global.ts).
 */
export function useDesignPreference() {
  const route = useRoute();
  const router = useRouter();

  async function switchTo(design: Design) {
    writeDesignPreference(design);
    const same = routeInDesign(route, design);
    await navigateTo(same ?? (design === "classic" ? "/classic" : "/"));
  }

  return {
    switchToClassic: () => switchTo("classic"),
    switchToNew: () => switchTo("new"),
    /** Where the switch goes from the current page, for a link's href. */
    hrefIn: (design: Design) => router.resolve(routeInDesign(route, design) ?? (design === "classic" ? "/classic" : "/")).href,
  };
}
