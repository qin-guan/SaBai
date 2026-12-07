import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  UploadFailedError,
  useUploadPatientFiles,
} from "@/components/patient-documents/useUploadPatientFiles";
import { createTestQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const PATIENT_ID = "01930000-0000-7000-8000-000000000009";
const VISIT_ID = "01930000-0000-7000-8000-000000000007";
const FILE_ID = "01930000-0000-7000-8000-0000000000f1";

const mocks = vi.hoisted(() => ({ create: vi.fn(), attach: vi.fn() }));

vi.mock("@sabai/sdk/clients", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/clients")>();
  return {
    ...actual,
    saBaiAPIEndpointsFilesCreatePostEndpoint: mocks.create,
    saBaiAPIEndpointsDentalAttachmentsAddPostEndpoint: mocks.attach,
  };
});

const item = {
  file: new File(["x"], "xray.pdf", { type: "application/pdf" }),
  description: " Upper left ",
};

function setup(visitId?: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={createTestQueryClient()}>
      {children}
    </QueryClientProvider>
  );
  return renderHook(() => useUploadPatientFiles(PATIENT_ID, visitId), {
    wrapper,
  });
}

describe("useUploadPatientFiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.create.mockReturnValue({
      unwrap: () => Promise.resolve([{ id: FILE_ID }]),
    });
    mocks.attach.mockResolvedValue({});
  });

  it("only uploads when no visit is given", async () => {
    const { result } = setup();

    result.current.mutate([item]);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          patientId: PATIENT_ID,
          files: [item.file],
          descriptions: ["Upper left"],
        },
      }),
    );
    expect(mocks.attach).not.toHaveBeenCalled();
    expect(result.current.data?.map((r) => r.fileId)).toEqual([FILE_ID]);
  });

  it("links each uploaded file to the visit's dental consultation", async () => {
    const { result } = setup(VISIT_ID);

    result.current.mutate([item]);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocks.attach).toHaveBeenCalledWith(
      expect.objectContaining({
        path: { visitId: VISIT_ID },
        body: { fileId: FILE_ID },
      }),
    );
  });

  it("fails the file, with the API's message, when it uploaded but could not be attached", async () => {
    mocks.attach.mockRejectedValue({
      status: 404,
      data: { detail: "Save the consultation first." },
    });
    const { result } = setup(VISIT_ID);

    result.current.mutate([item]);

    await waitFor(() => expect(result.current.isError).toBe(true));
    const error = result.current.error as UploadFailedError;
    expect(error).toBeInstanceOf(UploadFailedError);
    expect(error.failures).toHaveLength(1);
    expect(error.failures[0].message).toBe(
      "xray.pdf - uploaded to the patient's documents but not attached: Save the consultation first.",
    );
  });
});
