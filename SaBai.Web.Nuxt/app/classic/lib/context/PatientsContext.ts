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
 * isLoading: Ref<boolean>, isRefetching: Ref<boolean> }
 */
type PatientsById = Record<string, SaBaiAPIEndpointsPatientsListGetItem>;

interface PatientsContextType {
  patientsById: ComputedRef<PatientsById>;
  isLoading: Ref<boolean>;
  isRefetching: Ref<boolean>;
}

const PatientsContext: InjectionKey<PatientsContextType> =
  Symbol("PatientsContext");

export function providePatients(): PatientsContextType {
  const { data, isLoading, isRefetching } = useQuery(
    saBaiAPIEndpointsPatientsListGetEndpointQueryOptions({}, apiConfig),
    // Named explicitly: the layout that calls this also provides the client,
    // and a component cannot inject what it provides itself.
    getClassicQueryClient(),
  );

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

  const context: PatientsContextType = { patientsById, isLoading, isRefetching };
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
