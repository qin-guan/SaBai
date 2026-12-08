import type { LowVisionResults } from "@/lib/utils/lowVision";

export type EyesightFormValues = {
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
  /** Independent CF / HM / LP answers per acuity reading. */
  lowVisionResults?: LowVisionResults | null;
};
