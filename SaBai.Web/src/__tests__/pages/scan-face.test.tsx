import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { assertBreadcrumbs } from "@/__tests__/utils/helper-functions";
import { Toaster, toast } from "react-hot-toast";
import ScanFacePage from "@/pages/scan-face";
import Webcam from "react-webcam";
import { VillageCodeProvider } from "@/lib/context/VillageCodeContext";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

// The page's children use the generated SDK hooks for queries/mutations and the
// raw SDK clients for the face search / photo+face enrollment calls.
type SearchMatch = {
  id: number;
  name: string;
  displayId: string;
  villageCode: string | null;
  villageColorHex: string | null;
  hasPhoto: boolean;
  similarity: number;
};

const mocks = vi.hoisted(() => ({
  villageCodes: { data: [] as unknown, loading: false },
  createPatient: vi.fn(),
  searchMatches: [] as SearchMatch[],
  search: vi.fn(),
  hasRecentVisit: vi.fn(),
  createVisit: vi.fn(),
  uploadPhoto: vi.fn(),
  enrollFace: vi.fn(),
  listFaces: vi.fn(),
  deleteFace: vi.fn(),
  patients: [] as unknown[],
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsVillageCodesListGetEndpointQueryOptions: () => ({
      queryKey: ["village-codes", { includeHidden: false }],
      queryFn: () =>
        mocks.villageCodes.loading
          ? new Promise(() => {})
          : Promise.resolve({ villageCodes: mocks.villageCodes.data }),
      initialData: mocks.villageCodes.loading
        ? undefined
        : { villageCodes: mocks.villageCodes.data },
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions: () => ({
      queryKey: ["patients-with-latest-visit"],
      queryFn: () => Promise.resolve({ patients: mocks.patients }),
    }),
    saBaiAPIEndpointsPatientsCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["patients-create"],
      mutationFn: (variables: unknown) => mocks.createPatient(variables),
    }),
  };
});

vi.mock("@sabai/sdk/clients", () => ({
  saBaiAPIEndpointsPatientsSearchByFacePostEndpoint: (...args: unknown[]) => ({
    unwrap: () => mocks.search(...args),
  }),
  saBaiAPIEndpointsVisitsHasRecentGetEndpoint: (...args: unknown[]) => ({
    unwrap: () => mocks.hasRecentVisit(...args),
  }),
  saBaiAPIEndpointsVisitsCreatePostEndpoint: (...args: unknown[]) => {
    mocks.createVisit(...args);
    return { unwrap: async () => ({}) };
  },
  saBaiAPIEndpointsPatientsPhotoPutEndpoint: (...args: unknown[]) => {
    mocks.uploadPhoto(...args);
    return { unwrap: async () => ({}) };
  },
  saBaiAPIEndpointsPatientsFacesPostEndpoint: (...args: unknown[]) => ({
    unwrap: () => mocks.enrollFace(...args),
  }),
  saBaiAPIEndpointsPatientsFacesGetEndpoint: (...args: unknown[]) => ({
    unwrap: () => mocks.listFaces(...args),
  }),
  saBaiAPIEndpointsPatientsFacesDeleteEndpoint: (...args: unknown[]) => {
    const result = Promise.resolve(mocks.deleteFace(...args));
    return Object.assign(result, { unwrap: () => result });
  },
  saBaiAPIEndpointsPatientsPhotoGetEndpoint: () => ({
    unwrap: async () => null,
  }),
}));

vi.mock("@/lib/api/patientPhoto", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api/patientPhoto")>();
  return {
    ...actual,
    dataUrlToFile: vi.fn(
      async () => new File(["x"], "capture.jpg", { type: "image/jpeg" }),
    ),
  };
});

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/router", () => ({
  useRouter: () => ({
    push: router.push,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
    query: {},
    pathname: "/scan-face",
    asPath: "/scan-face",
    isReady: true,
  }),
}));

// instead of data:image/jpeg;base64,qioweqowiejioqwjeoiqwoeojqwe...
// this is the imgSrc variable that the codebase uses after webcam capture
// test libaries can't do this because there's no live video feed, so we
// overwrite the prototype here so that imgSrc is flipped
// to an actual string to simulate picture taking
Webcam.prototype.getScreenshot = () =>
  "data:image/jpeg;base64,mock-string-data";

