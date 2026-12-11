import { Toaster, toast } from "react-hot-toast";
import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/react";
import { PreviousConsults } from "@/components/consults/PreviousConsults";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const mocks = vi.hoisted(() => ({
  consults: [] as unknown[],
  orders: [] as unknown[],
  referrals: {} as Record<string, unknown[]>,
  createdReferrals: [] as unknown[],
  createReferralError: null as Error | null,
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["consults-by-visit"],
      queryFn: () => Promise.resolve(mocks.consults),
    }),
    saBaiAPIEndpointsOrdersListGetEndpointQueryOptions: () => ({
      queryKey: ["orders"],
      queryFn: () => Promise.resolve(mocks.orders),
    }),
    saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryOptions: ({
      path,
    }: {
      path: { consultId: string };
    }) => ({
      queryKey: ["referrals-by-consult", path.consultId],
      queryFn: () => Promise.resolve(mocks.referrals[path.consultId] ?? []),
    }),
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions: () => ({
      queryKey: ["referral-runs"],
      queryFn: () => Promise.resolve([]),
    }),
    saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions: () => ({
      mutationFn: async ({ body }: { body: unknown }) => {
        if (mocks.createReferralError) throw mocks.createReferralError;
        mocks.createdReferrals.push(body);
        return { id: "ref-new" };
      },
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
    mocks.orders = [];
    mocks.referrals = {};
    mocks.createdReferrals = [];
    mocks.createReferralError = null;
  });

  it("starts a referral from a saved consult, even a locked one", async () => {
    const user = userEvent.setup();
    mocks.consults = [consult({ id: "consult-9", isEditLocked: true })];
    renderList();

    await user.click(
      await screen.findByRole("button", { name: "Add Referral" }),
    );
    const form = await screen.findByRole("form", { name: "Add referral" });
    const type = within(form).getByLabelText(/Referred for/);
    // A referral started here is always for something.
    expect(
      within(type).queryByRole("option", { name: "Not Referred" }),
    ).not.toBeInTheDocument();

    await user.click(
      within(form).getByRole("button", { name: "Save Referral" }),
    );
    expect(
      await within(form).findByText(/Missing Referred for/),
    ).toBeInTheDocument();
    expect(mocks.createdReferrals).toHaveLength(0);

    await user.selectOptions(type, "Chronic");
    await user.type(
      within(form).getByLabelText("Referral Summary"),
      " Diabetes review ",
    );
    await user.click(
      within(form).getByRole("button", { name: "Save Referral" }),
    );

    expect(await screen.findByText("Referral submitted!")).toBeInTheDocument();
    expect(mocks.createdReferrals).toEqual([
      {
        consultId: "consult-9",
        referredFor: "Chronic",
        referralSummary: "Diabetes review",
        referralNotes: undefined,
        referralRunId: undefined,
      },
    ]);
    expect(
      screen.queryByRole("form", { name: "Add referral" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the referral form open when the referral is refused", async () => {
    const user = userEvent.setup();
    mocks.consults = [consult({})];
    mocks.createReferralError = new Error("This run is closed.");
    renderList();

    await user.click(
      await screen.findByRole("button", { name: "Add Referral" }),
    );
    const form = await screen.findByRole("form", { name: "Add referral" });
    await user.selectOptions(
      within(form).getByLabelText(/Referred for/),
      "Acute",
    );
    await user.click(
      within(form).getByRole("button", { name: "Save Referral" }),
    );

    expect(
      await screen.findByText(/could not be created|run is closed/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("form", { name: "Add referral" }),
    ).toBeInTheDocument();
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

  it("lists each consult's orders and referral, read-only", async () => {
    mocks.consults = [
      consult({ id: "consult-1" }),
      consult({ id: "consult-2", consultation: "Fever" }),
    ];
    // The orders endpoint lists every order, newest first.
    mocks.orders = [
      {
        id: "order-3",
        consultId: "consult-2",
        activeIngredientName: "Ibuprofen",
        unitOfMeasurement: "tablet",
        quantity: 6,
        status: "PENDING",
        dosageInstructions: "Once at night",
      },
      {
        id: "order-2",
        consultId: "consult-1",
        activeIngredientName: "Amoxicillin",
        unitOfMeasurement: "capsule",
        quantity: 15,
        status: "DISPENSED",
        dosageInstructions: "Three times a day",
      },
      {
        id: "order-1",
        consultId: "consult-1",
        activeIngredientName: "Paracetamol",
        unitOfMeasurement: "tablet",
        quantity: 10,
        status: "CANCELLED",
        dosageInstructions: "Twice a day",
      },
    ];
    mocks.referrals = {
      "consult-1": [
        {
          id: "ref-1",
          referredFor: "Diagnostic",
          referralState: "REQUESTED",
          referralSummary: "Chest X-ray",
          referralNotes: "Cough for 3 weeks",
        },
      ],
    };
    renderList();

    const [first, second] = await screen.findAllByRole("article");
    expect(await within(first).findByText("Paracetamol")).toBeInTheDocument();
    expect(within(first).getByText("Amoxicillin")).toBeInTheDocument();
    expect(within(first).queryByText("Ibuprofen")).not.toBeInTheDocument();
    expect(within(first).getByText(/Qty: 10 tablet/)).toHaveTextContent(
      "Qty: 10 tablet · CANCELLED",
    );
    expect(within(first).getByText("Twice a day")).toBeInTheDocument();
    expect(await within(first).findByText("Chest X-ray")).toBeInTheDocument();
    expect(within(first).getByText("Diagnostic")).toBeInTheDocument();
    expect(within(first).getByText("Cough for 3 weeks")).toBeInTheDocument();

    expect(within(second).getByText("Ibuprofen")).toBeInTheDocument();
    expect(within(second).queryByText("Referral")).not.toBeInTheDocument();
    // Read-only: no order controls beyond each consult's Edit and Add Referral buttons.
    expect(screen.getAllByRole("button")).toHaveLength(4);
  });

  it("shows no orders or referral sections for a consult without any", async () => {
    mocks.consults = [consult({})];
    renderList();

    await screen.findByText("Cough");
    expect(screen.queryByText("Orders")).not.toBeInTheDocument();
    expect(screen.queryByText("Referral")).not.toBeInTheDocument();
  });
});
