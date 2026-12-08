import { useQuery } from "@tanstack/vue-query";
import type { MaybeRefOrGetter } from "vue";

/** Which rendition of a photo: the small one for lists and banners, or the photo itself. */
export type PatientPhotoSize = "thumb" | "full";

/**
 * Loads a patient's profile photo as an object URL. Photos sit behind cookie
 * auth, so an `<img src>` cannot fetch them directly; the Service Worker
 * caches `/api/patients/:id/photo` with StaleWhileRevalidate for offline viewing.
 *
 * `size: "thumb"` asks for the thumbnail (a few kilobytes, 160 pixels a side)
 * that the API keeps beside each photo. Both renditions carry an `ETag`, so
 * showing one the browser already holds costs a `304`, not a download.
 */
export function usePatientPhoto(
  patientId: MaybeRefOrGetter<string | number>,
  enabled: MaybeRefOrGetter<boolean> = true,
  size: PatientPhotoSize = "full",
) {
  const { data } = useQuery({
    // Under the patient's photo key, so invalidating that refetches both renditions.
    queryKey: computed(() => [...queryKeys.patientPhoto(String(toValue(patientId))), size] as const),
    enabled: computed(() => Boolean(toValue(enabled)) && Boolean(toValue(patientId))),
    staleTime: 5 * 60 * 1000,
    retry: false,
    // A Blob is not JSON; the offline copy of the photo lives in the Service Worker cache.
    meta: { persist: false },
    queryFn: async () => {
      const id = String(toValue(patientId));
      const res = await fetch(`/api/patients/${id}/photo${size === "thumb" ? "?size=thumb" : ""}`, { credentials: "include" });
      if (!res.ok) return null;
      return await res.blob();
    },
  });

  const url = ref<string | null>(null);
  watch(
    data,
    (blob, _old, onCleanup) => {
      if (!blob) {
        url.value = null;
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      url.value = objectUrl;
      onCleanup(() => URL.revokeObjectURL(objectUrl));
    },
    { immediate: true },
  );

  return url;
}