// jsdom has no `navigator.mediaDevices`, so the real `componentDidMount` would
// report a media error and leave the Capture button disabled. Simulate a live
// stream so the button becomes ready and capture can be exercised.
Webcam.prototype.componentDidMount = function (this: Webcam) {
  this.props.onUserMedia({} as MediaStream);
};

const VILLAGE_CODES = [
  { id: 1, name: "Village Alpha", colorHex: "", isVisible: true },
  { id: 2, name: "Village Beta", colorHex: "", isVisible: true },
];

/** A YYYY-MM-DD string (local calendar day) `days` from today. */
function dateDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function fillValidRegistrationForm(
  container: HTMLElement,
  dateOfBirth = "2000-10-10",
) {
  const user = userEvent.setup();
  await user.type(container.querySelector('input[name="name"]')!, "Valid name");
  await user.type(
    container.querySelector('input[name="identificationNumber"]')!,
    "Valid id",
  );
  await user.type(
    container.querySelector('input[name="contactNo"]')!,
    "1234567",
  );
  await user.type(
    container.querySelector('input[name="drugAllergy"]')!,
    "drug allergies",
  );
  await user.type(
    container.querySelector('input[name="dateOfBirth"]')!,
    dateOfBirth,
  );
  await user.selectOptions(
    container.querySelector('select[name="gender"]')!,
    "male",
  );
}

