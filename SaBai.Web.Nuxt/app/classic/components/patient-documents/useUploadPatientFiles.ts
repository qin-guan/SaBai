import { useMutation, useQueryClient } from "@tanstack/vue-query";
import {
  saBaiAPIEndpointsDentalAttachmentsAddPostEndpoint,
  saBaiAPIEndpointsFilesCreatePostEndpoint,
} from "@sabai/sdk/clients";
import {
  saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryKey,
  saBaiAPIEndpointsFilesListGetEndpointQueryKey,
} from "#classic/sdk-hooks";
import { apiConfig } from "~/classic/lib/api/config";
import { getApiErrorMessage } from "~/classic/lib/api/errors";

type FileToUpload = { file: File; description: string };

// "a.pdf - reason". Server messages often already start with the file name.
export function failureMessage(file: File, reason: unknown) {
  const message = getApiErrorMessage(reason, "Upload failed");
  return message.startsWith(file.name) ? message : `${file.name} - ${message}`;
}

type UploadFailure = { item: FileToUpload; message: string };
type UploadedFile = { item: FileToUpload; fileId: string };

/** Thrown when any file fails; carries the failed files so they can be retried. */
export class UploadFailedError extends Error {
  constructor(public failures: UploadFailure[]) {
    super(`Failed to upload:\n${failures.map((f) => f.message).join("\n")}`);
  }
}

/**
 * Uploads files for a patient (`POST /files`) and refreshes the patient's document list. Each
 * file is sent in its own request, so one failure doesn't stop the rest. Resolves with each
 * uploaded file and its new file id; if any file failed, the mutation instead errors with every
 * failure.
 *
 * With `visitId`, each uploaded file is also attached to that visit's dental consultation
 * (`POST /visits/{visitId}/dental/attachments`, which needs the consultation saved first). A
 * file that uploaded but could not be attached counts as failed, with the reason; it stays in
 * the patient's documents.
 */
export function useUploadPatientFiles(patientId: string, visitId?: string) {
  const queryClient = useQueryClient();

  const uploadOne = async ({ file, description }: FileToUpload) => {
    const [created] = await saBaiAPIEndpointsFilesCreatePostEndpoint({
      ...apiConfig,
      body: {
        patientId,
        files: [file],
        descriptions: [description.trim()],
      },
      throwOnError: true,
    }).unwrap();

    if (visitId) {
      try {
        await saBaiAPIEndpointsDentalAttachmentsAddPostEndpoint({
          ...apiConfig,
          path: { visitId },
          body: { fileId: created!.id },
          throwOnError: true,
        });
      } catch (error) {
        throw new Error(
          `uploaded to the patient's documents but not attached: ${getApiErrorMessage(error, "attaching failed")}`,
        );
      }
    }
    return created!.id;
  };

  return useMutation<UploadedFile[], UploadFailedError, FileToUpload[]>({
    mutationFn: async (items) => {
      const results = await Promise.all(
        items.map(async (item) => {
          try {
            return { ok: true as const, item, fileId: await uploadOne(item) };
          } catch (error) {
            console.error(error);
            return {
              ok: false as const,
              item,
              message: failureMessage(item.file, error),
            };
          }
        }),
      );
      const failures = results.filter((r) => !r.ok);
      if (failures.length > 0) throw new UploadFailedError(failures);
      return results.filter((r) => r.ok);
    },
    // Refresh whenever at least one file made it, even if others failed.
    onSettled: async (_data, error, items) => {
      if (error && error.failures.length === items.length) return;
      await queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsFilesListGetEndpointQueryKey(),
      });
      if (visitId) {
        await queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryKey({
            path: { visitId },
          }),
        });
      }
    },
  });
}
