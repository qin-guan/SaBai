/**
 * Regression: a background refetch of a "no record yet" lookup must not
 * unmount the station form.
 *
 * The incident: on a visit with no eyesight record yet, the lookup answered
 * 404 and the query cached an *error* with no data. TanStack Query puts such a
 * query back into `pending` on every refetch, so `isLoading` flipped true and
 * EyesightForm swapped itself for a spinner, unmounting the guided Snellen test
 * mid-way (it restarted at step 1) and resetting what had been typed. Here the
 * refetch comes from `invalidateQueries`, which is what live refreshes,
 * reconnects and mutation side effects do.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { EyesightForm } from "@/components/vision/EyesightForm";
import { DentalForm } from "@/components/dental/DentalForm";
import { VisitSummaryPanel } from "@/components/consults/VisitSummaryPanel";

const lookups = vi.hoisted(() => ({ calls: 0 }));

/**
 * What the SDK throws for "no record yet". It answers after a short delay,
 * like a real request: an instant rejection lets React batch the in-between
 * `pending` state away and hides the bug.
 */
const notFound = () => {
  lookups.calls++;
  return new Promise((_, reject) =>
    setTimeout(
      () => reject(Object.assign(new Error("Not Found"), { status: 404 })),
      20,
    ),
  );
};

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["eyesight"],
      queryFn: notFound,
    }),
    saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["vitals"],
      queryFn: notFound,
    }),
    saBaiAPIEndpointsDentalGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["dental"],
      queryFn: notFound,
    }),
    saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions: () => ({
      queryKey: ["dental-attachments"],
      queryFn: () => Promise.resolve([]),
    }),
    saBaiAPIEndpointsDentalReferralsListGetEndpointQueryOptions: () => ({
      queryKey: ["dental-referrals"],
      queryFn: () => Promise.resolve([]),
    }),
  };
});

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function FormHost({ children }: { children: ReactNode }) {
  const methods = useForm();
  return <FormProvider {...methods}>{children}</FormProvider>;
}

/** Stands in for a live refresh / reconnect: refetch everything on screen. */
async function refreshAll(client: QueryClient) {
  const before = lookups.calls;
  await act(() => client.invalidateQueries());
  // Make sure the lookup really ran again; otherwise the test proves nothing.
  expect(lookups.calls).toBeGreaterThan(before);
}

beforeEach(() => {
  lookups.calls = 0;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("refetching a missing record keeps the form mounted", () => {
  test("vision: the guided test survives a refresh mid-test and fills the form", async () => {
    const client = newClient();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <FormHost>
          <EyesightForm visitId="v1" visitSelect="v1" />
        </FormHost>
      </QueryClientProvider>,
    );

    await user.click(
      (await screen.findAllByRole("button", { name: "Guided test" }))[0],
    );
    await user.click(
      await screen.findByRole("button", { name: "Start with the right eye" }),
    );
    await user.click(screen.getByRole("button", { name: "Line 6/9" }));

    await refreshAll(client);
    await refreshAll(client);

    // Still on the right eye's chart, with the line still picked.
    expect(screen.queryByText("Loading vision data")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Record 6/9" }));
    await user.click(screen.getByRole("button", { name: "Skip this eye" }));
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Right Eye Visual Acuity")).toHaveValue(
        "6/9",
      ),
    );
  });

  test("vision: a missing record is cached as null, not as an error", async () => {
    const client = newClient();
    render(
      <QueryClientProvider client={client}>
        <FormHost>
          <EyesightForm visitId="v1" visitSelect="v1" />
        </FormHost>
      </QueryClientProvider>,
    );
    await screen.findAllByRole("button", { name: "Guided test" });
    const state = client.getQueryState(["eyesight"]);
    expect(state?.status).toBe("success");
    expect(state?.data).toBeNull();
  });

  test("vision: typed values survive a refresh", async () => {
    const client = newClient();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <FormHost>
          <EyesightForm visitId="v1" visitSelect="v1" />
        </FormHost>
      </QueryClientProvider>,
    );
    const field = await screen.findByLabelText("Right Eye Visual Acuity");
    await user.type(field, "6/12");

    await refreshAll(client);

    expect(screen.getByLabelText("Right Eye Visual Acuity")).toBe(field);
    expect(field).toHaveValue("6/12");
  });

  test("dental: the same form element stays through refreshes", async () => {
    const client = newClient();
    const { container } = render(
      <QueryClientProvider client={client}>
        <DentalForm visitId="v1" patientId="p1" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(container.querySelector("form")).not.toBeNull());
    const form = container.querySelector("form");

    await refreshAll(client);
    await refreshAll(client);

    expect(container.querySelector("form")).toBe(form);
    expect(
      screen.queryByText("Loading dental consultation"),
    ).not.toBeInTheDocument();
  });

  test("consult summary: a refresh does not flash the spinner", async () => {
    const client = newClient();
    render(
      <QueryClientProvider client={client}>
        <VisitSummaryPanel visitId="v1" />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(screen.queryByText("Loading vitals...")).not.toBeInTheDocument(),
    );

    const spinnerSeen = vi.fn();
    const observer = new MutationObserver(() => {
      if (screen.queryByText("Loading vitals...")) spinnerSeen();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await refreshAll(client);
    observer.disconnect();

    expect(spinnerSeen).not.toHaveBeenCalled();
  });
});
