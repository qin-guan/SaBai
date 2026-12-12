import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Toaster } from "react-hot-toast";
import type { SaBaiAPIEndpointsPatientsGetResponse } from "@sabai/sdk/types";
import EditPatientForm from "@/components/patient/EditPatientForm";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const mocks = vi.hoisted(() => ({ patch: vi.fn() }));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions: () => ({
      mutationFn: (vars: unknown) => mocks.patch(vars),
    }),
  };
});

vi.mock("@/components/interactive/inputs/WebcamInput", () => ({
  WebcamInput: () => null,
}));

function dobYearsAgo(years: number) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  d.setDate(d.getDate() - 7);
  return d.toISOString().slice(0, 10);
}

const adult = {
  id: "a0000000-0000-4000-8000-000000000001",
  name: "John",
  identificationNumber: "00123456",
  contactNo: "088234567",
  gender: "male",
  dateOfBirth: "1985-03-15T00:00:00Z",
  drugAllergy: "None",
  hasPoorCard: false,
  hasBS2Card: false,
  hasSabaiCard: false,
  hasPhoto: false,
  registrationRemarks: "Arrived with guardian",
  scoliosis: null,
  pallor: null,
  voiceChange: null,
  voiceChangeAge: null,
  pubarche: null,
  pubarcheAge: null,
  menarche: null,
  menarcheAge: null,
  thelarche: null,
  thelarcheAge: null,
} as unknown as SaBaiAPIEndpointsPatientsGetResponse;

const boy = {
  ...adult,
  name: "Child",
  dateOfBirth: `${dobYearsAgo(10)}T00:00:00Z`,
  registrationRemarks: "School screening",
  scoliosis: "abnormal",
  pallor: true,
  voiceChange: true,
  voiceChangeAge: 9,
  pubarche: false,
} as SaBaiAPIEndpointsPatientsGetResponse;

const PALLOR = /^Pallor/;
const save = () => screen.getByRole("button", { name: "Save Changes" });
const render = (patient: SaBaiAPIEndpointsPatientsGetResponse) =>
  renderWithQueryClient(
    <>
      <EditPatientForm patient={patient} />
      <Toaster />
    </>,
  );
const sentBody = () => mocks.patch.mock.calls[0][0].body;

