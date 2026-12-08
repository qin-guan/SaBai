import { useQueries } from "@tanstack/vue-query";
import type { MaybeRefOrGetter } from "vue";
import { ORDER_ROLES } from "~/offline/mutations/medication";
import { fetchVisitConsults } from "~/offline/mutations/visitRecords";
import { REFERRAL_WORK_ROLES } from "~/offline/mutations/referrals";

/**
 * A patient's visits and every consult of those visits (one query per visit,
 * under the same cache keys as the consult screen), read only when the
 * signed-in role may read consults. Nothing else is fetched, so the consult
 * form can use it without pulling in orders or referrals.
 */
export function usePatientConsults(patientId: MaybeRefOrGetter<string | null>) {
  const { user } = useCurrentUser();
  const canReadConsults = computed(() => hasAnyRole(user.value?.roles, CONSULT_READ_ROLES));

  const { data: visitsData, isLoading: visitsLoading } = usePatientVisits(patientId);
  const visits = computed(() => visitsData.value?.visits ?? []);

  const consultQueries = useQueries({
    queries: computed(() =>
      visits.value.map((visit) => ({
        queryKey: queryKeys.consults(visit.id),
        queryFn: ({ signal }: { signal?: AbortSignal }) => fetchVisitConsults(visit.id, signal),
        enabled: canReadConsults.value,
      })),
    ),
  });
  const consults = computed(() => consultQueries.value.flatMap((query) => query.data ?? []));
  const consultsLoading = computed(
    () => canReadConsults.value && (visitsLoading.value || consultQueries.value.some((query) => query.isLoading)),
  );
  // Only an error with nothing to show: a failed refetch keeps the cached consults on screen.
  const consultsError = computed(() => consultQueries.value.some((query) => query.isError && !query.data));

  return { canReadConsults, visits, visitsLoading, consults, consultsLoading, consultsError };
}

/** The patient's problem list and latest past medical history, from their consults across all visits. */
export function usePatientProblemHistory(patientId: MaybeRefOrGetter<string | null>) {
  const { consults, consultsLoading } = usePatientConsults(patientId);
  return {
    consultsLoading,
    /** Distinct past diagnoses, newest first. */
    problems: computed(() => problemList(consults.value)),
    pastMedicalHistory: computed(() => latestPastMedicalHistory(consults.value)),
  };
}

/**
 * Everything the patient record's chart snapshot shows, gathered in one place:
 * visits, consults (one query per visit, under the same cache keys as the
 * consult screen), medication orders and referrals, each read only when the
 * signed-in role may (a query a role may not read is never fired, and its
 * section is reported as unavailable rather than failed).
 *
 * Medication needs both the order list and the consults (orders are joined to
 * the patient through their consult), so a role that can read only one of
 * them (pharmacists read orders but not consults) gets no medication section.
 */
export function usePatientChart(patientId: MaybeRefOrGetter<string | null>) {
  const { user } = useCurrentUser();
  const roles = computed(() => user.value?.roles);
  const { canReadConsults, visits, visitsLoading, consults, consultsLoading, consultsError } = usePatientConsults(patientId);
  const canReadMedications = computed(() => canReadConsults.value && hasAnyRole(roles.value, ORDER_ROLES));
  const canReadReferrals = computed(() => hasAnyRole(roles.value, REFERRAL_WORK_ROLES));

  const { data: orders, isLoading: ordersLoading, isError: ordersError } = useOrders(undefined, {
    enabled: canReadMedications,
  });
  const { data: referralList, isLoading: referralsLoading, isError: referralsError } = useReferralsList({
    enabled: canReadReferrals,
  });

  const problems = computed(() => problemList(consults.value));
  const pastMedicalHistory = computed(() => latestPastMedicalHistory(consults.value));
  const encounterList = computed(() => encounters(visits.value, consults.value));
  const medications = computed(() => medicationHistory(orders.value ?? [], consults.value, visits.value));
  const cancelledMedicationCount = computed(
    () => medicationHistory(orders.value ?? [], consults.value, visits.value, { includeCancelled: true }).length - medications.value.length,
  );
  const referrals = computed(() => patientReferrals(referralList.value ?? [], toValue(patientId) ?? ""));

  return {
    canReadConsults,
    canReadMedications,
    canReadReferrals,
    /** False when the role can read none of the sections: render nothing. */
    hasAnySection: computed(() => canReadConsults.value || canReadMedications.value || canReadReferrals.value),
    visits,
    visitsLoading,
    consultsLoading,
    consultsError,
    /** Distinct past diagnoses, newest first. */
    problems,
    pastMedicalHistory,
    /** One entry per visit, newest first, with its consults. */
    encounters: encounterList,
    /** Orders of the patient, newest first, cancelled ones excluded. */
    medications,
    cancelledMedicationCount,
    medicationsLoading: computed(() => consultsLoading.value || (canReadMedications.value && ordersLoading.value)),
    medicationsError: computed(() => ordersError.value && !orders.value),
    /** Referrals of the patient, newest first. */
    referrals,
    referralsLoading,
    referralsError: computed(() => referralsError.value && !referralList.value),
  };
}
