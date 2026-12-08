import { VUE_QUERY_CLIENT } from "@tanstack/vue-query";
import { getClassicQueryClient } from "~/classic/lib/api/queryClient";

/**
 * Called by the old design's layouts. Everything rendered inside them:
 * - gets the old theme (assets/css/classic.css applies under html.classic),
 * - uses the old design's own query client for `useQuery`, `useMutation` and
 *   `useQueryClient`, instead of the app-wide one of the new design.
 */
export function useClassicDesign() {
  useHead({
    title: "Sa'Bai Biometrics",
    htmlAttrs: { class: "classic" },
  });
  provide(VUE_QUERY_CLIENT, getClassicQueryClient());
}
