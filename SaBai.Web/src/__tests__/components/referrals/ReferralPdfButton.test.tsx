import { Toaster, toast } from "react-hot-toast";
import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/react";
import { ReferralPdfButton } from "@/components/referrals/ReferralPdfButton";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const REFERRAL_ID = "11111111-0000-4000-8000-000000000011";

const mocks = vi.hoisted(() => ({ pdf: vi.fn() }));

vi.mock("@sabai/sdk/clients", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/clients")>();
  return { ...actual, saBaiAPIEndpointsReferralsPdfGetEndpoint: mocks.pdf };
});

function renderButton() {
  return renderWithQueryClient(
    <>
      <ReferralPdfButton referralId={REFERRAL_ID} />
      <Toaster />
    </>,
  );
}

describe("ReferralPdfButton", () => {
  const createObjectURL = vi.fn(() => "blob:referral");
  const revokeObjectURL = vi.fn();
  let click: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    toast.remove();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    click.mockRestore();
  });

  it("fetches the PDF as a blob through the SDK and saves it as a file", async () => {
    const user = userEvent.setup();
    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    mocks.pdf.mockResolvedValue({ status: 200, data: blob });
    renderButton();

    await user.click(
      screen.getByRole("button", { name: "Download Referral PDF" }),
    );

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(mocks.pdf).toHaveBeenCalledWith(
      expect.objectContaining({
        path: { id: REFERRAL_ID },
        responseType: "blob",
      }),
    );
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe(`referral-${REFERRAL_ID}.pdf`);
  });

  it("shows the API's message in an error toast when the download fails", async () => {
    const user = userEvent.setup();
    const problem = new Blob(
      [JSON.stringify({ detail: "Referral was not found." })],
      { type: "application/problem+json" },
    );
    mocks.pdf.mockResolvedValue({ status: 404, data: problem });
    renderButton();

    await user.click(
      screen.getByRole("button", { name: "Download Referral PDF" }),
    );

    expect(
      await screen.findByText("Referral was not found."),
    ).toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when the request itself fails", async () => {
    const user = userEvent.setup();
    mocks.pdf.mockRejectedValue(new Error("Network down"));
    renderButton();

    await user.click(
      screen.getByRole("button", { name: "Download Referral PDF" }),
    );

    expect(await screen.findByText("Network down")).toBeInTheDocument();
    // usable again afterwards
    expect(
      screen.getByRole("button", { name: "Download Referral PDF" }),
    ).toBeEnabled();
  });
});
