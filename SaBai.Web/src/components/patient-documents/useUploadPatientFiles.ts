import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saBaiAPIEndpointsFilesCreatePostEndpoint } from "@sabai/sdk/clients";
import { saBaiAPIEndpointsFilesListGetEndpointQueryKey } from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";

type FileToUpload = { file: File; description: string };

// "a.pdf - reason". Server messages often already start with the file name.
export function failureMessage(file: File, reason: unknown) {
  const message = getApiErrorMessage(reason, "Upload failed");
  return message.startsWith(file.name) ? message : `${file.name} - ${message}`;
}

type UploadFailure = { item: FileToUpload; message: string };

/** Thrown when any file fails; carries the failed files so they can be retried. */
export class UploadFailedError extends Error {
  constructor(public failures: UploadFailure[]) {
    super(`Failed to upload:\n${failures.map((f) => f.message).join("\n")}`);
  }
}

/**
 * Uploads files for a patient (`POST /files`) and refreshes the patient's document list. Each
 * file is sent in its own request, so one failure doesn't stop the rest; the mutation then
 * errors with every failure.
 */
export function useUploadPatientFiles(patientId: string) {
  const queryClient = useQueryClient();

  const uploadOne = async ({ file, description }: FileToUpload) => {
    await saBaiAPIEndpointsFilesCreatePostEndpoint({
      ...apiConfig,
      body: {
        patientId,
        files: [file],
        descriptions: [description.trim()],
      },
      throwOnError: true,
    }).unwrap();
  };

  return useMutation<void, UploadFailedError, FileToUpload[]>({
    mutationFn: async (items) => {
      const results = await Promise.all(
        items.map(async (item) => {
          try {
            await uploadOne(item);
            return null;
          } catch (error) {
            console.error(error);
            return { item, message: failureMessage(item.file, error) };
          }
        }),
      );
      const failures = results.filter((result) => result !== null);
      if (failures.length > 0) throw new UploadFailedError(failures);
    },
    // Refresh whenever at least one file made it, even if others failed.
    onSettled: async (_data, error, items) => {
      if (error && error.failures.length === items.length) return;
      await queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsFilesListGetEndpointQueryKey(),
      });
    },
  });
}
