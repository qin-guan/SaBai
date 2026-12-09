import {
  saBaiAPIEndpointsPatientsConsentsPostEndpoint,
  saBaiAPIEndpointsPatientsFacesDeleteEndpoint,
  saBaiAPIEndpointsPatientsFacesGetEndpoint,
  saBaiAPIEndpointsPatientsFacesPostEndpoint,
  saBaiAPIEndpointsPatientsPhotoPutEndpoint,
} from "@sabai/sdk/clients";
import { saBaiAPIDomainConsentType } from "@sabai/sdk/types";
import { apiConfig } from "./config";
import { dataUrlToFile } from "./patientPhoto";

/** Uploads (or replaces) a patient's profile photo in RustFS. */
export async function uploadPatientPhoto(patientId: string, image: Blob) {
  return saBaiAPIEndpointsPatientsPhotoPutEndpoint({
    ...apiConfig,
    path: { id: patientId },
    body: { image },
    throwOnError: true,
  }).unwrap();
}

/** Enrolls a face for a patient in the Qdrant face index. */
export async function enrollPatientFace(patientId: string, image: Blob) {
  return saBaiAPIEndpointsPatientsFacesPostEndpoint({
    ...apiConfig,
    path: { id: patientId },
    body: { image },
    throwOnError: true,
  }).unwrap();
}

/**
 * Records every consent type as granted for a newly registered patient: the
 * registration page takes all consents as given. Face recognition consent must
 * be recorded before the face is enrolled, or the API refuses the enrolment.
 */
export async function recordAllConsents(patientId: string): Promise<void> {
  for (const consentType of Object.values(saBaiAPIDomainConsentType)) {
    await saBaiAPIEndpointsPatientsConsentsPostEndpoint({
      ...apiConfig,
      path: { patientId },
      body: { consentType, granted: true, notes: null },
      throwOnError: true,
    }).unwrap();
  }
}

/**
 * Stores a captured photo as both the patient's profile photo and an enrolled
 * face. Callers should treat a failure as non-fatal to the wider flow.
 */
export async function setPatientPhotoAndFace(
  patientId: string,
  dataUrl: string,
): Promise<void> {
  const file = await dataUrlToFile(dataUrl, `patient-${patientId}`);
  await uploadPatientPhoto(patientId, file);
  await enrollPatientFace(patientId, file);
}

/**
 * Replaces a returning patient's photo and enrolled face with a newly captured
 * picture (upstream's `updateFace`).
 *
 * The new face is enrolled first: if it fails (no usable face, missing
 * biometric consent) nothing else changes, so the old photo and faces stay.
 * If the photo upload then fails, the new face is removed again so the patient
 * is left as before. The previous faces are deleted last, best effort, so a
 * failure there only leaves an extra enrolled face.
 */
export async function replacePatientPhotoAndFace(
  patientId: string,
  dataUrl: string,
): Promise<void> {
  const file = await dataUrlToFile(dataUrl, `patient-${patientId}`);

  const previous = await saBaiAPIEndpointsPatientsFacesGetEndpoint({
    ...apiConfig,
    path: { id: patientId },
    throwOnError: true,
  })
    .unwrap()
    .then((result) => result.faces.map((face) => face.faceId))
    // Unreadable list: keep going and skip the cleanup.
    .catch(() => [] as string[]);

  const enrolled = await enrollPatientFace(patientId, file);
  const newFaceId = enrolled?.faceId;

  try {
    await uploadPatientPhoto(patientId, file);
  } catch (error) {
    if (newFaceId) {
      await saBaiAPIEndpointsPatientsFacesDeleteEndpoint({
        ...apiConfig,
        path: { id: patientId, faceId: newFaceId },
      }).catch(() => undefined);
    }
    throw error;
  }

  await Promise.allSettled(
    previous
      .filter((faceId) => faceId !== newFaceId)
      .map((faceId) =>
        saBaiAPIEndpointsPatientsFacesDeleteEndpoint({
          ...apiConfig,
          path: { id: patientId, faceId },
          throwOnError: true,
        }).unwrap(),
      ),
  );
}
