import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import { useQuery } from "@tanstack/vue-query";
import { saBaiAPIEndpointsAuthUsersListGetEndpointQueryOptions } from "#classic/sdk-hooks";
import type { DropdownOption } from "~/classic/components/interactive/RHF/types";
import { apiConfig } from "~/classic/lib/api/config";
import { hasPnRole } from "~/classic/lib/utils/referralBooth";

// Lets a dropdown be cleared back to "nothing chosen" (saved as null).
export const NOT_SELECTED: DropdownOption = {
  label: "Not selected",
  value: "",
};

/**
 * Dropdown options for picking a PN member on a referral. Only staff with the
 * PN role can be picked, but the member already saved is kept so they still
 * show if they have since lost the role.
 * @param savedMemberId - The member currently saved on the referral, if any
 * (a value, ref or getter).
 */
export function usePnMemberOptions(
  savedMemberId: MaybeRefOrGetter<string | null>,
): ComputedRef<DropdownOption[]> {
  const { data } = useQuery(
    saBaiAPIEndpointsAuthUsersListGetEndpointQueryOptions({}, apiConfig),
  );

  return computed(() => {
    const saved = toValue(savedMemberId);
    const memberOptions = (data.value?.users ?? [])
      .filter((u) => hasPnRole(u.roles) || u.id === saved)
      .map((u) => ({ label: u.nickname || u.userName, value: u.id }));

    return [NOT_SELECTED, ...memberOptions];
  });
}
