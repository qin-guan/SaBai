import { Toaster, toast } from "react-hot-toast";
import userEvent from "@testing-library/user-event";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/router";
import ReferralDetailsPage from "@/pages/referrals/[id]";
import {
  assertBreadcrumbs,
  assertLoadingSpinner,
} from "@/__tests__/utils/helper-functions";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const REFERRAL_ID = "11111111-0000-4000-8000-000000000011";
const PATIENT_ID = "a0000000-0000-4000-8000-000000000012";

vi.mock("next/router", () => ({
  useRouter: vi.fn(),
}));

// Override the option factories the page consumes; the `...QueryKey` helpers
// stay real.
const mocks = vi.hoisted(() => ({
  referral: { data: undefined as unknown, loading: false, error: false },
  updateOutcome: vi.fn(),
  updateRun: vi.fn(),
  runs: [
    {
      id: "run-a",
      date: "2999-01-01",
      time: "09:00:00",
      isAcceptingNewReferrals: true,
    },
    {
      id: "run-b",
      date: "2999-01-01",
      time: "13:00:00",
      isAcceptingNewReferrals: true,
    },
    {
      id: "run-closed",
      date: "2999-01-02",
      time: "09:00:00",
      isAcceptingNewReferrals: false,
    },
  ],
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsReferralsGetEndpointQueryOptions: () => ({
      queryKey: ["referral"],
      queryFn: () =>
        mocks.referral.loading
          ? new Promise(() => {})
          : mocks.referral.error
            ? Promise.reject(new Error("failed"))
            : Promise.resolve(mocks.referral.data),
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpointMutationOptions:
      () => ({
        mutationKey: ["referral-update-outcome"],
        mutationFn: mocks.updateOutcome,
      }),
    saBaiAPIEndpointsReferralsUpdateRunPatchEndpointMutationOptions: () => ({
      mutationKey: ["referral-update-run"],
      mutationFn: mocks.updateRun,
    }),
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions: () => ({
      queryKey: ["referral-runs"],
      queryFn: () => Promise.resolve(mocks.runs),
    }),
    saBaiAPIEndpointsReferralsUpdateStatePatchEndpointMutationOptions: () => ({
      mutationKey: ["referral-update-state"],
      mutationFn: vi.fn(),
    }),
  };
});

vi.mock("@/components/PatientPhoto", () => ({
  PatientPhoto: () => <span data-testid="patient-photo" />,
}));

const MOCK_REFERRAL = {
  id: REFERRAL_ID,
  referredFor: "Chronic",
  referralNotes: "Follow up",
  referralState: "Seen",
  referralOutcome: "Seen by specialist",
  referralSummary: "Chest X-ray",
  referralRunId: "run-a",
  runDate: "2999-01-01",
  runTime: "09:00:00",
  memberOnRunId: null,
  presentAtReferralParty: false,
  referralPartyResults: null,
  followUp: false,
  doctorsUpdated: false,
  consultId: "c0000000-0000-4000-8000-000000000005",
  kind: "Medical",
  priority: null,
  recommendedFacility: null,
  createdAt: "2026-10-12T09:00:00",
  consultDate: "2026-10-12T08:30:00",
  patientId: PATIENT_ID,
  patientName: "Alice Tan",
  hasPhoto: true,
  villageCode: "SB",
  villageColorHex: "#C0392B",
};

function renderPage() {
  return renderWithQueryClient(
    <>
      <ReferralDetailsPage />
      <Toaster />
    </>,
  );
}

describe("ReferralDetailsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.remove();
    vi.mocked(useRouter).mockReturnValue({
      isReady: true,
      query: { id: REFERRAL_ID },
    } as unknown as ReturnType<typeof useRouter>);
    mocks.referral = { data: MOCK_REFERRAL, loading: false, error: false };
    mocks.updateOutcome.mockResolvedValue({});
    mocks.updateRun.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
  });

  it("shows a loading spinner while the referral loads", () => {
    // Given - the referral is still loading
    mocks.referral = { data: undefined, loading: true, error: false };
    renderPage();
    // Then - a loading spinner shows
    assertLoadingSpinner("Loading referral...");
  });

  it("shows an error message when loading fails", async () => {
    // Given - the referral failed to load
    mocks.referral = { data: undefined, loading: false, error: true };
    renderPage();
    // Then - an error message shows
    expect(
      await screen.findByText("An error has occurred!"),
    ).toBeInTheDocument();
  });

  it("shows the referral details with breadcrumbs", async () => {
    // Given - a referral exists
    renderPage();
    // Then - its details, status and consult link show
    expect(
      await screen.findByRole("heading", { name: "Referral Details" }),
    ).toBeInTheDocument();
    assertBreadcrumbs(["Home", "Referrals", "Referral Details"]);
    expect(screen.getByText("Chronic")).toBeInTheDocument();
    expect(
      screen.getByText("Follow up", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Seen by specialist")).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Referral status" }),
    ).toHaveValue("Seen");
    expect(
      screen.getByRole("link", { name: "Go to patient's consults" }),
    ).toHaveAttribute("href", `/consults/${PATIENT_ID}`);
  });

  it("shows a dental referral without a consult or doctor, with its dental details", async () => {
    // Given - a dental referral: no consult, no doctor
    mocks.referral = {
      data: {
        ...MOCK_REFERRAL,
        kind: "Dental",
        consultId: null,
        doctorId: null,
        doctorNickname: null,
        dentalConsultId: "e0000000-0000-4000-8000-000000000001",
        priority: "Urgent",
        recommendedFacility: "Provincial Dental Clinic",
        patientDateOfBirth: "2000-01-01T00:00:00Z",
        patientGender: "female",
      },
      loading: false,
      error: false,
    };
    renderPage();

    // Then - the page renders with the dental details and links
    await screen.findByRole("heading", { name: "Referral Details" });
    expect(screen.getByText("Priority")).toBeInTheDocument();
    expect(screen.getByText("Provincial Dental Clinic")).toBeInTheDocument();
    expect(screen.getByText("Dental Consult Date")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to dental consultation" }),
    ).toHaveAttribute("href", `/dental/${PATIENT_ID}`);
    expect(screen.getByText("Referral Party")).toBeInTheDocument();
    expect(screen.getByText("Money")).toBeInTheDocument();
    expect(screen.getByText("Referral Booth")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download Referral PDF" }),
    ).toBeInTheDocument();
  });

  it("shows the referral party section with its fields", async () => {
    // Given - a referral exists
    renderPage();
    // Then - the party section has its checkboxes and results box
    await screen.findByRole("heading", { name: "Referral Details" });
    expect(screen.getByText("Referral Party")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: "Present at referral party",
        hidden: true,
      }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Follow up", hidden: true }),
    ).toBeEnabled();
    expect(
      screen.getByRole("checkbox", { name: "Doctors updated", hidden: true }),
    ).toBeEnabled();
    expect(screen.getByText("Referral party results")).toBeInTheDocument();
  });

  it("saves only the outcome when it is edited", async () => {
    // Given - the referral details are shown
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit outcome" }),
    );
    // When - the user changes the outcome and saves
    const textarea = screen.getByRole("textbox", { name: "Referral outcome" });
    await userEvent.clear(textarea);
    await userEvent.type(textarea, "  Treated  ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // Then - the outcome endpoint gets the trimmed outcome and the user is told
    await waitFor(() =>
      expect(mocks.updateOutcome).toHaveBeenCalledWith(
        {
          path: { id: REFERRAL_ID },
          body: { referralOutcome: "Treated" },
        },
        expect.anything(),
      ),
    );
    expect(
      await screen.findByText("Referral outcome saved"),
    ).toBeInTheDocument();
  });

  it("shows an error toast when saving the outcome fails", async () => {
    // Given - saving the outcome will fail
    mocks.updateOutcome.mockRejectedValue(new Error("boom"));
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit outcome" }),
    );
    // When - the user saves
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // Then - the error is shown and the editor stays open
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Referral outcome" }),
    ).toBeInTheDocument();
  });

  it("shows the referral summary and a PDF download button", async () => {
    // Given - a referral with a summary
    renderPage();
    // Then - the summary shows and the PDF can be downloaded
    expect(await screen.findByText("Chest X-ray")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download Referral PDF" }),
    ).toBeInTheDocument();
  });

  it("shows the scheduled run, with closed runs disabled", async () => {
    // Given - a referral scheduled on run-a
    renderPage();
    // Then - the picker shows run-a, and a closed run cannot be chosen
    const picker = await screen.findByRole("combobox", { name: "Bus run" });
    await within(picker).findByRole("option", {
      name: "Tue 1 Jan 2999 · 1:00 PM",
    });
    expect(picker).toHaveValue("run-a");
    expect(
      within(picker).getByRole("option", {
        name: "Wed 2 Jan 2999 · 9:00 AM (closed)",
      }),
    ).toBeDisabled();
  });

  it("moves the referral to another run, changing only the run", async () => {
    // Given - a referral on run-a
    renderPage();
    const picker = await screen.findByRole("combobox", { name: "Bus run" });
    await within(picker).findByRole("option", {
      name: "Tue 1 Jan 2999 · 1:00 PM",
    });
    // When - another run is chosen
    await userEvent.selectOptions(picker, "run-b");
    // Then - the run endpoint gets the new run and the user is told
    await waitFor(() =>
      expect(mocks.updateRun).toHaveBeenCalledWith(
        { path: { id: REFERRAL_ID }, body: { referralRunId: "run-b" } },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("Bus run updated")).toBeInTheDocument();
  });

  it("unschedules the referral with a null run", async () => {
    renderPage();
    const picker = await screen.findByRole("combobox", { name: "Bus run" });
    await within(picker).findByRole("option", { name: "Not scheduled" });

    await userEvent.selectOptions(picker, "none");

    await waitFor(() =>
      expect(mocks.updateRun).toHaveBeenCalledWith(
        { path: { id: REFERRAL_ID }, body: { referralRunId: null } },
        expect.anything(),
      ),
    );
  });

  it("shows the API's message when the run can't be changed", async () => {
    // Given - the run stopped accepting referrals meanwhile
    mocks.updateRun.mockRejectedValue({
      status: 409,
      data: { detail: "This referral run is not accepting new referrals." },
    });
    renderPage();
    const picker = await screen.findByRole("combobox", { name: "Bus run" });
    await within(picker).findByRole("option", {
      name: "Tue 1 Jan 2999 · 1:00 PM",
    });
    // When - another run is chosen
    await userEvent.selectOptions(picker, "run-b");
    // Then - the message shows
    expect(
      await screen.findByText(
        "This referral run is not accepting new referrals.",
      ),
    ).toBeInTheDocument();
  });
});
