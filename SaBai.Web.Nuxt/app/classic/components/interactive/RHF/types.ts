/** Option types of the RHF field components (SaBai.Web exports them from the components). */

export type DropdownOption = {
  label: string;
  value: string;
  /** Listed but cannot be chosen (e.g. a medication that is out of stock). */
  disabled?: boolean;
};

/** Values an option can hold; they are stored in form state as-is. */
export type RadioValue = string | number | boolean;

export type RadioOption<T extends RadioValue = RadioValue> = {
  label: string;
  value: T;
};
