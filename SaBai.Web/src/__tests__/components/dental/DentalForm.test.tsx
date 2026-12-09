import { screen, waitFor, within } from "@testing-library/react";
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
  referrals: [] as unknown[],
  createReferral: vi.fn(),
  updateReferral: vi.fn(),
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
    saBaiAPIEndpointsDentalReferralsListGetEndpointQueryOptions: () => ({
      queryKey: ["dental-referrals"],
      queryFn: () => Promise.resolve(mocks.referrals),
    }),
    saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions: () => ({
      mutationFn: (vars: unknown) => {
        mocks.createReferral(vars);
        return Promise.resolve({});
      },
    }),
    saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpointMutationOptions:
      () => ({
        mutationFn: (vars: unknown) => {
          mocks.updateReferral(vars);
          return Promise.resolve({});
        },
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
    expect(values).not.toHaveProperty("referredFor");
    expect(values).not.toHaveProperty("referralPriority");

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
    // Referrals are separate records now, not part of the consultation.
    for (const key of [
      "referredFor",
      "referralPriority",
      "referralNotes",
      "recommendedFacility",
    ]) {
      expect(body).not.toHaveProperty(key);
    }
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
    mocks.referrals = [];
    mocks.createReferral.mockClear();
    mocks.updateReferral.mockClear();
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

describe("DentalForm referrals", () => {
  const saved = {
    id: DENTAL_ID,
    visitId: VISIT_ID,
    diagnoses: [],
    updatedAt: "2026-11-02T00:00:00Z",
  };
  const referral = {
    id: "01930000-0000-7000-8000-0000000000a1",
    referredFor: "Extraction",
    referralNotes: "Broken molar",
    priority: "Early",
    recommendedFacility: "Provincial Dental Clinic",
    kind: "Dental",
  };

  beforeEach(() => {
    mocks.saved = undefined;
    mocks.referrals = [];
    mocks.createReferral.mockClear();
    mocks.updateReferral.mockClear();
  });

  it("asks how often the patient brushes per day, offering only the current options", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    const group = await screen.findByRole("radiogroup", {
      name: "Brushing frequency",
    });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual([
      "More than twice a day",
      "Twice a day",
      "Once a day",
      "Less than once a day",
      "Never",
    ]);

    await user.click(within(group).getByRole("radio", { name: "Twice a day" }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(mocks.put).toHaveBeenCalled());
    expect(mocks.put.mock.calls[0][0].body.brushingFrequency).toBe("TwiceADay");
  });

  it("gives referral notes a full-width text area", async () => {
    const user = userEvent.setup();
    mocks.saved = saved;
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );
    await user.click(
      await screen.findByRole("button", { name: "Add Referral" }),
    );
    const notes = screen.getByLabelText("Referral notes");
    expect(notes.tagName).toBe("TEXTAREA");
    expect(notes).toHaveClass("w-full");
  });

  it("asks for the consultation to be saved before a referral can be added", async () => {
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    expect(
      await screen.findByText(
        /Save this dental consultation before adding referrals/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Referral" })).toBeDisabled();
  });

  it("lists the consultation's referrals", async () => {
    mocks.saved = saved;
    mocks.referrals = [referral];
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    expect(await screen.findByText("Extraction")).toBeInTheDocument();
    expect(screen.getByText("Early")).toBeInTheDocument();
    expect(screen.getByText("Broken molar")).toBeInTheDocument();
    expect(
      screen.getByText("Recommended facility: Provincial Dental Clinic"),
    ).toBeInTheDocument();
  });

  it("adds a referral to the saved dental consultation", async () => {
    const user = userEvent.setup();
    mocks.saved = saved;
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    expect(
      await screen.findByText("No referrals for this consultation."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add Referral" }));
    // nothing can be saved until a reason is chosen
    expect(
      screen.getByRole("button", { name: "Save Referral" }),
    ).toBeDisabled();
    const reason = screen.getByRole("radiogroup", { name: "Referred for" });
    await user.click(within(reason).getByRole("radio", { name: "Perio" }));
    const priority = screen.getByRole("radiogroup", { name: "Priority" });
    await user.click(within(priority).getByRole("radio", { name: "Urgent" }));
    await user.type(
      screen.getByLabelText("Referral notes"),
      "Gum disease{Enter}",
    );
    await user.type(
      screen.getByLabelText("Recommended facility"),
      "Provincial Dental Clinic",
    );
    await user.click(screen.getByRole("button", { name: "Save Referral" }));

    await waitFor(() => expect(mocks.createReferral).toHaveBeenCalled());
    expect(mocks.createReferral.mock.calls[0][0].body).toEqual({
      dentalConsultId: DENTAL_ID,
      referredFor: "Perio",
      referralNotes: "Gum disease",
      priority: "Urgent",
      recommendedFacility: "Provincial Dental Clinic",
    });
    // Enter in a referral field must not save the dental consultation
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it("sends the typed reason for Other and leaves empty optional fields null", async () => {
    const user = userEvent.setup();
    mocks.saved = saved;
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Add Referral" }),
    );
    await user.click(screen.getByRole("radio", { name: "Other" }));
    await user.type(
      screen.getByLabelText("Referred for (other)"),
      "  Orthodontic assessment ",
    );
    await user.click(screen.getByRole("button", { name: "Save Referral" }));

    await waitFor(() => expect(mocks.createReferral).toHaveBeenCalled());
    expect(mocks.createReferral.mock.calls[0][0].body).toEqual({
      dentalConsultId: DENTAL_ID,
      referredFor: "Orthodontic assessment",
      referralNotes: null,
      priority: null,
      recommendedFacility: null,
    });
  });

  it("edits a referral, sending all four fields so cleared ones are cleared", async () => {
    const user = userEvent.setup();
    mocks.saved = saved;
    mocks.referrals = [referral];
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    await user.click(
      await screen.findByRole("button", {
        name: "Edit referral for Extraction",
      }),
    );
    expect(screen.getByLabelText("Referral notes")).toHaveValue("Broken molar");
    expect(
      within(
        screen.getByRole("radiogroup", { name: "Referred for" }),
      ).getByRole("radio", { name: "Extraction" }),
    ).toBeChecked();
    await user.clear(screen.getByLabelText("Recommended facility"));
    await user.click(
      within(screen.getByRole("radiogroup", { name: "Priority" })).getByRole(
        "radio",
        { name: "Early" },
      ),
    ); // clicking the selected chip clears it
    await user.click(screen.getByRole("button", { name: "Save Referral" }));

    await waitFor(() => expect(mocks.updateReferral).toHaveBeenCalled());
    expect(mocks.updateReferral.mock.calls[0][0]).toEqual({
      path: { id: referral.id },
      body: {
        referredFor: "Extraction",
        referralNotes: "Broken molar",
        priority: null,
        recommendedFacility: null,
      },
    });
  });

  it("shows a referral whose reason is not a preset as Other with its text", async () => {
    const user = userEvent.setup();
    mocks.saved = saved;
    mocks.referrals = [{ ...referral, referredFor: "Cleft clinic" }];
    renderWithQueryClient(
      <DentalForm visitId={VISIT_ID} patientId={PATIENT_ID} />,
    );

    await user.click(
      await screen.findByRole("button", {
        name: "Edit referral for Cleft clinic",
      }),
    );
    expect(screen.getByRole("radio", { name: "Other" })).toBeChecked();
    expect(screen.getByLabelText("Referred for (other)")).toHaveValue(
      "Cleft clinic",
    );
  });
});
