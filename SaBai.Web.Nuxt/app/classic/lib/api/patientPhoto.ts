import { useQuery } from "@tanstack/vue-query";
import {
  computed,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from "vue";
import { saBaiAPIEndpointsPatientsPhotoGetEndpoint } from "@sabai/sdk/clients";
import { apiConfig } from "./config";

/** Query key for a patient's photo blob. Exported so mutations can invalidate it. */
export const patientPhotoQueryKey = (patientId: string) =>
  ["patient-photo", patientId] as const;

/**
 * Converts a captured data URL (e.g. from the webcam) into a `File` so it can be
 * sent as multipart/form-data to the photo and face endpoints.
 */
export async function dataUrlToFile(
  dataUrl: string,
  fileName = "patient",
): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  const extension = blob.type.split("/")[1]?.split("+")[0] ?? "jpg";
  const name = fileName.includes(".") ? fileName : `${fileName}.${extension}`;
  return new File([blob], name, { type: blob.type });
}

/**
 * Loads a patient's profile photo as an object URL.
 *
 *   usePatientPhoto(patientId: MaybeRefOrGetter<string>, enabled?: MaybeRefOrGetter<boolean>): Readonly<ShallowRef<string | null>>
 *
 * Photos are served by the API behind bearer auth, so an `<img src>` cannot fetch
 * them directly; we fetch the blob through the SDK and expose a local URL.
 */
export function usePatientPhoto(
  patientId: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean> = true,
): Readonly<ShallowRef<string | null>> {
  const { data } = useQuery({
    queryKey: computed(() => patientPhotoQueryKey(toValue(patientId))),
    enabled: () => toValue(enabled) && toValue(patientId).length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ queryKey }): Promise<Blob | null> => {
      const result = (await saBaiAPIEndpointsPatientsPhotoGetEndpoint({
        ...apiConfig,
        path: { id: queryKey[1] },
        responseType: "blob",
        throwOnError: false,
      })) as unknown as { status: number; data?: Blob | null };
      if (result.status !== 200) return null;
      return result.data ?? null;
    },
  });

  // One object URL per loaded blob, released when the blob changes or the
  // component unmounts.
  const url = shallowRef<string | null>(null);
  watch(
    data,
    (blob, _previous, onCleanup) => {
      const objectUrl = blob ? URL.createObjectURL(blob) : null;
      url.value = objectUrl;
      if (!objectUrl) return;
      onCleanup(() => URL.revokeObjectURL(objectUrl));
    },
    { immediate: true },
  );

  return url;
}
