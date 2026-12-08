// The API stores USD as numeric(10, 2): up to 8 digits before the point, 2 after.
export const USD_AMOUNT_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;
// Riels have no subunit and the API takes an int32.
export const MAX_RIELS = 2_147_483_647;

export const USD_AMOUNT_ERROR = "Enter a USD amount with up to 2 decimals";
export const RIELS_AMOUNT_ERROR = "Enter a whole number of riels";

export type MoneyFormValues = {
  amountPaidUsd: string;
  amountPaidRiels: string;
  memberWhoPaidId: string;
};

const isBlank = (value: string) => value.trim() === "";

/** True when the USD field is blank or a valid amount. */
export const isValidUsd = (value: string) =>
  isBlank(value) || USD_AMOUNT_PATTERN.test(value.trim());

/** True when the riels field is blank or a whole number the API can store. */
export const isValidRiels = (value: string) =>
  isBlank(value) || (/^\d+$/.test(value.trim()) && Number(value) <= MAX_RIELS);

/** Request body for the money update; blanks become null (clears the field). */
export function moneyPayload(values: MoneyFormValues) {
  return {
    amountPaidUsd: isBlank(values.amountPaidUsd)
      ? null
      : Number(values.amountPaidUsd.trim()),
    amountPaidRiels: isBlank(values.amountPaidRiels)
      ? null
      : Number(values.amountPaidRiels.trim()),
    memberWhoPaidId: values.memberWhoPaidId || null,
  };
}
