import type { LowVisionResults } from '~/utils/lowVision';

export type EyesightFormValues = {
  /** Low-vision answers per acuity reading (see `~/utils/lowVision`). */
  lowVisionResults?: LowVisionResults | null;
  rightEyeDegreeAfterGlasses?: string | null;
  leftEyeDegreeAfterGlasses?: string | null;
  leftEyeDegree?: string | null;
  rightEyeDegree?: string | null;
  leftEyePinhole?: string | null;
  rightEyePinhole?: string | null;
  leftAstigmatism?: string | null;
  rightAstigmatism?: string | null;
  leftPrescribedGlassesDegree?: string | null;
  rightPrescribedGlassesDegree?: string | null;
  comments?: string | null;
};
