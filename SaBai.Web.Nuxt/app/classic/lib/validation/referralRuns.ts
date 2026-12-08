import { z } from "zod";
import { isPastDate } from "~/classic/lib/utils/date";

export const PAST_RUN_DATE_MESSAGE = "Run date cannot be in the past";

/**
 * A run may stay on a past day (so one that has already left can still be
 * edited, e.g. deactivated), but no run can be added on, or moved to, a past
 * day. `savedDate` is the run's current date; leave it out for a new run.
 * The API applies the same rule against the clinic's own calendar day.
 */
export function isAllowedRunDate(
  date: string,
  savedDate?: string,
  now: Date = new Date(),
) {
  return date === savedDate || !isPastDate(date, now);
}

// A local yyyy-MM-dd day, as an <input type="date"> gives it.
const runDate = z.iso.date({ error: "Enter a valid date" });

// HH:MM from an <input type="time">, or HH:MM:SS as the API returns it.
const runTime = z.iso.time({ error: "Enter a valid time" });

const newRunDate = runDate.refine(
  (date) => isAllowedRunDate(date),
  PAST_RUN_DATE_MESSAGE,
);

/** Adds a run at each default time on one day. */
export const clinicDayFormSchema = z.object({ date: newRunDate });

/** Adds a single run. */
export const newRunFormSchema = z.object({
  date: newRunDate,
  time: runTime,
  isAcceptingNewReferrals: z.boolean(),
});

/** The edit form of a run, which knows the run's saved date. */
export const editRunFormSchema = (savedDate: string) =>
  z
    .object({
      date: runDate,
      time: runTime,
      isAcceptingNewReferrals: z.boolean(),
    })
    .refine(({ date }) => isAllowedRunDate(date, savedDate), {
      message: PAST_RUN_DATE_MESSAGE,
      path: ["date"],
    });

export type ClinicDayFormFields = z.infer<typeof clinicDayFormSchema>;
export type NewRunFormFields = z.infer<typeof newRunFormSchema>;
export type EditRunFormFields = z.infer<ReturnType<typeof editRunFormSchema>>;
