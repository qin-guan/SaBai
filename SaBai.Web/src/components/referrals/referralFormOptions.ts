import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsAuthUsersListGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import type { DropdownOption } from "@/components/interactive/RHF/RHFDropdown";
import { apiConfig } from "@/lib/api/config";
import { hasPnRole } from "@/lib/utils/referralBooth";

// Lets a dropdown be cleared back to "nothing chosen" (saved as null).
export const NOT_SELECTED: DropdownOption = {
  label: "Not selected",
  value: "",
};

/**
 * Dropdown options for picking a PN member on a referral. Only staff with the
 * PN role can be picked, but the member already saved is kept so they still
 * show if they have since lost the role.
 * @param savedMemberId - The member currently saved on the referral, if any.
 */
export function usePnMemberOptions(
  savedMemberId: string | null,
): DropdownOption[] {
  const { data } = useQuery(
    saBaiAPIEndpointsAuthUsersListGetEndpointQueryOptions({}, apiConfig),
  );

  const memberOptions = (data?.users ?? [])
    .filter((u) => hasPnRole(u.roles) || u.id === savedMemberId)
    .map((u) => ({ label: u.nickname || u.userName, value: u.id }));

  return [NOT_SELECTED, ...memberOptions];
}
