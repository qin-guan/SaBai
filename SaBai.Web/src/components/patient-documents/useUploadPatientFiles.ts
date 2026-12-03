import { useQueryClient } from "@tanstack/react-query";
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

/**
 * Uploads files for a patient (`POST /files`) and refreshes the patient's document list. Each
 * file is sent in its own request, so one failure doesn't stop the rest; resolves with the files
 * that failed.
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

  return async (items: FileToUpload[]) => {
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

    if (failures.length < items.length) {
      await queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsFilesListGetEndpointQueryKey(),
      });
    }
    return failures;
  };
}
