import type {
  SaBaiAPIEndpointsPatientsCreatePostRequest,
  SaBaiAPIEndpointsPatientsCreatePostResponse,
  SaBaiAPIEndpointsPatientsUpdatePatchRequest,
} from "@sabai/sdk/types";
import { getApiErrorMessage, getApiErrorStatus } from "~/classic/lib/api/errors";

/**
 * Keeps a registration from creating the same patient twice.
 *
 * The API accepts the patient's and the visit's id from the client, and
 * answers a registration resent with the same ids from the existing patient
 * instead of creating another. So the ids are chosen once per registration and
 * kept until the server has answered: a submit that is repeated after a
 * dropped connection or a timeout (where the first request may well have been
 * saved) finds the patient it already created.
 */

/** An RFC 9562 UUIDv7 (time-ordered), as .NET's `Guid.CreateVersion7()` makes. */
export function uuidv7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  const now = BigInt(Date.now());
  for (let i = 0; i < 6; i++) {
    bytes[i] = Number((now >> BigInt(40 - 8 * i)) & 0xffn);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // variant 10xx

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface RegistrationIds {
  id: string;
  visitId: string;
}

/**
 * Whether the server answered that it refused the registration, so nothing
 * was saved. Anything else (no answer, a timeout, a server error) leaves it
 * unknown whether the patient exists.
 */
export function isRegistrationRejected(error: unknown): boolean {
  const status = getApiErrorStatus(error);
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    // Not the server's verdict on this registration.
    status !== 401 &&
    status !== 408 &&
    status !== 429
  );
}

/** What to tell the user when the create request failed. */
export function registrationErrorMessage(error: unknown): string {
  if (isRegistrationRejected(error)) {
    return `Patient not created. ${getApiErrorMessage(
      error,
      "Failed to create patient. Please try again.",
    )}`;
  }
  return "Could not confirm that the patient was created: the server did not answer. Check the connection and press Create New Patient again. Retrying will not create a duplicate.";
}

/** The ids of the registration in progress, kept across retries. */
export function createRegistrationAttempt(newId: () => string = uuidv7) {
  let ids: RegistrationIds | null = null;
  return {
    /** The ids to send: the same ones until {@link finish} is called. */
    ids(): RegistrationIds {
      ids ??= { id: newId(), visitId: newId() };
      return ids;
    },
    /** The registration is over (saved, or refused by the server): the next one gets new ids. */
    finish() {
      ids = null;
    },
    /** Call with the error of a failed create. */
    failed(error: unknown) {
      if (isRegistrationRejected(error)) ids = null;
    },
  };
}

const text = (value: string | null | undefined) => value?.trim() ?? "";

/**
 * The fields of `sent` the created patient does not have.
 *
 * A resent registration is answered with the patient as first saved. When the
 * form was edited between the attempts, that patient lacks the edits: these
 * are the fields to update it with. Empty for a fresh registration.
 */
export function registrationCorrections(
  sent: SaBaiAPIEndpointsPatientsCreatePostRequest,
  created: SaBaiAPIEndpointsPatientsCreatePostResponse,
): SaBaiAPIEndpointsPatientsUpdatePatchRequest {
  const patch: SaBaiAPIEndpointsPatientsUpdatePatchRequest = {};
  if (text(sent.name) !== text(created.name)) patch.name = sent.name;
  if (text(sent.identificationNumber) !== text(created.identificationNumber)) {
    patch.identificationNumber = text(sent.identificationNumber);
  }
  if (text(sent.contactNo) !== text(created.contactNo)) {
    patch.contactNo = text(sent.contactNo);
  }
  if (sent.gender && sent.gender !== created.gender) patch.gender = sent.gender;
  if (
    new Date(sent.dateOfBirth).getTime() !==
    new Date(created.dateOfBirth).getTime()
  ) {
    patch.dateOfBirth = sent.dateOfBirth;
  }
  if (text(sent.drugAllergy) !== text(created.drugAllergy)) {
    patch.drugAllergy = sent.drugAllergy;
  }
  for (const card of ["hasPoorCard", "hasBS2Card", "hasSabaiCard"] as const) {
    if ((sent[card] ?? false) !== created[card]) patch[card] = sent[card] ?? false;
  }
  if (sent.villageCodeId !== created.villageCodeId) {
    patch.villageCodeId = sent.villageCodeId;
  }
  if (text(sent.registrationRemarks) !== text(created.registrationRemarks)) {
    patch.registrationRemarks = text(sent.registrationRemarks);
  }
  return patch;
}
