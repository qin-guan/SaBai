import { useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useFormContext, useWatch } from "react-hook-form";
import { HiOutlineArrowUpTray, HiOutlineCamera } from "react-icons/hi2";
import { Button } from "@/components/interactive/Button/Button";
import TakePhotoModal, {
  type UploadedPhoto,
} from "@/components/patient-documents/TakePhotoModal";
import UploadPhotoModal from "@/components/patient-documents/UploadPhotoModal";
import { apiConfig } from "@/lib/api/config";

/** Where to show the form's photo from: the just-taken image until saved, then the file's content URL. */
export function mouthPhotoSrc(
  imageFileId: string,
  pending: UploadedPhoto | null,
) {
  if (imageFileId === "") return null;
  if (pending?.fileId === imageFileId) return pending.dataUrl;
  return `${apiConfig.baseURL}/files/${imageFileId}/content`;
}

/**
 * Takes or uploads the mouth photo and shows the current one. The photo uploads as a patient document
 * straight away (`POST /files`); its id goes into the form's `imageFileId`, which links it on save.
 *
 * Must be rendered inside a `FormProvider` whose values include `imageFileId` ("" = no photo).
 */
export function MouthPhotoSection({
  patientId,
  savedFileId,
}: {
  patientId: string;
  /** The saved consultation's photo id, "" if none. */
  savedFileId: string;
}) {
  const { control, setValue } = useFormContext<{ imageFileId: string }>();
  const imageFileId = useWatch({ control, name: "imageFileId" });
  const [openModal, setOpenModal] = useState<"camera" | "upload" | null>(null);
  const [pending, setPending] = useState<UploadedPhoto | null>(null);

  // Ids whose content failed to load, e.g. the file was deleted from the patient's documents.
  const [brokenIds, setBrokenIds] = useState<string[]>([]);

  const src = mouthPhotoSrc(imageFileId, pending);
  const isBroken = brokenIds.includes(imageFileId);
  const isUnsaved = imageFileId !== "" && imageFileId !== savedFileId;

  const onUploaded = (photo: UploadedPhoto) => {
    setPending(photo);
    setValue("imageFileId", photo.fileId, { shouldDirty: true });
  };

  return (
    <div className="flex flex-col items-center gap-3">
      {src && !isBroken ? (
        <div className="relative aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
          <Image
            src={src}
            alt="Patient's mouth"
            fill
            unoptimized
            className="object-cover"
            onError={() => setBrokenIds((ids) => [...ids, imageFileId])}
          />
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {src
            ? "This photo is no longer available. It may have been deleted from the patient's documents."
            : "No photo yet."}
        </p>
      )}
      {isUnsaved && (
        <p className="text-sm text-amber-700">
          Save the dental consultation to attach this photo.
        </p>
      )}
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Button
          colour="emerald"
          title={imageFileId !== "" ? "Retake Photo" : "Take Photo"}
          icon={<HiOutlineCamera className="h-5 w-5" />}
          onClick={() => setOpenModal("camera")}
        />
        <Button
          colour="emerald"
          title="Upload Image"
          icon={<HiOutlineArrowUpTray className="h-5 w-5" />}
          onClick={() => setOpenModal("upload")}
        />
      </div>
      {/* Portalled out of the dental <form> so Enter in the description box doesn't submit it. */}
      {openModal === "camera" &&
        createPortal(
          <TakePhotoModal
            patientId={patientId}
            title="Take Mouth Photo"
            defaultDescription="Mouth photo"
            onUploaded={onUploaded}
            onClose={() => setOpenModal(null)}
          />,
          document.body,
        )}
      {openModal === "upload" &&
        createPortal(
          <UploadPhotoModal
            patientId={patientId}
            title="Upload Mouth Photo"
            defaultDescription="Mouth photo"
            onUploaded={onUploaded}
            onClose={() => setOpenModal(null)}
          />,
          document.body,
        )}
    </div>
  );
}
