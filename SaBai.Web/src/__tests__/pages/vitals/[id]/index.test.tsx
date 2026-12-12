import PatientVitalsPage from "@/pages/vitals/[id]";
import { Toaster, toast } from "react-hot-toast";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { assertLoadingSpinner } from "@/__tests__/utils/helper-functions";
import { useRouter } from "next/router";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";
import { formatVisitDate } from "@/lib/utils/visit";

vi.mock("next/router", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/components/layouts/withDefaultLayout", () => ({
  default: (page: React.ReactNode) => page,
}));

vi.mock("@/components/layouts/PatientTopMenuLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// The page now uses the generated SDK hooks. Override the option factories it
// consumes; the `...QueryKey` helpers (used for invalidation) stay real.
const mocks = vi.hoisted(() => ({
  patient: { data: undefined as unknown, loading: false },
  visits: { data: undefined as unknown, loading: false },
  vitals: { data: undefined as unknown, loading: false },
  createVitals: vi.fn(),
  updateVitals: vi.fn(),
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsPatientsGetEndpointQueryOptions: () => ({
      queryKey: ["patient"],
      queryFn: () =>
        mocks.patient.loading
          ? new Promise(() => {})
          : Promise.resolve(mocks.patient.data),
      initialData: mocks.patient.loading ? undefined : mocks.patient.data,
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions: () => ({
      queryKey: ["patient-visits"],
      queryFn: () =>
        mocks.visits.loading
          ? new Promise(() => {})
          : Promise.resolve(mocks.visits.data),
      initialData: mocks.visits.loading ? undefined : mocks.visits.data,
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["vitals"],
      queryFn: () =>
        mocks.vitals.loading
          ? new Promise(() => {})
          : Promise.resolve(mocks.vitals.data),
      initialData: mocks.vitals.loading ? undefined : mocks.vitals.data,
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsVitalsCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["vitals-create"],
      mutationFn: (variables: unknown) => mocks.createVitals(variables),
    }),
    saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpointMutationOptions: () => ({
      mutationKey: ["vitals-update"],
      mutationFn: (variables: unknown) => mocks.updateVitals(variables),
    }),
  };
});

const mockUseRouter = useRouter as ReturnType<typeof vi.fn>;

const MOCK_PATIENT = {
  id: 1,
  name: "John Doe",
  dateOfBirth: new Date("2000-01-01"),
  gender: "male",
};

// Single visit to trigger the auto-select useEffect, so VitalsForm render without needing dropdown interaction
const MOCK_VISITS = [
  { id: 10, date: new Date("2024-06-15T10:30:00"), patientId: 1 },
];
const MOCK_VITALS = {
  visitId: 10,
  height: "170",
  weight: "65",
  temperature: "37.0",
  systolic: 120,
  diastolic: 80,
  heartRate: 72,
  hemocueCount: "14",
  diabetesMellitus: true,
  urineTest: "Clear",
  bloodGlucoseNonFasting: "5.5",
  bloodGlucoseFasting: "4.8",
  hba1c: "5.2",
  others: "No issues",
};

function renderPage() {
  return renderWithQueryClient(
    <>
      <Toaster />
      <PatientVitalsPage />
    </>,
  );
}

describe("VitalsForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.remove();

    mockUseRouter.mockReturnValue({ query: { id: "1" }, isReady: true });

    // Set up patient and a single visit so VitalsForm auto-renders
    mocks.patient.data = MOCK_PATIENT;
    mocks.patient.loading = false;
    mocks.visits.data = { visits: MOCK_VISITS };
    mocks.visits.loading = false;
    mocks.vitals.data = null;
    mocks.vitals.loading = false;

    mocks.createVitals.mockResolvedValue(undefined);
    mocks.updateVitals.mockResolvedValue(undefined);
  });

  test("shows the patient photo with the Name (ID) heading", async () => {
    mocks.patient.data = { ...MOCK_PATIENT, displayId: "0001" };
    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Patient Vitals — John Doe (0001)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "John Doe" })).toBeInTheDocument();
  });

  test("opens on the most recent visit when the patient has several", async () => {
    mocks.visits.data = {
      visits: [
        { id: 9, date: new Date("2023-01-10T09:00:00"), patientId: 1 },
        { id: 11, date: new Date("2025-02-20T14:45:00"), patientId: 1 },
        ...MOCK_VISITS,
      ],
    };
    renderPage();

    expect(
      await screen.findByText(
        formatVisitDate(new Date("2025-02-20T14:45:00")),
        {
          selector: "span",
        },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Records" }),
    ).toBeInTheDocument();
  });

  test("renders loading spinner while vitals data is loading", async () => {
    mocks.vitals.loading = true;
    mocks.vitals.data = undefined;

    renderPage();

    await waitFor(() => {
      assertLoadingSpinner("Loading Vitals");
    });
  });

  test("renders all form fields when no existing vitals", async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Height (cm)")).toBeInTheDocument();
      expect(screen.getByText("Weight (kg)")).toBeInTheDocument();
      expect(screen.getByText("Body Temperature (°C)")).toBeInTheDocument();
      expect(screen.getByText("Heart Rate (BPM)")).toBeInTheDocument();
      expect(
        screen.getByText("History of Diabetes Mellitus?"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Save Records" }),
      ).toBeInTheDocument();
    });
  });

  test("pre-fills form with existing vitals data", async () => {
    mocks.vitals.data = MOCK_VITALS;

    renderPage();

    await waitFor(() => {
      expect(screen.getByDisplayValue(MOCK_VITALS.height)).toBeInTheDocument();
      expect(screen.getByDisplayValue(MOCK_VITALS.weight)).toBeInTheDocument();
      expect(
        screen.getByDisplayValue(MOCK_VITALS.temperature),
      ).toBeInTheDocument();
    });
  });

  test("shows success toast when vitals are saved", async () => {
    const user = userEvent.setup();

    renderPage();

    await waitFor(() => {
      expect(screen.getByLabelText("Height (cm)")).toBeInTheDocument();
    });

    // Dirty the form so isDirty guard doesn't block submission, value here to be different from what is in MOCK_VITALS
    await user.type(screen.getByLabelText("Height (cm)"), "171");
    await user.click(screen.getByRole("button", { name: "Save Records" }));

    await waitFor(() => {
      const toast = screen.getByRole("status");
      expect(toast).toBeInTheDocument();
      expect(toast.textContent).toBe("Vitals saved successfully!");
    });

    // No existing vitals -> POST create
    expect(mocks.createVitals).toHaveBeenCalledWith({
      body: expect.objectContaining({ visitId: 10, height: 171 }),
    });
  });

  test("clears a previously-saved field by sending null on update", async () => {
    const user = userEvent.setup();
    mocks.vitals.data = MOCK_VITALS;

    renderPage();

    const tempInput = await screen.findByDisplayValue(MOCK_VITALS.temperature);
    await user.clear(tempInput);

    fireEvent.submit(tempInput.closest("form")!);

    // A cleared field must persist as null (explicit NULL), not be dropped.
    await waitFor(() => {
      expect(mocks.updateVitals).toHaveBeenCalledWith({
        path: { visitId: 10 },
        body: expect.objectContaining({ temperature: null }),
      });
    });
  });

  test("shows info toast when submitting without changing any field", async () => {
    const user = userEvent.setup();

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Save Records" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Save Records" }));

    await waitFor(() => {
      const toast = screen.getByRole("status");
      expect(toast).toBeInTheDocument();
      expect(toast.textContent).toBe("No form field changed!");
    });
  });

  async function typeBloodPressure(systolic: string, diastolic: string) {
    const user = userEvent.setup();
    const systolicInput = await screen.findByLabelText(
      "Systolic Blood Pressure (mmHg)",
    );
    const diastolicInput = await screen.findByLabelText(
      "Diastolic Blood Pressure (mmHg)",
    );
    if (systolic !== "") await user.type(systolicInput, systolic);
    if (diastolic !== "") await user.type(diastolicInput, diastolic);
  }

  test.each([
    ["110", "70"],
    ["110", ""],
    ["150", ""],
    ["", "100"],
    ["", ""],
  ])(
    "shows no warning symbol for normal or incomplete readings",
    async (systolic, diastolic) => {
      renderPage();
      await typeBloodPressure(systolic, diastolic);

      expect(screen.queryByText("Pre-HTN")).not.toBeInTheDocument();
      expect(screen.queryByText("HTN")).not.toBeInTheDocument();
      expect(screen.queryByText("Hypotension")).not.toBeInTheDocument();
    },
  );

  test.each([
    ["90", "70"],
    ["100", "60"],
    ["85", "55"],
  ])("shows Hypotension warning symbol", async (systolic, diastolic) => {
    renderPage();
    await typeBloodPressure(systolic, diastolic);

    expect(await screen.findByText("Hypotension")).toBeInTheDocument();
  });

  test("shows Fever warning when temperature is above 37.5", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(
      await screen.findByLabelText("Body Temperature (°C)"),
      "37.6",
    );

    expect(await screen.findByText("Fever")).toBeInTheDocument();
  });

  test.each([
    ["140", "80"],
    ["120", "90"],
    ["135", "95"],
    ["150", "80"],
  ])("shows Pre-HTN warning symbol", async (systolic, diastolic) => {
    renderPage();
    await typeBloodPressure(systolic, diastolic);

    expect(await screen.findByText("Pre-HTN")).toBeInTheDocument();
  });

  test.each([
    ["160", "80"],
    ["140", "100"],
    ["135", "110"],
  ])("shows HTN warning symbol", async (systolic, diastolic) => {
    renderPage();
    await typeBloodPressure(systolic, diastolic);

    expect(await screen.findByText("HTN")).toBeInTheDocument();
  });
  describe("low growth warning", () => {
    const LOW_MESSAGE =
      "Height and weight are both below the growth chart range. Please review these measurements.";

    async function typeHeightWeight(height: string, weight: string) {
      const user = userEvent.setup();
      await user.type(await screen.findByLabelText("Height (cm)"), height);
      await user.type(await screen.findByLabelText("Weight (kg)"), weight);
    }

    beforeEach(() => {
      // Age 6 at the visit, so the growth chart section is shown
      mocks.patient.data = {
        ...MOCK_PATIENT,
        dateOfBirth: new Date("2018-01-01"),
      };
    });

    test("warns when both height and weight are below the chart range", async () => {
      renderPage();
      await typeHeightWeight("70", "8");

      expect(await screen.findByRole("alert")).toHaveTextContent(LOW_MESSAGE);
    });

    test("does not warn when only one measurement is below range", async () => {
      renderPage();
      await typeHeightWeight("70", "12");

      expect(screen.queryByText(LOW_MESSAGE)).not.toBeInTheDocument();
    });

    test("does not warn outside the chart's age range", async () => {
      mocks.patient.data = MOCK_PATIENT;
      renderPage();
      await typeHeightWeight("70", "8");

      expect(screen.queryByText(LOW_MESSAGE)).not.toBeInTheDocument();
    });
  });
});
