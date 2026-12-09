import { EyesightForm } from "@/components/vision/EyesightForm";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import toast, { Toaster } from "react-hot-toast";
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
      (await screen.findAllByRole("button", { name: "Guided test" }))[0],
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
      (await screen.findAllByRole("button", { name: "Guided test" }))[0],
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
      (await screen.findAllByRole("button", { name: "Guided test" }))[0],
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
        (await screen.findAllByRole("button", { name: "Guided test" }))[0],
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
        await user.click(
          screen.getByRole("button", {
            name:
              outcome === "HM"
                ? "Yes, check light perception"
                : "No, check light perception",
          }),
        );
        expect(
          screen.getByRole("heading", { name: `${eye} eye: Light perception` }),
        ).toBeInTheDocument();
        expect(screen.getByText(/use a pen torch/i)).toBeInTheDocument();
        await user.click(
          screen.getByRole("button", {
            name:
              outcome === "NLP"
                ? "No, light not perceived"
                : "Yes, light perceived",
          }),
        );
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
      (await screen.findAllByRole("button", { name: "Guided test" }))[0],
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
      (await screen.findAllByRole("button", { name: "Guided test" }))[0],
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
      (await screen.findAllByRole("button", { name: "Guided test" }))[1],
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

  describe("low vision checks", () => {
    beforeEach(() => toast.remove());
    const renderForm = () =>
      render(
        <Wrapper>
          <Toaster />
          <EyesightForm visitId="v1" visitSelect="v1" />
        </Wrapper>,
      );
    const check = (eyeLabel: string, name: string, answer: "Yes" | "No") =>
      within(
        within(
          screen.getByRole("group", { name: `${eyeLabel}: low vision` }),
        ).getByRole("group", { name }),
      ).getByRole("button", { name: answer });
    const RIGHT = "Right Eye Visual Acuity";

    test("derives answers for a legacy HM record and edits it through light perception to NLP", async () => {
      saved.value = {
        id: 7,
        visitId: "v1",
        rightEyeDegree: "HM",
        leftEyeDegree: "6/6",
        lowVisionResults: null,
      };
      updateEyesight.mockResolvedValue({});
      const user = userEvent.setup();
      renderForm();
      await screen.findByLabelText(RIGHT);

      expect(check(RIGHT, "Counting fingers", "No")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(check(RIGHT, "Hand movement", "Yes")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(check(RIGHT, "Light perception", "Yes")).toBeEnabled();
      // A normal Snellen reading has no low-vision checks to answer.
      expect(
        check("Left Eye Visual Acuity", "Hand movement", "No"),
      ).toBeDisabled();

      await user.click(check(RIGHT, "Hand movement", "No"));
      await user.click(check(RIGHT, "Light perception", "No"));
      expect(screen.getByLabelText(RIGHT)).toHaveValue("NLP");
      expect(screen.getByLabelText("Left Eye Visual Acuity")).toHaveValue(
        "6/6",
      );
      expect(updateEyesight).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: /save records/i }));
      await waitFor(() => expect(updateEyesight).toHaveBeenCalled());
      expect(updateEyesight.mock.calls[0][0].body).toMatchObject({
        rightEyeDegree: "NLP",
        leftEyeDegree: "6/6",
        lowVisionResults: {
          rightEyeDegree: { fingers: false, hand: false, light: false },
          leftEyeDegree: null,
        },
      });
    });

    test("keeps independent answers alongside a CF reading and sends the other readings' answers back", async () => {
      saved.value = {
        id: 7,
        visitId: "v1",
        rightEyeDegree: "CF",
        leftEyeDegree: "6/6",
        lowVisionResults: {
          rightEyeDegree: { fingers: true, hand: true, light: true },
          leftEyeDegreeAfterGlasses: {
            fingers: false,
            hand: false,
            light: true,
          },
        },
      };
      updateEyesight.mockResolvedValue({});
      const user = userEvent.setup();
      renderForm();
      await screen.findByLabelText(RIGHT);

      await user.click(check(RIGHT, "Light perception", "No"));
      await user.click(check(RIGHT, "Hand movement", "No"));
      // CF still wins, whatever the other answers are.
      expect(screen.getByLabelText(RIGHT)).toHaveValue("CF");
      await user.click(screen.getByRole("button", { name: /save records/i }));
      await waitFor(() => expect(updateEyesight).toHaveBeenCalled());
      expect(updateEyesight.mock.calls[0][0].body.lowVisionResults).toEqual({
        rightEyeDegree: { fingers: true, hand: false, light: false },
        leftEyeDegree: null,
        rightEyeDegreeAfterGlasses: null,
        leftEyeDegreeAfterGlasses: { fingers: false, hand: false, light: true },
      });
    });

    test("typing a reading by hand discards that reading's answers", async () => {
      saved.value = {
        id: 7,
        visitId: "v1",
        rightEyeDegree: "CF",
        leftEyeDegree: "6/6",
        lowVisionResults: {
          rightEyeDegree: { fingers: true, hand: null, light: null },
        },
      };
      updateEyesight.mockResolvedValue({});
      const user = userEvent.setup();
      renderForm();
      const input = await screen.findByLabelText(RIGHT);
      await user.clear(input);
      await user.type(input, "6/9");
      await user.click(screen.getByRole("button", { name: /save records/i }));
      await waitFor(() => expect(updateEyesight).toHaveBeenCalled());
      expect(updateEyesight.mock.calls[0][0].body).toMatchObject({
        rightEyeDegree: "6/9",
        lowVisionResults: { rightEyeDegree: null },
      });
    });

    test.each([
      ["6/60", false],
      ["6/120", false],
      ["6/60", true],
      ["6/120", true],
    ])(
      "collects all checks at %s (after glasses: %s) and saves the Snellen reading with them",
      async (reading, afterGlasses) => {
        createEyesight.mockResolvedValue({});
        const user = userEvent.setup();
        renderForm();
        await user.click(
          (await screen.findAllByRole("button", { name: "Guided test" }))[
            afterGlasses ? 1 : 0
          ],
        );
        await user.click(
          await screen.findByRole("button", {
            name: "Start with the right eye",
          }),
        );
        for (const eye of ["Right", "Left"]) {
          await user.click(
            screen.getByRole("button", { name: `Line ${reading}` }),
          );
          await user.click(
            screen.getByRole("button", { name: `Record ${reading}` }),
          );
          expect(
            screen.getByRole("heading", {
              name: `${eye} eye: Counting fingers`,
            }),
          ).toBeInTheDocument();
          await user.click(
            screen.getByRole("button", { name: "Yes, check hand movement" }),
          );
          await user.click(
            screen.getByRole("button", { name: "No, check light perception" }),
          );
          await user.click(
            screen.getByRole("button", { name: "Yes, light perceived" }),
          );
          if (!afterGlasses)
            await user.click(
              screen.getByRole("button", { name: "Skip pinhole" }),
            );
        }
        await user.click(
          screen.getByRole("button", { name: "Fill in the form" }),
        );
        const label = afterGlasses ? "Right Eye After Glasses" : RIGHT;
        expect(screen.getByLabelText(label)).toHaveValue(reading);
        expect(check(label, "Counting fingers", "Yes")).toBeEnabled();
        await user.click(screen.getByRole("button", { name: /save records/i }));
        await waitFor(() => expect(createEyesight).toHaveBeenCalled());
        const field = afterGlasses
          ? "rightEyeDegreeAfterGlasses"
          : "rightEyeDegree";
        expect(createEyesight.mock.calls[0][0].body).toMatchObject({
          [field]: reading,
          lowVisionResults: {
            [field]: { fingers: true, hand: false, light: true },
          },
        });
      },
    );

    test("requires all three checks for a newly entered 6/60 reading", async () => {
      createEyesight.mockResolvedValue({});
      const user = userEvent.setup();
      renderForm();
      await user.type(await screen.findByLabelText(RIGHT), "6/60");
      await user.click(screen.getByRole("button", { name: /save records/i }));
      expect(createEyesight).not.toHaveBeenCalled();
      expect(await screen.findByRole("status")).toHaveTextContent(
        "Complete counting fingers, hand movement, and light perception for Right Eye Visual Acuity",
      );
      for (const name of [
        "Counting fingers",
        "Hand movement",
        "Light perception",
      ]) {
        await user.click(check(RIGHT, name, "Yes"));
      }
      expect(screen.getByLabelText(RIGHT)).toHaveValue("6/60");
      await user.click(screen.getByRole("button", { name: /save records/i }));
      await waitFor(() => expect(createEyesight).toHaveBeenCalledOnce());
    });

    test("allows saving a comment on an unchanged legacy 6/120 record", async () => {
      saved.value = {
        id: 7,
        visitId: "v1",
        rightEyeDegree: "6/120",
        lowVisionResults: null,
      };
      updateEyesight.mockResolvedValue({});
      const user = userEvent.setup();
      renderForm();
      await user.type(await screen.findByLabelText("Comments"), "Reviewed");
      await user.click(screen.getByRole("button", { name: /save records/i }));
      await waitFor(() => expect(updateEyesight).toHaveBeenCalledOnce());
    });
  });
});
