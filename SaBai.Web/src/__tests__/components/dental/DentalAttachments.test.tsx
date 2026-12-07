import { Toaster, toast } from "react-hot-toast";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { DentalAttachments } from "@/components/dental/DentalAttachments";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const VISIT_ID = "01930000-0000-7000-8000-000000000007";
const PATIENT_ID = "01930000-0000-7000-8000-000000000009";
const FILE_ID = "01930000-0000-7000-8000-0000000000f1";

const mocks = vi.hoisted(() => ({
  list: {
    data: [] as unknown,
    error: false,
    loading: false,
    calls: 0,
  },
  remove: vi.fn(),
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions: () => ({
      queryKey: ["dental-attachments"],
      queryFn: () => {
        mocks.list.calls += 1;
        return mocks.list.loading
          ? new Promise(() => {})
          : mocks.list.error
            ? Promise.reject(new Error("failed"))
            : Promise.resolve(mocks.list.data);
      },
    }),
    saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpointMutationOptions:
      () => ({
        mutationKey: ["dental-attachments-remove"],
        mutationFn: mocks.remove,
      }),
  };
});

// The modal's own behaviour is covered by the upload tests.
vi.mock("@/components/patient-documents/UploadDocumentsModal", () => ({
  default: ({
    visitId,
    title,
    onClose,
  }: {
    visitId?: string;
    title?: string;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label={title} data-visit={visitId}>
      <button onClick={onClose}>Close upload</button>
    </div>
  ),
}));

const ATTACHMENT = {
  id: "att-1",
  dentalConsultId: "dental-1",
  fileId: FILE_ID,
  fileName: "xray.pdf",
  contentType: "application/pdf",
  sizeBytes: 2048,
  description: "Upper left molar",
  attachedAt: "2026-11-02T08:30:00Z",
};

function renderCard(isSaved: boolean) {
  return renderWithQueryClient(
    <>
      <DentalAttachments
        patientId={PATIENT_ID}
        visitId={VISIT_ID}
        isSaved={isSaved}
      />
      <Toaster />
    </>,
  );
}

describe("DentalAttachments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.remove();
    mocks.list = { data: [ATTACHMENT], error: false, loading: false, calls: 0 };
    mocks.remove.mockResolvedValue(undefined);
  });

  it("before the consultation is saved, says so, disables upload and does not ask the API", () => {
    renderCard(false);

    expect(
      screen.getByText(/Save the dental consultation first/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload Attachment" }),
    ).toBeDisabled();
    expect(screen.queryByText("xray.pdf")).not.toBeInTheDocument();
    expect(mocks.list.calls).toBe(0);
  });

  it("lists each attachment with an open link, description, size and a remove button", async () => {
    renderCard(true);

    const link = await screen.findByRole("link", { name: "xray.pdf" });
    expect(link).toHaveAttribute("href", `/api/files/${FILE_ID}/content`);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Upper left molar")).toBeInTheDocument();
    expect(screen.getByText(/2\.0 KB/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove xray.pdf" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Save the dental consultation first/),
    ).not.toBeInTheDocument();
  });

  it("shows an empty state when there are none", async () => {
    mocks.list.data = [];
    renderCard(true);

    expect(
      await screen.findByText("No attachments for this consultation."),
    ).toBeInTheDocument();
  });

  it("shows an error when the list can't load", async () => {
    mocks.list.error = true;
    renderCard(true);

    expect(
      await screen.findByText("Could not load dental attachments."),
    ).toBeInTheDocument();
  });

  it("removes an attachment by its file id", async () => {
    const user = userEvent.setup();
    renderCard(true);

    await user.click(
      await screen.findByRole("button", { name: "Remove xray.pdf" }),
    );

    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith(
        { path: { visitId: VISIT_ID, fileId: FILE_ID } },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("Attachment removed")).toBeInTheDocument();
  });

  it("shows the API's message when removing fails", async () => {
    const user = userEvent.setup();
    mocks.remove.mockRejectedValue({
      status: 404,
      data: { detail: "Attachment was not found." },
    });
    renderCard(true);

    await user.click(
      await screen.findByRole("button", { name: "Remove xray.pdf" }),
    );

    expect(
      await screen.findByText("Attachment was not found."),
    ).toBeInTheDocument();
  });

  it("opens the upload modal for this visit once saved", async () => {
    const user = userEvent.setup();
    renderCard(true);

    await user.click(screen.getByRole("button", { name: "Upload Attachment" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Upload Dental Attachments",
    });
    expect(dialog).toHaveAttribute("data-visit", VISIT_ID);
    await user.click(screen.getByRole("button", { name: "Close upload" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
