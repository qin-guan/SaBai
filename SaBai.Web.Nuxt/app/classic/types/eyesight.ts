import type { LowVisionResults } from '~/classic/lib/utils/lowVision';

export type EyesightFormValues = {
  /** Low-vision answers per acuity reading (see `~/classic/lib/utils/lowVision`). */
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
