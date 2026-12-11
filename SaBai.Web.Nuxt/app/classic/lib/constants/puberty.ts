export type Gender = "male" | "female";

export type PubertyFlag = "voiceChange" | "pubarche" | "menarche" | "thelarche";
export type PubertyAgeField = `${PubertyFlag}Age`;

export type PubertyItem = {
  flag: PubertyFlag;
  age: PubertyAgeField;
  label: string;
  ageLabel: string;
};

/** Patients below this age (18 or under) have their scoliosis, pallor and puberty recorded. */
export const PEDIATRIC_AGE_THRESHOLD = 19;

/**
 * The puberty milestones screened at registration, by gender (upstream's table).
 * The API only accepts the milestones of the patient's gender.
 */
export const PUBERTY_ITEMS_BY_GENDER: Record<Gender, readonly PubertyItem[]> = {
  male: [
    {
      flag: "voiceChange",
      age: "voiceChangeAge",
      label: "Voice Change",
      ageLabel: "Voice Change Age",
    },
    {
      flag: "pubarche",
      age: "pubarcheAge",
      label: "Pubarche (Pubic Hair Growth)",
      ageLabel: "Pubarche Age",
    },
  ],
  female: [
    {
      flag: "menarche",
      age: "menarcheAge",
      label: "Menarche",
      ageLabel: "Menarche Age",
    },
    {
      flag: "thelarche",
      age: "thelarcheAge",
      label: "Thelarche (Breast Development)",
      ageLabel: "Thelarche Age",
    },
  ],
};

export const ALL_PUBERTY_ITEMS: readonly PubertyItem[] = Object.values(
  PUBERTY_ITEMS_BY_GENDER,
).flat();

/** Yes = scoliosis present (stored as "abnormal"); No = absent ("normal"). */
export const SCOLIOSIS_OPTIONS = [
  { label: "Yes", value: "abnormal" },
  { label: "No", value: "normal" },
] as const;
