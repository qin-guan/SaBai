import {
  computed,
  inject,
  provide,
  toValue,
  type ComputedRef,
  type InjectionKey,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import { useQuery } from "@tanstack/vue-query";
import { getClassicQueryClient } from "~/classic/lib/api/queryClient";
import { saBaiAPIEndpointsPatientsListGetEndpointQueryOptions } from "#classic/sdk-hooks";
import type { SaBaiAPIEndpointsPatientsListGetItem } from "@sabai/sdk/types";
import { apiConfig } from "~/classic/lib/api/config";

/**
 * The patient list, shared by everything inside the default layout.
 *
 *   providePatients(): PatientsContextType            – call once, in the layout
 *   usePatients(): PatientsContextType                – throws outside the layout
 *   usePatientDisplayId(patientId: MaybeRefOrGetter<string | null | undefined>): ComputedRef<string | undefined>
 *   usePatientDisplayIds(): (patientId: string | null | undefined) => string | undefined
 *
 * PatientsContextType = { patientsById: ComputedRef<Record<string, Patient>>,
 * isLoading: Ref<boolean>, isRefetching: Ref<boolean>, isError: Ref<boolean>,
 * refreshIfOlderThan: (maxAgeMs: number) => void }
 *
 *   livePatientListOptions – query options that keep a patient list up to date
 */
type PatientsById = Record<string, SaBaiAPIEndpointsPatientsListGetItem>;

interface PatientsContextType {
  patientsById: ComputedRef<PatientsById>;
  isLoading: Ref<boolean>;
  isRefetching: Ref<boolean>;
  isError: Ref<boolean>;
  /** Fetches the list again unless it was fetched within the last `maxAgeMs`. */
  refreshIfOlderThan: (maxAgeMs: number) => void;
}

/**
 * Patients are registered and edited on other devices all the time, so a
 * patient list is fetched again every few seconds while the page is visible,
 * when the user comes back to the tab and when the connection returns. Spread
 * into the options of every query whose rows are searched or picked from.
 */
export const livePatientListOptions = {
  refetchInterval: 15_000,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
} as const;

const PatientsContext: InjectionKey<PatientsContextType> =
  Symbol("PatientsContext");

export function providePatients(): PatientsContextType {
  const { data, isLoading, isRefetching, isError, dataUpdatedAt, refetch } =
    useQuery(
      {
        ...saBaiAPIEndpointsPatientsListGetEndpointQueryOptions({}, apiConfig),
        ...livePatientListOptions,
      },
    // Named explicitly: the layout that calls this also provides the client,
    // and a component cannot inject what it provides itself.
      getClassicQueryClient(),
    );

  const refreshIfOlderThan = (maxAgeMs: number) => {
    if (isRefetching.value) return;
    if (Date.now() - dataUpdatedAt.value > maxAgeMs) void refetch();
  };

  // put patients into object for quick access and mutation by id
  const patientsById = computed<PatientsById>(() => {
    return (data.value?.patients ?? []).reduce<PatientsById>(
      (accumulator, patient) => {
        accumulator[patient.id] = patient;
        return accumulator;
      },
      {},
    );
  });

  const context: PatientsContextType = {
    patientsById,
    isLoading,
    isRefetching,
    isError,
    refreshIfOlderThan,
  };
  provide(PatientsContext, context);
  return context;
}

/**
 * The patient's display code (e.g. "PC0012"), from the patient list when it
 * is loaded; undefined outside the default layout or before it loads.
 */
export function usePatientDisplayId(
  patientId: MaybeRefOrGetter<string | null | undefined>,
) {
  const displayIdOf = usePatientDisplayIds();
  return computed(() => displayIdOf(toValue(patientId)));
}

/**
 * {@link usePatientDisplayId} for lists: looks up any number of patients.
 * The returned function reads the (reactive) list, so call it in a template
 * or computed.
 */
export function usePatientDisplayIds() {
  const context = inject(PatientsContext, undefined);
  return (patientId: string | null | undefined) =>
    patientId ? context?.patientsById.value[patientId]?.displayId : undefined;
}

export function usePatients() {
  const context = inject(PatientsContext, undefined);
  if (context === undefined) {
    throw new Error("usePatients must be used within PatientsProvider");
  }
  return context;
}
