import { EyesightForm } from "@/components/vision/EyesightForm";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormProvider, useForm } from "react-hook-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactNode } from "react";

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["eyesight"],
      queryFn: () => Promise.resolve(null),
      initialData: null,
      staleTime: Infinity,
    }),
  };
});

function Wrapper({ children }: { children: ReactNode }) {
  const methods = useForm();
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FormProvider {...methods}>{children}</FormProvider>
    </QueryClientProvider>
  );
}

describe("EyesightForm guided test", () => {
  beforeEach(() => {
    // jsdom does not implement the native dialog methods the Modal calls.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  });

  test("fills the acuity fields from the guide without saving", async () => {
    const user = userEvent.setup();
    render(
      <Wrapper>
        <EyesightForm visitId="v1" visitSelect="v1" />
      </Wrapper>,
    );

    await user.click(
      await screen.findByRole("button", { name: "Guided test" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Start with the right eye" }),
    );
    await user.click(screen.getByRole("button", { name: "Line 6/9" }));
    await user.click(screen.getByRole("button", { name: "Record 6/9" }));
    // Left eye is skipped
    await user.click(screen.getByRole("button", { name: "Skip this eye" }));
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Right Eye Visual Acuity")).toHaveValue(
        "6/9",
      ),
    );
    expect(screen.getByLabelText("Left Eye Visual Acuity")).toHaveValue("");
    expect(screen.queryByText("Guided vision test")).not.toBeInTheDocument();
  });

  test("records tapped misses as 6/n-i and next-line extras as 6/n+i", async () => {
    const user = userEvent.setup();
    render(
      <Wrapper>
        <EyesightForm visitId="v1" visitSelect="v1" />
      </Wrapper>,
    );

    await user.click(
      await screen.findByRole("button", { name: "Guided test" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Start with the right eye" }),
    );
    await user.click(screen.getByRole("button", { name: "Line 6/15" }));
    await user.click(
      screen.getByRole("button", { name: "Missed E 1 on line 6/15" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Missed E 2 on line 6/15" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("6/15-2");
    // Tapping an E on the next line switches to extras (+i)
    await user.click(
      screen.getByRole("button", { name: "Extra E 1 on next line 6/12" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("6/15+1");
    await user.click(
      screen.getByRole("button", { name: "Missed E 1 on line 6/15" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Missed E 2 on line 6/15" }),
    );
    await user.click(screen.getByRole("button", { name: "Record 6/15-2" }));
    await user.click(screen.getByRole("button", { name: "Line 6/7.5" }));
    await user.click(screen.getByRole("button", { name: "Record 6/7.5" }));
    await user.click(screen.getByRole("button", { name: "Skip this eye" }));
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Right Eye Visual Acuity")).toHaveValue(
        "6/15-2",
      ),
    );
  });
});
