import { apiConfig } from "~/classic/lib/api/config";
import type { UploadedPhoto } from "~/classic/components/patient-documents/takePhotoModal";

/** Where to show the form's photo from: the just-taken image until saved, then the file's content URL. */
export function mouthPhotoSrc(
  imageFileId: string,
  pending: UploadedPhoto | null,
) {
  if (imageFileId === "") return null;
  if (pending?.fileId === imageFileId) return pending.dataUrl;
  return `${apiConfig.baseURL}/files/${imageFileId}/content`;
}