describe("ScanFacePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.dismissAll();
    window.localStorage.clear();

    mocks.villageCodes.data = [];
    mocks.villageCodes.loading = false;
    mocks.createPatient.mockResolvedValue({ id: 1 });
    mocks.searchMatches = [];
    mocks.search.mockImplementation(async () => ({
      matches: mocks.searchMatches,
    }));
    mocks.hasRecentVisit.mockResolvedValue({
      hasRecentVisit: false,
      existingVisitDate: null,
    });
    mocks.createVisit.mockResolvedValue(undefined);
    mocks.uploadPhoto.mockResolvedValue(undefined);
    mocks.enrollFace.mockResolvedValue({ faceId: "new-face" });
    mocks.listFaces.mockResolvedValue({ faces: [{ faceId: "old-face" }] });
    mocks.deleteFace.mockResolvedValue(undefined);
    mocks.patients = [];
  });

  afterEach(() => {
    cleanup();
  });

  it("renders page title", () => {
    renderWithQueryClient(<ScanFacePage />);
    expect(
      screen.getByRole("heading", { name: "Scan Face" }),
    ).toBeInTheDocument();
  });

  it("renders breadcrumbs", () => {
    renderWithQueryClient(<ScanFacePage />);
    assertBreadcrumbs(["Home", "Scan Face"]);
  });

  it("displays a webcam and a form in registration mode", async () => {
    const user = userEvent.setup();

    mocks.villageCodes.data = VILLAGE_CODES;

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );
    const captureButton = screen.getByRole("button", { name: "Capture" });

    await user.click(captureButton);

    await screen.findByText("Face matches");

    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    expect(container.querySelector('input[name="name"]')).toBeInTheDocument();
    expect(
      container.querySelector('input[name="identificationNumber"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('input[name="contactNo"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('input[name="drugAllergy"]'),
    ).toBeInTheDocument();

    expect(screen.getByText("Has POOR Card?")).toBeInTheDocument();
    expect(screen.getByText("Has BS2 Card?")).toBeInTheDocument();
    expect(screen.getByText("Has Sabai Card?")).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Create New Patient" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Match Instead" }),
    ).toBeInTheDocument();
  });

  it("shows no matches and an option to register when the face search finds nothing", async () => {
    const user = userEvent.setup();

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));

    expect(
      await screen.findByText("No matching patients found."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Register New Patient" }),
    ).toBeInTheDocument();
  });

  it("lists face-search matches with their photo and similarity", async () => {
    const user = userEvent.setup();

    mocks.searchMatches = [
      {
        id: 42,
        name: "Jane Doe",
        displayId: "V00042",
        villageCode: "V0",
        villageColorHex: "#123456",
        hasPhoto: false,
        similarity: 0.87,
      },
    ];

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));

    expect(await screen.findByText("Jane Doe (V00042)")).toBeInTheDocument();
    expect(screen.getByText(/87% match/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select" })).toBeInTheDocument();
  });

  it("creates a visit for the selected match when a village code is set", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;
    mocks.searchMatches = [
      {
        id: 42,
        name: "Jane Doe",
        displayId: "V00042",
        villageCode: "V0",
        villageColorHex: null,
        hasPhoto: false,
        similarity: 0.9,
      },
    ];

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await user.click(await screen.findByRole("button", { name: "Select" }));

    await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
    expect(mocks.createVisit).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { patientId: 42, villageCodeId: 1 },
      }),
    );
  });

  it("asks for confirmation before creating a visit the patient already has", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;
    mocks.searchMatches = [
      {
        id: 42,
        name: "Jane Doe",
        displayId: "V00042",
        villageCode: "V0",
        villageColorHex: null,
        hasPhoto: false,
        similarity: 0.9,
      },
    ];
    mocks.hasRecentVisit.mockResolvedValue({
      hasRecentVisit: true,
      existingVisitDate: "2026-10-28T08:00:00Z",
    });

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await user.click(await screen.findByRole("button", { name: "Select" }));

    expect(
      await screen.findByText(/A visit already exists for this patient/),
    ).toBeInTheDocument();
    expect(mocks.hasRecentVisit).toHaveBeenCalledWith(
      expect.objectContaining({ query: { patientId: 42 } }),
    );
    expect(mocks.createVisit).not.toHaveBeenCalled();

    await user.click(await screen.findByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
  });

  it("displays a loading message while locating face matches", async () => {
    const user = userEvent.setup();
    mocks.search.mockImplementation(() => new Promise(() => {}));

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));

    expect(
      await screen.findByText("Searching for matches…"),
    ).toBeInTheDocument();
  });

  it("searches for matches with the captured image", async () => {
    const user = userEvent.setup();

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));

    await waitFor(() => expect(mocks.search).toHaveBeenCalledTimes(1));
    expect(mocks.search).toHaveBeenCalledWith(
      expect.objectContaining({ body: { image: expect.any(File) } }),
    );
  });

  it("displays an error message when the face search fails", async () => {
    const user = userEvent.setup();
    mocks.search.mockRejectedValue({ status: 500 });

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));

    expect(
      await screen.findByText(
        "Face search failed. Try again or register the patient manually.",
      ),
    ).toBeInTheDocument();
  });

  it("offers Try again, Link Existing Patient and Register New Patient when the face search fails", async () => {
    const user = userEvent.setup();
    mocks.search.mockRejectedValue({ status: 500 });

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText(
      "Face search failed. Try again or register the patient manually.",
    );

    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Link Existing Patient" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Register New Patient" }),
    ).toBeInTheDocument();
  });

  it("retries the face search with the same photo from Try again", async () => {
    const user = userEvent.setup();
    mocks.search.mockRejectedValueOnce({ status: 500 });

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await user.click(await screen.findByRole("button", { name: "Try again" }));

    await waitFor(() => expect(mocks.search).toHaveBeenCalledTimes(2));
    expect(mocks.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { image: expect.any(File) } }),
    );
    expect(
      await screen.findByText("No matching patients found."),
    ).toBeInTheDocument();
  });

  it("switches to registration from the failed face search state", async () => {
    const user = userEvent.setup();
    mocks.search.mockRejectedValue({ status: 500 });

    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByRole("button", { name: "Try again" });
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("shows an error toast when patient creation fails", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;
    mocks.createPatient.mockRejectedValue({ status: 500 });

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    await fillValidRegistrationForm(container);
    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Failed to create patient. Please try again.",
    );
    expect(mocks.uploadPhoto).not.toHaveBeenCalled();
  });

  it("does not switch to captured state when the webcam returns a null screenshot", async () => {
    const user = userEvent.setup();
    const getScreenshot = Webcam.prototype.getScreenshot;
    Webcam.prototype.getScreenshot = () => null;

    try {
      renderWithQueryClient(
        <VillageCodeProvider>
          <ScanFacePage />
        </VillageCodeProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Capture" }));

      expect(
        screen.getByRole("button", { name: "Capture" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Retake Photo" }),
      ).not.toBeInTheDocument();
      expect(mocks.search).not.toHaveBeenCalled();
    } finally {
      Webcam.prototype.getScreenshot = getScreenshot;
    }
  });

  it("displays an error if a village code is not selected while creating a patient", async () => {
    const user = userEvent.setup();

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    await fillValidRegistrationForm(container);

    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Please select a village code before submitting.",
    );
    expect(mocks.createPatient).not.toHaveBeenCalled();
  });

  it("displays an error if the registration form's button is clicked while an image is not captured", async () => {
    const user = userEvent.setup();

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    await fillValidRegistrationForm(container);

    await user.click(screen.getByRole("button", { name: "Retake Photo" }));
    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Please capture a face image before submitting.",
    );
    expect(mocks.createPatient).not.toHaveBeenCalled();
  });

  it("blocks submitting a future date of birth", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    await fillValidRegistrationForm(container, dateDaysFromToday(1));
    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    expect(
      await screen.findByText("Date of Birth cannot be in the future"),
    ).toBeInTheDocument();
    expect(mocks.createPatient).not.toHaveBeenCalled();
  });

  it("stores the captured photo and enrolls a face after creating a patient", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    await fillValidRegistrationForm(container);
    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    await waitFor(() => expect(mocks.uploadPhoto).toHaveBeenCalledTimes(1));
    expect(mocks.enrollFace).toHaveBeenCalledTimes(1);
    expect(mocks.uploadPhoto).toHaveBeenCalledWith(
      expect.objectContaining({ path: { id: 1 }, body: expect.anything() }),
    );
  });

  it("displays a webcam and a capture button upon entering the page", () => {
    renderWithQueryClient(<ScanFacePage />);
    const webcam = document.getElementById("webcam");
    const captureButton = screen.getByRole("button", { name: "Capture" });

    expect(webcam).toBeInTheDocument();
    expect(captureButton).toBeInTheDocument();
  });

  it("changes the button from 'Capture' to 'Retake Photo' when button is clicked", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );
    const captureButton = screen.getByRole("button", { name: "Capture" });
    await user.click(captureButton);

    const retakeButton = await screen.findByRole("button", {
      name: "Retake Photo",
    });
    expect(retakeButton).toBeInTheDocument();
  });

  it("changes the image element to a video element when the 'Retake Photo' button is clicked", async () => {
    const user = userEvent.setup();
    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
      </VillageCodeProvider>,
    );
    const captureButton = screen.getByRole("button", { name: "Capture" });

    expect(
      container.querySelector(
        'img[src="data:image/jpeg;base64,mock-string-data"]',
      ),
    ).not.toBeInTheDocument();
    expect(document.getElementById("webcam")).toBeInTheDocument();

    await user.click(captureButton);

    await waitFor(() => {
      const capturedImg = container.querySelector(
        'img[src="data:image/jpeg;base64,mock-string-data"]',
      );
      expect(capturedImg).toBeInTheDocument();
      expect(document.getElementById("webcam")).not.toBeInTheDocument();
    });
  });

  it("disables the registration button and displays a loading message while registering patients", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;
    // A never-resolving mutation keeps react-query's `isPending` true.
    mocks.createPatient.mockImplementation(() => new Promise(() => {}));

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );

    await fillValidRegistrationForm(container);

    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    await waitFor(() => {
      const pendingButton = screen.getByRole("button", {
        name: "Creating new patient...",
      });
      expect(pendingButton).toBeDisabled();
    });
    expect(mocks.createPatient).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.anything() }),
    );
  });

  it("registers without an identification number and omits it from the request", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      "villageCodeState",
      JSON.stringify({ selectedVillageCodeId: 1 }),
    );
    mocks.villageCodes.data = VILLAGE_CODES;
    mocks.createPatient.mockImplementation(() => new Promise(() => {}));

    const { container } = renderWithQueryClient(
      <VillageCodeProvider>
        <ScanFacePage />
        <Toaster />
      </VillageCodeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByText("Face matches");
    await user.click(
      screen.getByRole("button", { name: "Register New Patient" }),
    );
    await fillValidRegistrationForm(container);
    const idInput = container.querySelector(
      'input[name="identificationNumber"]',
    )!;
    await user.clear(idInput);
    await user.type(idInput, "   ");

    await user.click(
      screen.getByRole("button", { name: "Create New Patient" }),
    );

    await waitFor(() => expect(mocks.createPatient).toHaveBeenCalled());
    const body = mocks.createPatient.mock.calls[0][0].body;
    expect(body.identificationNumber).toBeUndefined();
  });

  describe("registration remarks", () => {
    const MATCH = {
      id: 42,
      name: "Jane Doe",
      displayId: "V00042",
      villageCode: "V0",
      villageColorHex: null,
      hasPhoto: false,
      similarity: 0.9,
    };

    function setup() {
      window.localStorage.setItem(
        "villageCodeState",
        JSON.stringify({ selectedVillageCodeId: 1 }),
      );
      mocks.villageCodes.data = VILLAGE_CODES;
      return renderWithQueryClient(
        <VillageCodeProvider>
          <ScanFacePage />
          <Toaster />
        </VillageCodeProvider>,
      );
    }

    it("sends trimmed remarks when registering a new patient", async () => {
      const user = userEvent.setup();
      const { container } = setup();
      await user.click(screen.getByRole("button", { name: "Capture" }));
      await screen.findByText("Face matches");
      await user.click(
        screen.getByRole("button", { name: "Register New Patient" }),
      );
      await fillValidRegistrationForm(container);
      await user.type(
        screen.getByLabelText("Registration Remarks"),
        "  Needs follow up  ",
      );
      await user.click(
        screen.getByRole("button", { name: "Create New Patient" }),
      );

      await waitFor(() => expect(mocks.createPatient).toHaveBeenCalledTimes(1));
      expect(
        mocks.createPatient.mock.calls[0][0].body.registrationRemarks,
      ).toBe("Needs follow up");
    });

    it("omits blank remarks when registering a new patient", async () => {
      const user = userEvent.setup();
      const { container } = setup();
      await user.click(screen.getByRole("button", { name: "Capture" }));
      await screen.findByText("Face matches");
      await user.click(
        screen.getByRole("button", { name: "Register New Patient" }),
      );
      await fillValidRegistrationForm(container);
      await user.type(screen.getByLabelText("Registration Remarks"), "   ");
      await user.click(
        screen.getByRole("button", { name: "Create New Patient" }),
      );

      await waitFor(() => expect(mocks.createPatient).toHaveBeenCalledTimes(1));
      expect(mocks.createPatient.mock.calls[0][0].body).not.toHaveProperty(
        "registrationRemarks",
      );
    });

    it("blocks registration when remarks exceed 2000 characters", async () => {
      const user = userEvent.setup();
      const { container } = setup();
      await user.click(screen.getByRole("button", { name: "Capture" }));
      await screen.findByText("Face matches");
      await user.click(
        screen.getByRole("button", { name: "Register New Patient" }),
      );
      await fillValidRegistrationForm(container);
      await user.click(screen.getByLabelText("Registration Remarks"));
      await user.paste("a".repeat(2001));
      await user.click(
        screen.getByRole("button", { name: "Create New Patient" }),
      );

      expect(
        await screen.findByText(/must be at most 2000 characters/),
      ).toBeInTheDocument();
      expect(mocks.createPatient).not.toHaveBeenCalled();
    });

    it("sends trimmed remarks with a returning patient's visit and clears them", async () => {
      const user = userEvent.setup();
      mocks.searchMatches = [MATCH];
      setup();
      await user.click(screen.getByRole("button", { name: "Capture" }));
      await user.type(
        await screen.findByLabelText("Registration Remarks"),
        " Follow-up visit ",
      );
      await user.click(screen.getByRole("button", { name: "Select" }));

      await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
      expect(mocks.createVisit).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            patientId: 42,
            villageCodeId: 1,
            registrationRemarks: "Follow-up visit",
          },
        }),
      );
      await waitFor(() =>
        expect(screen.getByLabelText("Registration Remarks")).toHaveValue(""),
      );
    });

    it("keeps the remarks through the duplicate visit confirmation", async () => {
      const user = userEvent.setup();
      mocks.searchMatches = [MATCH];
      mocks.hasRecentVisit.mockResolvedValue({
        hasRecentVisit: true,
        existingVisitDate: "2026-10-28T08:00:00Z",
      });
      setup();
      await user.click(screen.getByRole("button", { name: "Capture" }));
      await user.type(
        await screen.findByLabelText("Registration Remarks"),
        "Note",
      );
      await user.click(screen.getByRole("button", { name: "Select" }));
      await user.click(await screen.findByRole("button", { name: "Confirm" }));

      await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
      expect(mocks.createVisit).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({ registrationRemarks: "Note" }),
        }),
      );
    });

    it("omits blank remarks on a returning patient's visit", async () => {
      const user = userEvent.setup();
      mocks.searchMatches = [MATCH];
      setup();
      await user.click(screen.getByRole("button", { name: "Capture" }));
      await user.type(
        await screen.findByLabelText("Registration Remarks"),
        "   ",
      );
      await user.click(screen.getByRole("button", { name: "Select" }));

      await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
      expect(mocks.createVisit.mock.calls[0][0].body).toEqual({
        patientId: 42,
        villageCodeId: 1,
      });
    });
  });

  describe("link existing patient", () => {
    const JANE = {
      id: "p-1",
      name: "Jane Doe",
      identificationNumber: "S123",
      villageCode: "V0",
      villageColorHex: null,
      displayId: "V00001",
      hasPhoto: false,
    };

    async function openLinkExisting() {
      const user = userEvent.setup();
      window.localStorage.setItem(
        "villageCodeState",
        JSON.stringify({ selectedVillageCodeId: 1 }),
      );
      mocks.villageCodes.data = VILLAGE_CODES;
      mocks.patients = [JANE];

      renderWithQueryClient(
        <VillageCodeProvider>
          <ScanFacePage />
          <Toaster />
        </VillageCodeProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Capture" }));
      await user.click(
        await screen.findByRole("button", { name: "Link Existing Patient" }),
      );
      await user.type(
        screen.getByPlaceholderText("Search by name or ID"),
        "Jane",
      );
      return user;
    }

    it("replaces the photo and face, drops the old face and opens a visit", async () => {
      const user = await openLinkExisting();

      await user.click(
        await screen.findByRole("button", { name: "Update face" }),
      );

      await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
      expect(mocks.enrollFace).toHaveBeenCalledWith(
        expect.objectContaining({ path: { id: "p-1" } }),
      );
      expect(mocks.uploadPhoto).toHaveBeenCalledWith(
        expect.objectContaining({ path: { id: "p-1" } }),
      );
      expect(mocks.deleteFace).toHaveBeenCalledWith(
        expect.objectContaining({ path: { id: "p-1", faceId: "old-face" } }),
      );
      expect(mocks.createVisit).toHaveBeenCalledWith(
        expect.objectContaining({
          body: { patientId: "p-1", villageCodeId: 1 },
        }),
      );
    });

    it("sends trimmed remarks with the visit created after the face update", async () => {
      const user = await openLinkExisting();
      await user.type(
        screen.getByLabelText("Registration Remarks"),
        "  Moved village  ",
      );
      await user.click(
        await screen.findByRole("button", { name: "Update face" }),
      );

      await waitFor(() => expect(mocks.createVisit).toHaveBeenCalledTimes(1));
      expect(mocks.createVisit).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            patientId: "p-1",
            villageCodeId: 1,
            registrationRemarks: "Moved village",
          },
        }),
      );
    });

    it("changes nothing when no face can be enrolled", async () => {
      mocks.enrollFace.mockRejectedValue({
        status: 422,
        data: { detail: "No usable face detected." },
      });
      const user = await openLinkExisting();

      await user.click(
        await screen.findByRole("button", { name: "Update face" }),
      );

      expect(
        await screen.findByText("No usable face detected."),
      ).toBeInTheDocument();
      expect(mocks.uploadPhoto).not.toHaveBeenCalled();
      expect(mocks.deleteFace).not.toHaveBeenCalled();
      expect(mocks.createVisit).not.toHaveBeenCalled();
    });
  });
});
