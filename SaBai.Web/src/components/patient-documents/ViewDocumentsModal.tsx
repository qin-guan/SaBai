import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsFilesListGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import type { SaBaiAPIEndpointsFilesListGetResponse } from "@sabai/sdk/types";
import Modal from "@/components/interactive/Modal";
import LoadingSpinner from "@/components/LoadingSpinner";
import { apiConfig } from "@/lib/api/config";

type PatientDocument = SaBaiAPIEndpointsFilesListGetResponse;

function formatUploadedAt(createdAt: PatientDocument["createdAt"]) {
  return new Date(createdAt).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function DocumentRow({ doc }: { doc: PatientDocument }) {
  return (
    <li className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {/* Same-origin, so the session cookie authorises the download. */}
        <a
          href={`${apiConfig.baseURL}/files/${doc.id}/content`}
          target="_blank"
          rel="noopener noreferrer"
          title="Open document in new tab"
          className="break-all text-indigo-600 underline"
        >
          {doc.fileName}
        </a>
        <p
          className={clsx(
            "text-sm",
            doc.description ? "text-slate-600" : "italic text-slate-400",
          )}
        >
          {doc.description || "No description"}
        </p>
      </div>
      <p className="shrink-0 text-sm text-slate-500">
        {formatUploadedAt(doc.createdAt)}
      </p>
    </li>
  );
}

/** The patient's documents, each linking to the file in a new tab. */
export function DocumentList({ patientId }: { patientId: string }) {
  // Refetched on every open so newly uploaded documents show up.
  const {
    data: documents,
    isLoading,
    isError,
  } = useQuery({
    ...saBaiAPIEndpointsFilesListGetEndpointQueryOptions(
      { query: { patientId } },
      apiConfig,
    ),
    refetchOnMount: "always",
  });

  if (isLoading) return <LoadingSpinner message="Loading documents..." />;

  if (isError) {
    return (
      <p className="py-4 text-center text-red-700">Could not load documents.</p>
    );
  }

  if (!documents?.length) {
    return (
      <p className="py-4 text-center text-slate-500">No documents found.</p>
    );
  }

  return (
    <ul className="flex max-h-[60vh] flex-col divide-y divide-slate-100 overflow-y-auto">
      {documents.map((doc) => (
        <DocumentRow key={doc.id} doc={doc} />
      ))}
    </ul>
  );
}

/** Lists a patient's documents, each linking to the file in a new tab. */
export default function ViewDocumentsModal({
  patientId,
  onClose,
}: {
  patientId: string;
  onClose: () => void;
}) {
  return (
    <Modal
      title="View Documents"
      onClose={onClose}
      maxWidthClassName="max-w-3xl"
    >
      <DocumentList patientId={patientId} />
    </Modal>
  );
}
