import { ConsultForm } from "@/components/consults/ConsultForm";
import { Toaster, toast } from "react-hot-toast";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

// The component now uses the generated SDK mutation factory. Override only the
// factory it consumes and keep the pure query-key helpers from the real module.
const mocks = vi.hoisted(() => ({
  createConsult: vi.fn(),
  createOrder: vi.fn(),
  updateConsult: vi.fn(),
  createReferral: vi.fn(),
  runs: [
    {
      id: "run-open",
      date: "2999-01-01",
      time: "09:00:00",
      isAcceptingNewReferrals: true,
      referralCount: 0,
    },
    {
      id: "run-closed",
      date: "2999-01-01",
      time: "13:00:00",
      isAcceptingNewReferrals: false,
      referralCount: 3,
    },
  ],
  availability: [
    {
      ingredientId: "ing-para",
      ingredientName: "Paracetamol",
      unitOfMeasurement: "tablet",
      availableQuantity: 20,
    },
    {
      ingredientId: "ing-salb",
      ingredientName: "Salbutamol",
      unitOfMeasurement: "puff",
      availableQuantity: 0,
    },
  ],
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsConsultsCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["consults-create"],
      mutationFn: (variables: unknown) => mocks.createConsult(variables),
    }),
    saBaiAPIEndpointsConsultsUpdatePatchEndpointMutationOptions: () => ({
      mutationKey: ["consults-update"],
      mutationFn: (variables: unknown) => mocks.updateConsult(variables),
    }),
    saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["referrals-create"],
      mutationFn: (variables: unknown) => mocks.createReferral(variables),
    }),
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions: () => ({
      queryKey: ["referral-runs"],
      queryFn: () => Promise.resolve(mocks.runs),
    }),
    saBaiAPIEndpointsOrdersCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["orders-create"],
      mutationFn: (variables: unknown) => mocks.createOrder(variables),
    }),
    saBaiAPIEndpointsMedicationStockByIngredientGetEndpointQueryOptions:
      () => ({
        queryKey: ["by-ingredient"],
        queryFn: () => Promise.resolve(mocks.availability),
      }),
  };
});

const VISIT_ID = "01930000-0000-7000-8000-000000000010";

function renderForm() {
  return renderWithQueryClient(
    <>
      <Toaster />
      <ConsultForm visitId={VISIT_ID} />
    </>,
  );
}

/** Fills the two required text fields and the single diagnosis with valid values. */
async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Past Medical History/), "No history");
  await user.type(screen.getByLabelText(/Consultation/), "Patient is well");
  await user.selectOptions(
    screen.getByRole("combobox", { name: /Category/ }),
    "Cardiovascular",
  );
  await user.type(screen.getByLabelText(/Details/), "Hypertension");
}