describe("EditPatientForm registration fields", () => {
  beforeEach(() => {
    mocks.patch.mockReset();
    mocks.patch.mockResolvedValue({});
  });

  it("requires correcting a legacy nonnumeric ID without rewriting it on open", async () => {
    const user = userEvent.setup();
    render({ ...adult, identificationNumber: "NA" });
    const input = screen.getByLabelText("Identification Number");
    expect(input).toHaveValue("NA");
    await user.click(save());
    expect(await screen.findByText(/Use numbers only/)).toBeInTheDocument();
    expect(mocks.patch).not.toHaveBeenCalled();
    await user.clear(input);
    await user.click(save());
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    expect(sentBody().identificationNumber).toBe("");
  });

  it("prefills registration remarks and sends nothing for them when unchanged", async () => {
    const user = userEvent.setup();
    render(adult);
    expect(screen.getByLabelText(/Registration Remarks/)).toHaveValue(
      "Arrived with guardian",
    );

    await user.click(save());

    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    // A patient without a visit answers 409 to any registration field.
    expect(sentBody()).not.toHaveProperty("registrationRemarks");
    expect(sentBody()).toMatchObject({ name: "John", contactNo: "088234567" });
  });

  it("sends changed remarks, and blank to clear them", async () => {
    const user = userEvent.setup();
    render(adult);
    const remarks = screen.getByLabelText(/Registration Remarks/);
    await user.clear(remarks);
    await user.type(remarks, "  Updated note ");
    await user.click(save());
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(sentBody().registrationRemarks).toBe("Updated note");

    await user.clear(remarks);
    await user.click(save());
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2));
    expect(mocks.patch.mock.calls[1][0].body.registrationRemarks).toBe("");
  });

  it("hides child vitals for an adult", () => {
    render(adult);
    expect(screen.queryByLabelText(/^Scoliosis/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: PALLOR })).toBeNull();
  });

  it("shows scoliosis, pallor and the boy's puberty milestones at 18 or under", () => {
    render(boy);
    expect(screen.getByLabelText(/^Scoliosis/)).toHaveValue("abnormal");
    expect(
      within(screen.getByRole("radiogroup", { name: PALLOR })).getByRole(
        "radio",
        { name: "Yes" },
      ),
    ).toBeChecked();
    expect(
      screen.getByRole("radiogroup", { name: /^Voice Change/ }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Voice Change Age/)).toHaveValue(9);
    expect(
      screen.getByRole("radiogroup", { name: /^Pubarche/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: /^Menarche/ })).toBeNull();
  });

  it("sends only the child vitals that changed", async () => {
    const user = userEvent.setup();
    render(boy);
    await user.click(
      within(screen.getByRole("radiogroup", { name: PALLOR })).getByRole(
        "radio",
        { name: "No" },
      ),
    );
    await user.click(save());

    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    expect(sentBody().pallor).toBe(false);
    for (const key of [
      "registrationRemarks",
      "scoliosis",
      "voiceChange",
      "voiceChangeAge",
      "pubarche",
      "menarche",
    ]) {
      expect(sentBody()).not.toHaveProperty(key);
    }
  });

  it("sends a milestone with its age as a unit, and null age when it becomes No", async () => {
    const user = userEvent.setup();
    render(boy);
    const age = screen.getByLabelText(/Voice Change Age/);
    await user.clear(age);
    await user.type(age, "11");
    await user.click(save());
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(sentBody()).toMatchObject({ voiceChange: true, voiceChangeAge: 11 });

    await user.click(
      within(
        screen.getByRole("radiogroup", { name: /^Voice Change/ }),
      ).getByRole("radio", { name: "No" }),
    );
    expect(screen.queryByLabelText(/Voice Change Age/)).not.toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(2));
    expect(mocks.patch.mock.calls[1][0].body).toMatchObject({
      voiceChange: false,
      voiceChangeAge: null,
    });
  });

  it("offers a girl's milestones and never sends the other gender's", async () => {
    const user = userEvent.setup();
    render({
      ...boy,
      gender: "female",
      voiceChange: null,
      voiceChangeAge: null,
      pubarche: null,
    });
    expect(
      screen.getByRole("radiogroup", { name: /^Menarche/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("radiogroup", { name: /^Voice Change/ }),
    ).toBeNull();

    await user.click(
      within(screen.getByRole("radiogroup", { name: /^Menarche/ })).getByRole(
        "radio",
        { name: "Yes" },
      ),
    );
    await user.type(screen.getByLabelText(/Menarche Age/), "12");
    await user.click(save());

    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    expect(sentBody()).toMatchObject({ menarche: true, menarcheAge: 12 });
    expect(sentBody()).not.toHaveProperty("voiceChange");
    expect(sentBody()).not.toHaveProperty("pubarche");
  });

  it("drops child vitals when the date of birth makes the patient an adult", async () => {
    const user = userEvent.setup();
    render(boy);
    await user.click(
      within(screen.getByRole("radiogroup", { name: PALLOR })).getByRole(
        "radio",
        { name: "No" },
      ),
    );
    const dob = screen.getByLabelText(/Date of Birth/);
    await user.clear(dob);
    await user.type(dob, "1990-01-01");

    expect(screen.queryByLabelText(/^Scoliosis/)).not.toBeInTheDocument();
    await user.click(save());

    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    expect(sentBody()).not.toHaveProperty("pallor");
    expect(sentBody().dateOfBirth).toBe("1990-01-01T00:00:00.000Z");
  });

  it("shows the API's message when the patient has no visit (409)", async () => {
    const user = userEvent.setup();
    mocks.patch.mockRejectedValue({
      status: 409,
      data: { detail: "The patient has no visit to record registration on." },
    });
    render(adult);
    const remarks = screen.getByLabelText(/Registration Remarks/);
    await user.clear(remarks);
    await user.type(remarks, "New");
    await user.click(save());

    expect(
      await screen.findByText(
        "The patient has no visit to record registration on.",
      ),
    ).toBeInTheDocument();
  });
});
