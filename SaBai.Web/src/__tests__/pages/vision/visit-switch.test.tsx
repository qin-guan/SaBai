import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import UpdateGlassesPage from "@/pages/vision/update-glasses/[patientId]";

vi.mock("next/router", () => ({
  useRouter: () => ({ isReady: true, query: { patientId: "p1" } }),
}));
vi.mock("@/components/layouts/withDefaultLayout", () => ({
  default: (page: unknown) => page,
}));
vi.mock("@/components/layouts/PatientTopMenuLayout", () => ({
  default: ({ children }: { children: unknown }) => children,
}));
vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsPatientsGetEndpointQueryOptions: () => ({
      queryKey: ["patient"],
      queryFn: () => Promise.resolve({ id: "p1", displayId: 1, name: "Ann" }),
    }),
    saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions: () => ({
      queryKey: ["visits"],
      queryFn: () =>
        Promise.resolve({
          visits: [
            { id: "v1", date: "2026-01-01" },
            { id: "v2", date: "2026-02-01" },
          ],
        }),
    }),
    saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["eyesight"],
      queryFn: () => Promise.resolve(null),
      initialData: null,
      staleTime: Infinity,
    }),
  };
});

test("switching visits closes an unfinished after-glasses guide and clears its measurements", async () => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UpdateGlassesPage />
    </QueryClientProvider>,
  );
  await user.selectOptions(await screen.findByRole("combobox"), "v1");
  await user.click(
    await screen.findByRole("button", { name: "Guided test after glasses" }),
  );
  await user.click(
    await screen.findByRole("button", { name: "Start with the right eye" }),
  );
  await user.click(
    screen.getByRole("button", { name: "Cannot read the top line" }),
  );
  await user.click(
    screen.getByRole("button", { name: "Yes, check hand movement" }),
  );
  await user.click(
    screen.getByRole("button", { name: "Yes, check light perception" }),
  );
  await user.click(
    screen.getByRole("button", { name: "Yes, light perceived" }),
  );
  await user.click(screen.getByRole("button", { name: "Skip this eye" }));
  await user.click(screen.getByRole("button", { name: "Fill in the form" }));
  expect(screen.getByLabelText("Right Eye After Glasses")).toHaveValue("CF");
  await user.click(
    screen.getByRole("button", { name: "Guided test after glasses" }),
  );
  await user.selectOptions(screen.getByRole("combobox"), "v2");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Right Eye After Glasses")).toHaveValue("");
});
