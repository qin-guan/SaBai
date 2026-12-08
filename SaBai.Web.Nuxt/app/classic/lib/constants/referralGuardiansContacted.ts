import type { SaBaiAPIDomainGuardiansContactedKey } from "@sabai/sdk/types";

export const GUARDIANS_CONTACTED = [
  "Yes",
  "No",
  "NotApplicable",
] as const satisfies readonly SaBaiAPIDomainGuardiansContactedKey[];

export type GuardiansContacted = (typeof GUARDIANS_CONTACTED)[number];

export const GUARDIANS_CONTACTED_LABELS: Record<GuardiansContacted, string> = {
  Yes: "Yes",
  No: "No",
  NotApplicable: "Not Applicable",
};
