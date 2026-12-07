import { useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { HiOutlineArrowUpTray, HiOutlineTrash } from "react-icons/hi2";
import {
  saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryKey,
  saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions,
  saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import type { SaBaiAPIEndpointsDentalAttachmentsAttachmentResponse as Attachment } from "@sabai/sdk/types";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Button } from "@/components/interactive/Button/Button";
import UploadDocumentsModal from "@/components/patient-documents/UploadDocumentsModal";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import { formatFileSize } from "@/lib/utils/files";

function formatAttachedAt(attachedAt: string) {
  return new Date(attachedAt).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function AttachmentRow({
  attachment,
  onRemove,
  isRemoving,
}: {
  attachment: Attachment;
  onRemove: () => void;
  isRemoving: boolean;
}) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {/* Same-origin, so the session cookie authorises the download. */}
        <a
          href={`${apiConfig.baseURL}/files/${attachment.fileId}/content`}
          target="_blank"
          rel="noopener noreferrer"
          title="Open attachment in new tab"
          className="break-all text-indigo-600 underline"
        >
          {attachment.fileName}
        </a>
        {attachment.description && (
          <p className="text-sm text-slate-600">{attachment.description}</p>
        )}
        <p className="text-sm text-slate-500">
          {formatFileSize(attachment.sizeBytes)} · attached{" "}
          {formatAttachedAt(attachment.attachedAt)}
        </p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        disabled={isRemoving}
        aria-label={`Remove ${attachment.fileName}`}
        title="Remove from this dental consultation (the file stays in the patient's documents)"
        className="inline-flex shrink-0 items-center gap-1 self-start rounded p-1 text-sm text-red-600 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"
      >
        <HiOutlineTrash className="h-4 w-4" />
        Remove
      </button>
    </li>
  );
}

/**
 * Files attached to a visit's dental consultation. A file is uploaded as a patient document
 * (`POST /files`) and then linked to the consultation, which must be saved first: until it is,
 * the card says so and uploading is off. Removing an attachment only unlinks it; the file stays
 * in the patient's documents.
 */
export function DentalAttachments({
  patientId,
  visitId,
  isSaved,
}: {
  patientId: string;
  visitId: string;
  /** Whether this visit's dental consultation exists on the server. */
  isSaved: boolean;
}) {
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const queryClient = useQueryClient();

  // The API answers 404 until the consultation exists, so don't ask before then.
  const {
    data: attachments,
    isLoading,
    isError,
  } = useQuery({
    ...saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions(
      { path: { visitId } },
      apiConfig,
    ),
    enabled: isSaved,
    refetchOnMount: "always",
  });

  const remove = useMutation({
    ...saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: () => {
      toast.success("Attachment removed");
      return queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryKey({
          path: { visitId },
        }),
      });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Failed to remove attachment")),
  });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-500">
        Documents uploaded here are linked to this dental consultation and also
        appear in the patient&apos;s documents.
      </p>

      {!isSaved && (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
        >
          Save the dental consultation first. Attachments can be added once it
          has been saved.
        </p>
      )}

      <Button
        colour="emerald"
        title="Upload Attachment"
        icon={<HiOutlineArrowUpTray className="h-5 w-5" />}
        disabled={!isSaved}
        onClick={() => setIsUploadOpen(true)}
        className="self-start"
      />

      {isSaved &&
        (isLoading ? (
          <LoadingSpinner message="Loading attachments..." />
        ) : isError ? (
          <p className="text-sm text-red-700">
            Could not load dental attachments.
          </p>
        ) : attachments?.length ? (
          <ul className="divide-y divide-slate-100">
            {attachments.map((attachment) => (
              <AttachmentRow
                key={attachment.id}
                attachment={attachment}
                isRemoving={
                  remove.isPending &&
                  remove.variables?.path.fileId === attachment.fileId
                }
                onRemove={() =>
                  remove.mutate({
                    path: { visitId, fileId: attachment.fileId },
                  })
                }
              />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">
            No attachments for this consultation.
          </p>
        ))}

      {/* Portalled out of the dental <form> so Enter in a description box doesn't submit it. */}
      {isUploadOpen &&
        createPortal(
          <UploadDocumentsModal
            patientId={patientId}
            visitId={visitId}
            title="Upload Dental Attachments"
            onClose={() => setIsUploadOpen(false)}
          />,
          document.body,
        )}
    </div>
  );
}
