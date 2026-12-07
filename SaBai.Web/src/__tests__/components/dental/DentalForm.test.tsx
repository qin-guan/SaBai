import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  DentalForm,
  toFormValues,
  toRequest,
} from "@/components/dental/DentalForm";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const VISIT_ID = "01930000-0000-7000-8000-000000000007";
const PATIENT_ID = "01930000-0000-7000-8000-000000000009";
const FILE_ID = "01930000-0000-7000-8000-0000000000f1";
const DENTAL_ID = "01930000-0000-7000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  saved: undefined as unknown,
  put: vi.fn(),
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsDentalGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["dental"],
      queryFn: () =>
        mocks.saved
          ? Promise.resolve(mocks.saved)
          : Promise.reject(new Error("not found")),
    }),
    saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions: () => ({
      queryKey: ["dental-attachments"],
      queryFn: () => Promise.resolve([]),
    }),
    saBaiAPIEndpointsDentalUpsertByVisitPutEndpointMutationOptions: () => ({
      mutationFn: (vars: unknown) => {
        mocks.put(vars);
        return Promise.resolve({
          id: DENTAL_ID,
          visitId: VISIT_ID,
          diagnoses: [],
        });
      },
    }),
  };
});

describe("dental form mapping", () => {
  it("round-trips answers between the API and the form", () => {
    const values = toFormValues({
      id: DENTAL_ID,
      visitId: VISIT_ID,
      toothache: false,
      previousDentalVisit: "Unknown",
      caries: "NonCavitated",
      diagnoses: ["Caries"],
      fluorideDone: true,
      fluorideDate: "2026-11-02",
      updatedAt: "2026-11-02T00:00:00Z",
    });

    expect(values.toothache).toBe("no");
    expect(values.caries).toBe("NonCavitated");
    expect(values.fluorideDone).toBe("done");
    expect(values.sealantDone).toBe("");

    const body = toRequest({
      ...values,
      chiefComplaint: "  Pain ",
      diagnoses: [{ value: "Caries" }, { value: "  " }],
    });
    expect(body.toothache).toBe(false);
    expect(body.bleedingGums).toBeNull();
    expect(body.previousDentalVisit).toBe("Unknown");
    expect(body.chiefComplaint).toBe("Pain");
    expect(body.fluorideDone).toBe(true);
    expect(body.fluorideDate).toBe("2026-11-02");
    expect(body.plaque).toBeNull();
    expect(body.diagnoses).toEqual(["Caries"]);
  });
});

describe("dental mouth photo mapping", () => {
  const base = {
    id: DENTAL_ID,
    visitId: VISIT_ID,
    diagnoses: [],
    updatedAt: "2026-11-02T00:00:00Z",
  };

  it("keeps the saved photo when the form is saved again", () => {
    const values = toFormValues({ ...base, imageFileId: FILE_ID });
    expect(values.imageFileId).toBe(FILE_ID);
    expect(toRequest(values).imageFileId).toBe(FILE_ID);
  });

  it("sends null when there is no photo", () => {
    const values = toFormValues(base);
    expect(values.imageFileId).toBe("");
    expect(toRequest(values).imageFileId).toBeNull();
  });
});

describe("DentalForm", () => {
  beforeEach(() => {
    mocks.saved = undefined;
    mocks.put.mockClear();
  });

  it("renders every clinical examination question with its options", async () => {
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    const caries = await screen.findByLabelText("Caries");
    expect(
      Array.from((caries as HTMLSelectElement).options).map((o) => o.text),
    ).toEqual(["Select...", "None", "Non-cavitated", "Cavitated"]);
    expect(
      Array.from(
        (screen.getByLabelText("Lymphadenopathy") as HTMLSelectElement).options,
      ).map((o) => o.text),
    ).toEqual(["Select...", "Yes", "No", "Not assessed"]);
    for (const label of [
      "Facial symmetry",
      "Facial swelling",
      "Mouth opening",
      "Oral hygiene",
      "Plaque",
      "Calculus",
      "Gingival condition",
      "Missing teeth",
      "Fractured teeth",
      "Mucosal lesions",
      "Malocclusion",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it("saves the selected answers for the visit", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    const toothache = await screen.findByRole("radiogroup", {
      name: "Toothache",
    });
    await user.click(
      Array.from(toothache.querySelectorAll("button")).find(
        (b) => b.textContent === "Yes",
      )!,
    );
    await user.selectOptions(screen.getByLabelText("Plaque"), "Heavy");
    await user.click(screen.getByRole("button", { name: "Add Diagnosis +" }));
    await user.type(screen.getByLabelText("Diagnosis 1"), "Gingivitis");
    await user.click(
      screen.getByRole("button", { name: /Save Dental Consultation/ }),
    );

    await waitFor(() => expect(mocks.put).toHaveBeenCalled());
    const { path, body } = mocks.put.mock.calls[0][0];
    expect(path).toEqual({ visitId: VISIT_ID });
    expect(body.toothache).toBe(true);
    expect(body.plaque).toBe("Heavy");
    expect(body.diagnoses).toEqual(["Gingivitis"]);
  });

  it("shows the saved mouth photo and sends its id on save", async () => {
    const user = userEvent.setup();
    mocks.saved = {
      id: DENTAL_ID,
      visitId: VISIT_ID,
      diagnoses: [],
      imageFileId: FILE_ID,
      updatedAt: "2026-11-02T00:00:00Z",
    };
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    expect(await screen.findByAltText("Patient's mouth")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Retake Photo/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Upload Image/ }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Save Dental Consultation/ }),
    );

    await waitFor(() => expect(mocks.put).toHaveBeenCalled());
    expect(mocks.put.mock.calls[0][0].body.imageFileId).toBe(FILE_ID);
  });

  it("asks for the consultation to be saved before attachments can be added", async () => {
    // Given - a visit with no dental consultation yet
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    // Then - the attachments card says to save first and upload is off
    expect(
      await screen.findByText(/Save the dental consultation first/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload Attachment" }),
    ).toBeDisabled();
  });

  it("enables attachments once the consultation is saved", async () => {
    // Given - a saved dental consultation
    mocks.saved = {
      id: DENTAL_ID,
      visitId: VISIT_ID,
      diagnoses: [],
      updatedAt: "2026-11-02T00:00:00Z",
    };
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    // Then - the upload button is on and there is no save-first notice
    expect(
      await screen.findByText("No attachments for this consultation."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload Attachment" }),
    ).toBeEnabled();
    expect(
      screen.queryByText(/Save the dental consultation first/),
    ).not.toBeInTheDocument();
  });
});