describe("ConsultForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.remove();

    mocks.createConsult.mockResolvedValue({ id: "consult-1" });
    mocks.createOrder.mockResolvedValue({ id: "order-1" });
    mocks.createReferral.mockResolvedValue({ id: "referral-1" });
  });

  /** Opens the order modal and stages an order through it. */
  async function stageOrder(
    user: ReturnType<typeof userEvent.setup>,
    medicine: RegExp,
    quantity: string,
    dosage: string,
  ) {
    await user.click(screen.getByRole("button", { name: "Add Order" }));
    const select = await screen.findByLabelText(/Medicine/);
    const option = within(select).getByText(medicine);
    await user.selectOptions(select, option);
    await user.type(screen.getByLabelText(/Quantity to Order/), quantity);
    await user.type(screen.getByLabelText(/Dosage Instructions/), dosage);
    await user.click(screen.getByRole("button", { name: "Save Order" }));
  }

  test("lists every ingredient with what is available and disables the out-of-stock ones", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("button", { name: "Add Order" }));
    const select = await screen.findByLabelText(/Medicine/);

    expect(
      within(select).getByRole("option", {
        name: "Paracetamol (tablet) (Qty: 20)",
      }),
    ).toBeEnabled();
    expect(
      within(select).getByRole("option", {
        name: "Salbutamol (puff) — out of stock",
      }),
    ).toBeDisabled();
  });

  test("refuses a quantity above what is available, counting staged orders", async () => {
    const user = userEvent.setup();
    renderForm();

    await stageOrder(user, /^Paracetamol/, "15", "1 tablet");
    expect(screen.getByText("Quantity: 15 tablet")).toBeInTheDocument();

    await stageOrder(
      user,
      /^Paracetamol \(tablet\) \(Qty: 5\)$/,
      "6",
      "1 tablet",
    );
    expect(
      await screen.findByText("Only 5 tablet available."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Quantity: 6 tablet")).not.toBeInTheDocument();
  });

  test("places staged orders against the saved consult", async () => {
    const user = userEvent.setup();
    renderForm();

    await stageOrder(user, /^Paracetamol/, "10", "2 tablets daily");
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save Consult" }));

    await waitFor(() => expect(mocks.createOrder).toHaveBeenCalledTimes(1));
    expect(mocks.createOrder).toHaveBeenCalledWith({
      body: {
        consultId: "consult-1",
        medicationActiveIngredientId: "ing-para",
        quantity: 10,
        dosageInstructions: "2 tablets daily",
      },
    });
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "Consult has been saved successfully!",
      ),
    );
  });

  test("keeps the consult and names an order the server could not fill", async () => {
    const user = userEvent.setup();
    mocks.createOrder.mockRejectedValue(
      Object.assign(new Error("Conflict"), {
        status: 409,
        data: { detail: "Insufficient stock: 4 of 10 available." },
      }),
    );
    renderForm();

    await stageOrder(user, /^Paracetamol/, "10", "2 tablets daily");
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save Consult" }));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "Consult saved, but 1 order(s) could not be filled: Paracetamol (Insufficient stock: 4 of 10 available.). Please re-order from the pharmacy.",
      ),
    );
    expect(mocks.createConsult).toHaveBeenCalledTimes(1);
  });

  test("renders all fields and the save button", () => {
    renderForm();

    expect(screen.getByLabelText(/Past Medical History/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Consultation/)).toBeInTheDocument();
    expect(screen.getByText("Diagnosis 1")).toBeInTheDocument();
    expect(screen.getByLabelText(/Plan/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Remarks/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Consult" }),
    ).toBeInTheDocument();
  });

  test("blocks submit and shows an error toast when required fields are empty", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("button", { name: "Save Consult" }));

    await waitFor(() => {
      const status = screen.getByRole("status");
      expect(status.textContent).toBe(
        "Please fill in all required fields before saving.",
      );
    });
    expect(mocks.createConsult).not.toHaveBeenCalled();
  });

  test("submits the mapped payload when the form fields are valid", async () => {
    const user = userEvent.setup();
    renderForm();

    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save Consult" }));

    await waitFor(() => expect(mocks.createConsult).toHaveBeenCalledTimes(1));

    // react-query invokes the mutation function with the variables object.
    expect(mocks.createConsult).toHaveBeenCalledWith({
      body: expect.objectContaining({
        visitId: VISIT_ID,
        pastMedicalHistory: "No history",
        consultation: "Patient is well",
        // blank optional fields collapse to undefined
        treatmentPlan: undefined,
        remarks: undefined,
        diagnoses: [{ details: "Hypertension", category: "Cardiovascular" }],
      }),
    });
  });

  test("does not allow submit when diagnosis fields are empty", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(
      screen.getByLabelText(/Past Medical History/),
      "No history",
    );
    await user.type(screen.getByLabelText(/Consultation/), "Patient is well");

    await user.click(screen.getByRole("button", { name: "Save Consult" }));

    await waitFor(() => {
      const status = screen.getByRole("status");
      expect(status.textContent).toBe(
        "Please fill in all required fields before saving.",
      );
    });
    expect(mocks.createConsult).not.toHaveBeenCalled();
  });

  test("adds and removes diagnosis fields", async () => {
    const user = userEvent.setup();
    renderForm();

    // only one diagnosis: Remove button is hidden
    expect(
      screen.queryByRole("button", { name: "Remove" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add Diagnosis" }));
    expect(screen.getByText("Diagnosis 2")).toBeInTheDocument();

    // with two, both Remove buttons are visible; removing one hides the button again
    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    expect(removeButtons).toHaveLength(2);
    await user.click(removeButtons[0]);

    expect(screen.queryByText("Diagnosis 2")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove" }),
    ).not.toBeInTheDocument();
  });

  test("shows the save button in a loading state while pending", async () => {
    const user = userEvent.setup();
    // A never-resolving mutation keeps react-query's `isPending` true.
    mocks.createConsult.mockImplementation(() => new Promise(() => {}));

    renderForm();

    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save Consult" }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Save Consult" }),
      ).toBeDisabled();
    });
  });

  describe("referral", () => {
    async function chooseReferral(user: ReturnType<typeof userEvent.setup>) {
      await user.selectOptions(
        screen.getByRole("combobox", { name: "Referred for" }),
        "Diagnostic",
      );
    }

    test("shows the summary, notes and run picker only once a referral type is chosen", async () => {
      const user = userEvent.setup();
      renderForm();

      expect(
        screen.getByRole("combobox", { name: "Referred for" }),
      ).toHaveValue("Not Referred");
      expect(
        screen.queryByLabelText("Referral Summary"),
      ).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Bus Run")).not.toBeInTheDocument();

      await chooseReferral(user);

      expect(screen.getByLabelText("Referral Summary")).toHaveAttribute(
        "maxlength",
        "255",
      );
      expect(screen.getByLabelText("Referral Notes")).toBeInTheDocument();
      expect(screen.getByLabelText("Bus Run")).toHaveValue("none");
    });

    test("lists only runs accepting new referrals as choosable", async () => {
      const user = userEvent.setup();
      renderForm();
      await chooseReferral(user);

      const picker = screen.getByLabelText("Bus Run");
      expect(
        await within(picker).findByRole("option", {
          name: "Tue 1 Jan 2999 · 9:00 AM",
        }),
      ).toBeEnabled();
      expect(
        within(picker).getByRole("option", {
          name: "Tue 1 Jan 2999 · 1:00 PM (closed)",
        }),
      ).toBeDisabled();
      expect(
        within(picker).getByRole("option", { name: "Not scheduled" }),
      ).toBeEnabled();
    });

    test("saves the consult with the summary, then opens the referral on the chosen run", async () => {
      const user = userEvent.setup();
      renderForm();

      await fillValidForm(user);
      await chooseReferral(user);
      await user.type(screen.getByLabelText("Referral Summary"), "Chest X-ray");
      await user.type(screen.getByLabelText("Referral Notes"), "Cough");
      const picker = screen.getByLabelText("Bus Run");
      await within(picker).findByRole("option", {
        name: "Tue 1 Jan 2999 · 9:00 AM",
      });
      await user.selectOptions(picker, "run-open");
      await user.click(screen.getByRole("button", { name: "Save Consult" }));

      await waitFor(() =>
        expect(mocks.createReferral).toHaveBeenCalledTimes(1),
      );
      expect(mocks.createConsult.mock.calls[0][0].body).toMatchObject({
        referredFor: "Diagnostic",
        referralSummary: "Chest X-ray",
        referralNotes: "Cough",
      });
      expect(mocks.createReferral).toHaveBeenCalledWith({
        body: {
          consultId: "consult-1",
          referredFor: "Diagnostic",
          referralSummary: "Chest X-ray",
          referralNotes: "Cough",
          referralRunId: "run-open",
        },
      });
      expect(
        await screen.findByText("Referral submitted!"),
      ).toBeInTheDocument();
    });

    test("an unscheduled referral is sent without a run", async () => {
      const user = userEvent.setup();
      renderForm();

      await fillValidForm(user);
      await chooseReferral(user);
      await user.click(screen.getByRole("button", { name: "Save Consult" }));

      await waitFor(() =>
        expect(mocks.createReferral).toHaveBeenCalledTimes(1),
      );
      expect(
        mocks.createReferral.mock.calls[0][0].body.referralRunId,
      ).toBeUndefined();
    });

    test("no referral is opened when the consult is not referred", async () => {
      const user = userEvent.setup();
      renderForm();

      await fillValidForm(user);
      await user.click(screen.getByRole("button", { name: "Save Consult" }));

      await waitFor(() => expect(mocks.createConsult).toHaveBeenCalledTimes(1));
      expect(mocks.createReferral).not.toHaveBeenCalled();
    });

    test("keeps the consult and shows the API's message when the referral fails", async () => {
      const user = userEvent.setup();
      mocks.createReferral.mockRejectedValue({
        status: 409,
        data: { detail: "This referral run is not accepting new referrals." },
      });
      renderForm();

      await fillValidForm(user);
      await chooseReferral(user);
      await user.click(screen.getByRole("button", { name: "Save Consult" }));

      expect(
        await screen.findByText(
          "Consult saved, but the referral could not be created: This referral run is not accepting new referrals.. Add it again with Add Referral on the consult below.",
        ),
      ).toBeInTheDocument();
      expect(mocks.createConsult).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Referral submitted!")).not.toBeInTheDocument();
    });

    test("still places orders after the referral", async () => {
      const user = userEvent.setup();
      renderForm();

      await stageOrder(user, /^Paracetamol/, "10", "2 tablets daily");
      await fillValidForm(user);
      await chooseReferral(user);
      await user.click(screen.getByRole("button", { name: "Save Consult" }));

      await waitFor(() => expect(mocks.createOrder).toHaveBeenCalledTimes(1));
      expect(mocks.createReferral).toHaveBeenCalledTimes(1);
    });
  });

  describe("editing", () => {
    const consult = {
      id: "consult-1",
      visitId: VISIT_ID,
      date: new Date().toISOString(),
      pastMedicalHistory: "Old history",
      consultation: "Old consult",
      treatmentPlan: null,
      remarks: null,
      diagnoses: [
        {
          id: "d1",
          consultId: "consult-1",
          details: "Asthma",
          category: "Respiratory",
        },
      ],
    } as unknown as React.ComponentProps<typeof ConsultForm>["editingConsult"];

    function renderEdit(onCancelEdit = vi.fn()) {
      renderWithQueryClient(
        <>
          <Toaster />
          <ConsultForm
            visitId={VISIT_ID}
            editingConsult={consult}
            onCancelEdit={onCancelEdit}
          />
        </>,
      );
      return onCancelEdit;
    }

    test("a consult that was not referred shows no referral block", () => {
      renderEdit();

      expect(screen.queryByText("Referral")).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("Referral Summary"),
      ).not.toBeInTheDocument();
    });

    test("a referred consult shows its summary and notes, and saves them", async () => {
      const user = userEvent.setup();
      mocks.updateConsult.mockResolvedValue({});
      const referred = {
        ...consult,
        referredFor: "Diagnostic",
        referralSummary: "Chest X-ray",
        referralNotes: "Cough",
      } as unknown as React.ComponentProps<
        typeof ConsultForm
      >["editingConsult"];
      renderWithQueryClient(
        <>
          <Toaster />
          <ConsultForm visitId={VISIT_ID} editingConsult={referred} />
        </>,
      );

      expect(screen.getByText("Referred for: Diagnostic")).toBeInTheDocument();
      expect(screen.getByLabelText("Referral Summary")).toHaveValue(
        "Chest X-ray",
      );
      expect(screen.getByLabelText("Referral Notes")).toHaveValue("Cough");
      // the run is scheduled from the referral, not from the consult
      expect(screen.queryByLabelText("Bus Run")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("combobox", { name: "Referred for" }),
      ).not.toBeInTheDocument();

      await user.clear(screen.getByLabelText("Referral Summary"));
      await user.type(screen.getByLabelText("Referral Summary"), "CT scan");
      await user.click(screen.getByRole("button", { name: "Save Changes" }));

      await waitFor(() => expect(mocks.updateConsult).toHaveBeenCalledTimes(1));
      const { body } = mocks.updateConsult.mock.calls[0][0];
      expect(body).toMatchObject({
        referralSummary: "CT scan",
        referralNotes: "Cough",
      });
      expect(body).not.toHaveProperty("referredFor");
      expect(mocks.createReferral).not.toHaveBeenCalled();
    });

    test("prefills the text and diagnoses, hides orders", () => {
      renderEdit();

      expect(screen.getByLabelText(/Past Medical History/)).toHaveValue(
        "Old history",
      );
      expect(screen.getByLabelText(/Details/)).toHaveValue("Asthma");
      expect(screen.getByRole("combobox", { name: /Category/ })).toHaveValue(
        "Respiratory",
      );
      expect(
        screen.queryByText(/Diagnoses cannot be changed/),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Add Order" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Add Diagnosis" }),
      ).toBeInTheDocument();
    });

    test("saves through the update endpoint, keeping the diagnosis id", async () => {
      const user = userEvent.setup();
      mocks.updateConsult.mockResolvedValue({});
      const onCancelEdit = renderEdit();

      await user.type(screen.getByLabelText(/Consultation/), " edited");
      await user.type(screen.getByLabelText(/Details/), " severe");
      await user.click(screen.getByRole("button", { name: "Save Changes" }));

      await waitFor(() => expect(mocks.updateConsult).toHaveBeenCalledTimes(1));
      expect(mocks.updateConsult).toHaveBeenCalledWith({
        path: { id: "consult-1" },
        body: {
          pastMedicalHistory: "Old history",
          consultation: "Old consult edited",
          treatmentPlan: "",
          remarks: "",
          diagnoses: [
            { id: "d1", details: "Asthma severe", category: "Respiratory" },
          ],
        },
      });
      expect(mocks.createConsult).not.toHaveBeenCalled();
      await waitFor(() => expect(onCancelEdit).toHaveBeenCalled());
    });

    test("an added diagnosis is sent without an id", async () => {
      const user = userEvent.setup();
      mocks.updateConsult.mockResolvedValue({});
      renderEdit();

      await user.click(screen.getByRole("button", { name: "Add Diagnosis" }));
      const [, newCategory] = screen.getAllByRole("combobox", {
        name: /Category/,
      });
      await user.selectOptions(newCategory, "Cardiovascular");
      const [, newDetails] = screen.getAllByLabelText(/Details/);
      await user.type(newDetails, "Hypertension");
      await user.click(screen.getByRole("button", { name: "Save Changes" }));

      await waitFor(() => expect(mocks.updateConsult).toHaveBeenCalledTimes(1));
      expect(mocks.updateConsult.mock.calls[0][0].body.diagnoses).toEqual([
        { id: "d1", details: "Asthma", category: "Respiratory" },
        { details: "Hypertension", category: "Cardiovascular" },
      ]);
    });

    test("a removed diagnosis is left out of the list", async () => {
      const user = userEvent.setup();
      mocks.updateConsult.mockResolvedValue({});
      renderEdit();

      await user.click(screen.getByRole("button", { name: "Add Diagnosis" }));
      const [, newCategory] = screen.getAllByRole("combobox", {
        name: /Category/,
      });
      await user.selectOptions(newCategory, "Cardiovascular");
      const [, newDetails] = screen.getAllByLabelText(/Details/);
      await user.type(newDetails, "Hypertension");
      // remove the saved first diagnosis
      await user.click(screen.getAllByRole("button", { name: "Remove" })[0]);
      await user.click(screen.getByRole("button", { name: "Save Changes" }));

      await waitFor(() => expect(mocks.updateConsult).toHaveBeenCalledTimes(1));
      expect(mocks.updateConsult.mock.calls[0][0].body.diagnoses).toEqual([
        { details: "Hypertension", category: "Cardiovascular" },
      ]);
    });

    test("a blank diagnosis blocks saving", async () => {
      const user = userEvent.setup();
      renderEdit();

      await user.clear(screen.getByLabelText(/Details/));
      await user.click(screen.getByRole("button", { name: "Save Changes" }));

      await waitFor(() => {
        expect(screen.getByRole("status").textContent).toBe(
          "Please fill in all required fields before saving.",
        );
      });
      expect(mocks.updateConsult).not.toHaveBeenCalled();
    });

    test("the last diagnosis cannot be removed", () => {
      renderEdit();

      expect(
        screen.queryByRole("button", { name: "Remove" }),
      ).not.toBeInTheDocument();
    });

    test("shows the API's locked message and stays in edit mode", async () => {
      const user = userEvent.setup();
      mocks.updateConsult.mockRejectedValue({
        status: 405,
        data: { detail: "Cannot edit consult after 24 hours" },
      });
      const onCancelEdit = renderEdit();

      await user.click(screen.getByRole("button", { name: "Save Changes" }));

      expect(
        await screen.findByText("Cannot edit consult after 24 hours"),
      ).toBeInTheDocument();
      expect(onCancelEdit).not.toHaveBeenCalled();
    });
  });
});
