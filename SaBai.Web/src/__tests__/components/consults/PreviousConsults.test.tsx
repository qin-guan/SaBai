import { Toaster, toast } from "react-hot-toast";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { PreviousConsults } from "@/components/consults/PreviousConsults";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const mocks = vi.hoisted(() => ({ consults: [] as unknown[] }));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["consults-by-visit"],
      queryFn: () => Promise.resolve(mocks.consults),
    }),
  };
});

const consult = (overrides: Record<string, unknown>) => ({
  id: "consult-1",
  visitId: "visit-1",
  // Recent by the browser's clock; only the API's flag may decide the lock.
  date: new Date().toISOString(),
  pastMedicalHistory: null,
  consultation: "Cough",
  treatmentPlan: null,
  referredFor: null,
  referralSummary: null,
  referralNotes: null,
  remarks: null,
  diagnoses: [],
  isEditLocked: false,
  ...overrides,
});

function renderList(onEdit = vi.fn()) {
  renderWithQueryClient(
    <>
      <Toaster />
      <PreviousConsults visitId="visit-1" onEdit={onEdit} />
    </>,
  );
  return onEdit;
}

describe("PreviousConsults", () => {
  beforeEach(() => {
    toast.remove();
  });

  it("lets an unlocked consult be edited", async () => {
    const user = userEvent.setup();
    mocks.consults = [consult({})];
    const onEdit = renderList();

    const edit = await screen.findByRole("button", { name: "Edit" });
    expect(edit).toHaveAttribute("aria-disabled", "false");
    await user.click(edit);

    expect(onEdit).toHaveBeenCalledWith(mocks.consults[0]);
  });

  it("locks a consult the API reports as locked, however recent its date", async () => {
    const user = userEvent.setup();
    mocks.consults = [consult({ isEditLocked: true })];
    const onEdit = renderList();

    const edit = await screen.findByRole("button", { name: "Edit" });
    expect(edit).toHaveAttribute("aria-disabled", "true");
    await user.click(edit);

    expect(onEdit).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/can no longer be edited/),
    ).toBeInTheDocument();
  });

  it("leaves an old consult editable while the API says it is not locked", async () => {
    mocks.consults = [
      consult({ date: "2020-01-01T00:00:00Z", isEditLocked: false }),
    ];
    renderList();

    expect(await screen.findByRole("button", { name: "Edit" })).toHaveAttribute(
      "aria-disabled",
      "false",
    );
  });

  it("shows the referral type, summary and notes of a referred consult", async () => {
    mocks.consults = [
      consult({
        referredFor: "Diagnostic",
        referralSummary: "Chest X-ray",
        referralNotes: "Cough for 3 weeks",
      }),
    ];
    renderList();

    expect(await screen.findByText("Chest X-ray")).toBeInTheDocument();
    expect(screen.getByText("Diagnostic")).toBeInTheDocument();
    expect(screen.getByText("Cough for 3 weeks")).toBeInTheDocument();
  });

  it("shows no referral fields when the consult was not referred", async () => {
    mocks.consults = [consult({ referredFor: "Not Referred" })];
    renderList();

    await screen.findByText("Cough");
    expect(screen.queryByText("Referral Summary")).not.toBeInTheDocument();
  });
});
