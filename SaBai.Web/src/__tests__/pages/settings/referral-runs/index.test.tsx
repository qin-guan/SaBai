import { Toaster, toast } from "react-hot-toast";
import userEvent from "@testing-library/user-event";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import ReferralRunsPage from "@/pages/settings/referral-runs";
import {
  assertBreadcrumbs,
  assertLoadingSpinner,
} from "@/__tests__/utils/helper-functions";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const mocks = vi.hoisted(() => ({
  list: { data: undefined as unknown, loading: false, error: false },
  create: vi.fn(),
  createDay: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions: () => ({
      queryKey: actual.saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
      queryFn: () =>
        mocks.list.loading
          ? new Promise(() => {})
          : mocks.list.error
            ? Promise.reject(new Error("failed"))
            : Promise.resolve(mocks.list.data),
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsReferralRunsCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["run-create"],
      mutationFn: mocks.create,
    }),
    saBaiAPIEndpointsReferralRunsCreateDayPostEndpointMutationOptions: () => ({
      mutationKey: ["run-create-day"],
      mutationFn: mocks.createDay,
    }),
    saBaiAPIEndpointsReferralRunsUpdatePutEndpointMutationOptions: () => ({
      mutationKey: ["run-update"],
      mutationFn: mocks.update,
    }),
    saBaiAPIEndpointsReferralRunsDeleteDeleteEndpointMutationOptions: () => ({
      mutationKey: ["run-delete"],
      mutationFn: mocks.remove,
    }),
  };
});

const FUTURE = "2999-01-01";

