/**
 * Regression: refetching a visit that has no vitals yet must not replace the
 * vitals form with a spinner and reset what was typed. See
 * recordLookupRefetch.test.tsx for the incident.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/router";
import PatientVitalsPage from "@/pages/vitals/[id]";

const lookups = vi.hoisted(() => ({ calls: 0 }));

vi.mock("next/router", () => ({ useRouter: vi.fn() }));
vi.mock("@/components/layouts/withDefaultLayout", () => ({
  default: (page: React.ReactNode) => page,
}));
vi.mock("@/components/layouts/PatientTopMenuLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsPatientsGetEndpointQueryOptions: () => ({
      queryKey: ["patient"],
      queryFn: () =>
        Promise.resolve({
          id: 1,
          name: "John Doe",
          dateOfBirth: new Date("1990-01-01"),
          gender: "Male",
        }),
    }),
    saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions: () => ({
      queryKey: ["patient-visits"],
      queryFn: () =>
        Promise.resolve({
          visits: [{ id: 10, date: new Date("2026-12-10T10:30:00") }],
        }),
    }),
    // No vitals yet: a 404 after a realistic delay.
    saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["vitals"],
      queryFn: () => {
        lookups.calls++;
        return new Promise((_, reject) =>
          setTimeout(
            () =>
              reject(Object.assign(new Error("Not Found"), { status: 404 })),
            20,
          ),
        );
      },
    }),
  };
});

test("vitals: typed values survive a refresh of a visit with no vitals yet", async () => {
  (useRouter as ReturnType<typeof vi.fn>).mockReturnValue({
    query: { id: "1" },
    isReady: true,
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <PatientVitalsPage />
    </QueryClientProvider>,
  );

  const height = await screen.findByLabelText("Height (cm)");
  await user.type(height, "171");

  const before = lookups.calls;
  await act(() => client.invalidateQueries());
  expect(lookups.calls).toBeGreaterThan(before);

  expect(screen.getByLabelText("Height (cm)")).toBe(height);
  expect(height).toHaveValue(171);
});
