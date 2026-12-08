import { EyesightForm } from "@/components/vision/EyesightForm";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormProvider, useForm } from "react-hook-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactNode } from "react";

const createEyesight = vi.hoisted(() => vi.fn());
const updateEyesight = vi.hoisted(() => vi.fn());
const saved = vi.hoisted(() => ({
  value: null as Record<string, unknown> | null,
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsEyesightCreatePostEndpointMutationOptions: () => ({
      mutationKey: ["create-eyesight"],
      mutationFn: createEyesight,
    }),
    saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpointMutationOptions: () => ({
      mutationKey: ["update-eyesight"],
      mutationFn: updateEyesight,
    }),
    saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["eyesight", saved.value],
      queryFn: () => Promise.resolve(saved.value),
      initialData: saved.value,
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
    saved.value = null;
    createEyesight.mockReset();
    updateEyesight.mockReset();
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

  test("selects a line by tapping the row and records just-passing 6/9-3", async () => {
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
    // Click the row itself (not a button inside it) to pick the line.
    fireEvent.click(
      screen.getByRole("button", { name: "Line 6/9" }).parentElement!,
    );
    expect(screen.getByRole("status")).toHaveTextContent("6/9");
    for (const n of [1, 2, 3]) {
      await user.click(
        screen.getByRole("button", { name: `Missed E ${n} on line 6/9` }),
      );
    }
    expect(screen.getByRole("status")).toHaveTextContent("6/9-3");
    await user.click(screen.getByRole("button", { name: "Record 6/9-3" }));
    await user.click(screen.getByRole("button", { name: "Skip this eye" }));
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Right Eye Visual Acuity")).toHaveValue(
        "6/9-3",
      ),
    );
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

  test.each(["HM", "LP", "NLP"])(
    "records %s independently for each eye after failing the biggest letter",
    async (outcome) => {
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
      for (const eye of ["Right", "Left"]) {
        await user.click(
          screen.getByRole("button", { name: "Cannot read the top line" }),
        );
        expect(
          screen.getByRole("heading", { name: `${eye} eye: Counting fingers` }),
        ).toBeInTheDocument();
        expect(
          screen.getByText(/hold up fingers 1 metre/i),
        ).toBeInTheDocument();
        await user.click(
          screen.getByRole("button", { name: "No, check hand movement" }),
        );
        expect(
          screen.getByRole("heading", { name: `${eye} eye: Hand movement` }),
        ).toBeInTheDocument();
        if (outcome === "HM") {
          await user.click(
            screen.getByRole("button", { name: "Yes, record HM" }),
          );
        } else {
          await user.click(
            screen.getByRole("button", { name: "No, check light perception" }),
          );
          expect(screen.getByText(/use a pen torch/i)).toBeInTheDocument();
          await user.click(
            screen.getByRole("button", {
              name: outcome === "LP" ? "Yes, record LP" : "No, record NLP",
            }),
          );
        }
      }
      await user.click(
        screen.getByRole("button", { name: "Fill in the form" }),
      );
      await waitFor(() =>
        expect(screen.getByLabelText("Right Eye Visual Acuity")).toHaveValue(
          outcome,
        ),
      );
      expect(screen.getByLabelText("Left Eye Visual Acuity")).toHaveValue(
        outcome,
      );
    },
  );

  test("instructs the tester to use a 3 metre distance", async () => {
    const user = userEvent.setup();
    render(
      <Wrapper>
        <EyesightForm visitId="v1" visitSelect="v1" />
      </Wrapper>,
    );
    await user.click(
      await screen.findByRole("button", { name: "Guided test" }),
    );
    expect(screen.getByText("3 metres", { exact: true })).toBeInTheDocument();
    expect(
      screen.queryByText("6 metres", { exact: true }),
    ).not.toBeInTheDocument();
  });

  test("sends blank pinholes as empty strings so a reassessment clears old ones", async () => {
    createEyesight.mockResolvedValue({});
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
    await user.click(screen.getByRole("button", { name: "Line 6/6" }));
    await user.click(screen.getByRole("button", { name: "Record 6/6" }));
    await user.click(screen.getByRole("button", { name: "Skip this eye" }));
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));
    await user.click(screen.getByRole("button", { name: /save records/i }));

    await waitFor(() => expect(createEyesight).toHaveBeenCalled());
    expect(createEyesight.mock.calls[0][0]).toMatchObject({
      body: { rightEyeDegree: "6/6", rightEyePinhole: "", leftEyePinhole: "" },
    });
  });

  test("after-glasses guide fills only the after-glasses fields and skips the pinhole step", async () => {
    saved.value = {
      id: 7,
      visitId: "v1",
      rightEyeDegree: "6/60",
      leftEyeDegree: "6/36",
      rightEyePinhole: "6/18",
      leftEyePinhole: "6/24",
    };
    updateEyesight.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <Wrapper>
        <EyesightForm visitId="v1" visitSelect="v1" />
      </Wrapper>,
    );
    await user.click(
      await screen.findByRole("button", { name: "Guided test after glasses" }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Guided vision test after glasses",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "wear the fitted glasses",
    );
    expect(screen.getByRole("dialog")).not.toHaveTextContent(/pinhole/i);
    await user.click(
      screen.getByRole("button", { name: "Start with the right eye" }),
    );
    await user.click(screen.getByRole("button", { name: "Line 6/9" }));
    await user.click(screen.getByRole("button", { name: "Record 6/9" }));
    // Right eye is done without a pinhole step: the left eye is next.
    expect(
      screen.getByRole("heading", { name: /Left eye: visual acuity/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip this eye" }));
    await user.click(screen.getByRole("button", { name: "Fill in the form" }));

    expect(screen.getByLabelText("Right Eye After Glasses")).toHaveValue("6/9");
    expect(screen.getByLabelText("Left Eye After Glasses")).toHaveValue("");
    expect(screen.getByLabelText("Right Eye Pinhole")).toHaveValue("6/18");
    expect(screen.getByLabelText("Left Eye Visual Acuity")).toHaveValue("6/36");
    expect(updateEyesight).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /save records/i }));
    await waitFor(() => expect(updateEyesight).toHaveBeenCalled());
    expect(updateEyesight.mock.calls[0][0]).toMatchObject({
      body: {
        rightEyeDegree: "6/60",
        rightEyePinhole: "6/18",
        rightEyeDegreeAfterGlasses: "6/9",
        leftEyeDegreeAfterGlasses: "",
      },
    });
  });

  test("validates after-glasses acuity and sends it on create", async () => {
    createEyesight.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <Wrapper>
        <EyesightForm visitId="v1" visitSelect="v1" />
      </Wrapper>,
    );
    const right = await screen.findByLabelText("Right Eye After Glasses");
    await user.type(right, "not valid");
    await user.click(screen.getByRole("button", { name: /save records/i }));
    expect(createEyesight).not.toHaveBeenCalled();
    await user.clear(right);
    await user.type(right, "6/9");
    await user.click(screen.getByRole("button", { name: /save records/i }));
    await waitFor(() => expect(createEyesight).toHaveBeenCalled());
    expect(createEyesight.mock.calls[0][0]).toMatchObject({
      body: {
        rightEyeDegreeAfterGlasses: "6/9",
        leftEyeDegreeAfterGlasses: "",
      },
    });
  });
});