const RUNS = [
  {
    id: "run-morning",
    date: FUTURE,
    time: "09:00:00",
    isAcceptingNewReferrals: true,
    referralCount: 0,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "run-afternoon",
    date: FUTURE,
    time: "13:00:00",
    isAcceptingNewReferrals: false,
    referralCount: 2,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
];

function renderPage() {
  return renderWithQueryClient(
    <>
      <ReferralRunsPage />
      <Toaster />
    </>,
  );
}

function getBodyRows() {
  return within(screen.getByRole("table")).getAllByRole("row").slice(1);
}

describe("ReferralRunsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    toast.remove();
    mocks.list = { data: RUNS, loading: false, error: false };
    mocks.create.mockResolvedValue({});
    mocks.createDay.mockResolvedValue([]);
    mocks.update.mockResolvedValue({});
    mocks.remove.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the title and breadcrumbs", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Referral Runs" }),
    ).toBeInTheDocument();
    assertBreadcrumbs(["Home", "Settings", "Referral Runs"]);
  });

  it("shows a loading spinner while the runs load", () => {
    mocks.list = { data: undefined, loading: true, error: false };
    renderPage();
    assertLoadingSpinner("Loading referral runs...");
  });

  it("shows an error message when loading fails", async () => {
    mocks.list = { data: undefined, loading: false, error: true };
    renderPage();
    expect(
      await screen.findByText("An error has occurred!"),
    ).toBeInTheDocument();
  });

  it("asks for a clinic day when there are no runs", async () => {
    mocks.list = { data: [], loading: false, error: false };
    renderPage();
    expect(
      await screen.findByText(
        "No referral runs found. Add a clinic day to get started.",
      ),
    ).toBeInTheDocument();
  });

  it("lists each run with its date, time, whether it accepts referrals and how many it holds", async () => {
    renderPage();
    await screen.findByRole("table");
    const [morning, afternoon] = getBodyRows();

    expect(within(morning).getByText("Tue 1 Jan 2999")).toBeInTheDocument();
    expect(within(morning).getByText("9:00 AM")).toBeInTheDocument();
    expect(
      within(morning).getByRole("checkbox", {
        name: "Tue 1 Jan 2999 9:00 AM accepts new referrals",
      }),
    ).toBeChecked();
    expect(within(afternoon).getByText("1:00 PM")).toBeInTheDocument();
    expect(
      within(afternoon).getByRole("checkbox", {
        name: "Tue 1 Jan 2999 1:00 PM accepts new referrals",
      }),
    ).not.toBeChecked();
    expect(within(afternoon).getByText("2")).toBeInTheDocument();
  });

  describe("adding", () => {
    it("adds a clinic day by date", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(screen.getByRole("button", { name: "Add Clinic Day" }));
      expect(
        await screen.findByText(/Creates a run at 9:00 AM and 1:00 PM/),
      ).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Date/), {
        target: { value: FUTURE },
      });
      await user.click(await screen.findByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mocks.createDay).toHaveBeenCalledWith(
          { body: { date: FUTURE } },
          expect.anything(),
        ),
      );
      expect(await screen.findByText("Clinic day added!")).toBeInTheDocument();
    });

    it("rejects a past clinic day without calling the API", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(screen.getByRole("button", { name: "Add Clinic Day" }));
      fireEvent.change(await screen.findByLabelText(/Date/), {
        target: { value: "2000-01-01" },
      });
      await user.click(await screen.findByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("Run date cannot be in the past"),
      ).toBeInTheDocument();
      expect(mocks.createDay).not.toHaveBeenCalled();
    });

    it("shows the API's message when the day already has all its runs", async () => {
      const user = userEvent.setup();
      mocks.createDay.mockRejectedValue({
        status: 409,
        data: { detail: "This day already has all of its runs." },
      });
      renderPage();
      await screen.findByRole("table");

      await user.click(screen.getByRole("button", { name: "Add Clinic Day" }));
      fireEvent.change(await screen.findByLabelText(/Date/), {
        target: { value: FUTURE },
      });
      await user.click(await screen.findByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("This day already has all of its runs."),
      ).toBeInTheDocument();
    });

    it("adds a single run with an HH:MM:SS time", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(screen.getByRole("button", { name: "Add Run" }));
      fireEvent.change(await screen.findByLabelText(/Date/), {
        target: { value: FUTURE },
      });
      fireEvent.change(screen.getByLabelText(/Time/), {
        target: { value: "10:30" },
      });
      await user.click(await screen.findByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mocks.create).toHaveBeenCalledWith(
          {
            body: {
              date: FUTURE,
              time: "10:30:00",
              isAcceptingNewReferrals: true,
            },
          },
          expect.anything(),
        ),
      );
      expect(await screen.findByText("Run added!")).toBeInTheDocument();
    });
  });

  describe("accepting new referrals", () => {
    it("toggles with one click, resending the run's date and time", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(
        screen.getByRole("checkbox", {
          name: "Tue 1 Jan 2999 9:00 AM accepts new referrals",
        }),
      );

      await waitFor(() =>
        expect(mocks.update).toHaveBeenCalledWith(
          {
            path: { id: "run-morning" },
            body: {
              date: FUTURE,
              time: "09:00:00",
              isAcceptingNewReferrals: false,
            },
          },
          expect.anything(),
        ),
      );
      expect(
        await screen.findByText("Successfully updated!"),
      ).toBeInTheDocument();
    });

    it("re-opens a closed run", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(
        screen.getByRole("checkbox", {
          name: "Tue 1 Jan 2999 1:00 PM accepts new referrals",
        }),
      );

      await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
      expect(mocks.update.mock.calls[0][0].body.isAcceptingNewReferrals).toBe(
        true,
      );
    });
  });

  describe("editing", () => {
    it("changes the time and saves every field", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(
        within(getBodyRows()[0]).getByRole("button", { name: "Edit" }),
      );
      const time = screen.getByLabelText("Tue 1 Jan 2999 9:00 AM time");
      expect(time).toHaveValue("09:00");
      fireEvent.change(time, { target: { value: "10:00" } });
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(mocks.update).toHaveBeenCalledWith(
          {
            path: { id: "run-morning" },
            body: {
              date: FUTURE,
              time: "10:00:00",
              isAcceptingNewReferrals: true,
            },
          },
          expect.anything(),
        ),
      );
    });

    it("does not save when nothing changed", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(
        within(getBodyRows()[0]).getByRole("button", { name: "Edit" }),
      );
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("No form field changed!"),
      ).toBeInTheDocument();
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it("shows the API's message for a duplicate date and time", async () => {
      const user = userEvent.setup();
      mocks.update.mockRejectedValue({
        status: 409,
        data: { detail: "A run already exists at this date and time." },
      });
      renderPage();
      await screen.findByRole("table");

      await user.click(
        within(getBodyRows()[0]).getByRole("button", { name: "Edit" }),
      );
      const time = screen.getByLabelText("Tue 1 Jan 2999 9:00 AM time");
      fireEvent.change(time, { target: { value: "13:00" } });
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("A run already exists at this date and time."),
      ).toBeInTheDocument();
    });
  });

  describe("deleting", () => {
    it("deletes a run with no referrals after confirmation", async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");

      await user.click(
        within(getBodyRows()[0]).getByRole("button", { name: "Delete" }),
      );
      expect(await screen.findByText("Confirm Deletion?")).toBeInTheDocument();
      await user.click(await screen.findByRole("button", { name: "Confirm" }));

      await waitFor(() =>
        expect(mocks.remove).toHaveBeenCalledWith(
          { path: { id: "run-morning" } },
          expect.anything(),
        ),
      );
      expect(
        await screen.findByText("Successfully deleted."),
      ).toBeInTheDocument();
    });

    it("warns when referrals are scheduled and shows the API's 409 message", async () => {
      const user = userEvent.setup();
      mocks.remove.mockRejectedValue({
        status: 409,
        data: {
          detail:
            "This run still has referrals scheduled on it. Stop it accepting new referrals instead.",
        },
      });
      renderPage();
      await screen.findByRole("table");

      await user.click(
        within(getBodyRows()[1]).getByRole("button", { name: "Delete" }),
      );
      expect(await screen.findByText(/cannot be deleted/)).toBeInTheDocument();
      await user.click(await screen.findByRole("button", { name: "Confirm" }));

      expect(
        await screen.findByText(
          "This run still has referrals scheduled on it. Stop it accepting new referrals instead.",
        ),
      ).toBeInTheDocument();
      // the confirmation closes so the toast is readable
      expect(screen.queryByText("Confirm Deletion?")).not.toBeInTheDocument();
    });
  });
});
