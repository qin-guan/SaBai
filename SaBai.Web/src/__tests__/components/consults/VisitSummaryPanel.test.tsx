import { screen } from "@testing-library/react";
import { VisitSummaryPanel } from "@/components/consults/VisitSummaryPanel";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const VISIT_ID = "01930000-0000-7000-8000-000000000007";

const mocks = vi.hoisted(() => ({
  vitals: undefined as unknown,
  eyesight: undefined as unknown,
  eyesightError: undefined as unknown,
}));

const notFound = () => Object.assign(new Error("not found"), { status: 404 });
const respond = (data: unknown) =>
  data ? Promise.resolve(data) : Promise.reject(notFound());

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["vitals"],
      queryFn: () => respond(mocks.vitals),
    }),
    saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpointQueryOptions: () => ({
      queryKey: ["child-vitals"],
      queryFn: () => Promise.reject(new Error("not found")),
    }),
    saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions: () => ({
      queryKey: ["eyesight"],
      queryFn: () =>
        mocks.eyesightError
          ? Promise.reject(mocks.eyesightError)
          : respond(mocks.eyesight),
    }),
  };
});

describe("VisitSummaryPanel", () => {
  beforeEach(() => {
    mocks.vitals = undefined;
    mocks.eyesight = undefined;
    mocks.eyesightError = undefined;
  });

  it("shows grouped vitals with diabetes highlighted", async () => {
    mocks.vitals = {
      height: 170,
      weight: 65,
      systolic: 120,
      diastolic: 80,
      diabetesMellitus: true,
      urineTest: "Trace protein",
      others: "None",
    };

    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);

    expect(await screen.findByText("Anthropometric")).toBeInTheDocument();
    expect(screen.getByText("Cardiovascular / General")).toBeInTheDocument();
    expect(screen.getByText("Metabolic")).toBeInTheDocument();
    expect(screen.queryByText("Urinalysis Diagnostics")).not.toBeInTheDocument();
    expect(screen.getByText("Additional Clinical Remarks")).toBeInTheDocument();
    expect(screen.getByText("Yes")).toHaveClass("text-red-600");
  });

  it("shows registration remarks next to the clinical remarks", async () => {
    mocks.vitals = { height: 170, weight: 65, others: "None" };

    renderWithQueryClient(
      <VisitSummaryPanel
        visitId={VISIT_ID}
        registrationRemarks="Came with a cough"
      />,
    );

    expect(await screen.findByText("Registration Remarks")).toBeInTheDocument();
    expect(screen.getByText("Came with a cough")).toBeInTheDocument();
    expect(screen.getByText("Additional Clinical Remarks")).toBeInTheDocument();
  });

  it("shows a dash for null registration remarks", async () => {
    mocks.vitals = { height: 170, weight: 65 };

    renderWithQueryClient(
      <VisitSummaryPanel visitId={VISIT_ID} registrationRemarks={null} />,
    );

    const label = await screen.findByText("Registration Remarks");
    expect(label.nextElementSibling).toHaveTextContent("-");
  });

  it("shows empty states when nothing is recorded", async () => {
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);

    expect(
      await screen.findByText("No vitals recorded for this visit."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No vision recorded for this visit."),
    ).toBeInTheDocument();
  });

  it("shows clinical flags above the vitals when the patient is given", async () => {
    mocks.vitals = {
      id: "01930000-0000-7000-8000-000000000001",
      systolic: 85,
      diastolic: 50,
      temperature: 38,
    };

    renderWithQueryClient(
      <VisitSummaryPanel
        visitId={VISIT_ID}
        visitDate="2024-06-15T10:30:00"
        patient={{ dateOfBirth: "1990-01-01T00:00:00", gender: "male" }}
      />,
    );

    expect(await screen.findByText("Clinical Flags")).toBeInTheDocument();
    expect(screen.getByText("Hypotension")).toBeInTheDocument();
    expect(screen.getByText("Fever")).toBeInTheDocument();
  });

  it.each([
    [{ rightEyeDegree: "NLP", leftEyeDegree: "6/6" }, "Right eye"],
    [{ rightEyeDegree: "6/6", leftEyeDegree: "NLP" }, "Left eye"],
    [{ rightEyeDegree: "NLP", leftEyeDegree: "NLP" }, "Right eye and Left eye"],
    [{ rightEyeDegree: " nlp ", leftEyeDegree: "LP" }, "Right eye"],
    [{ rightEyePinhole: "NLP" }, "Right eye"],
    [{ leftEyePinhole: "NLP" }, "Left eye"],
    [{ rightEyeDegreeAfterGlasses: "NLP" }, "Right eye"],
    [{ leftEyeDegreeAfterGlasses: " nlp " }, "Left eye"],
  ])("flags NLP and the affected eye for %j", async (data, eyes) => {
    mocks.eyesight = data;
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `No light perception (NLP): ${eyes}.`,
    );
  });

  it.each([
    [{ rightEyeDegree: "HM", leftEyeDegree: "CF" }, "Right eye"],
    [{ rightEyeDegree: "CF", leftEyeDegree: "HM" }, "Left eye"],
    [{ rightEyeDegree: "HM", leftEyeDegree: "HM" }, "Right eye and Left eye"],
    [{ rightEyeDegree: " hm " }, "Right eye"],
    [{ leftEyePinhole: "HM" }, "Left eye"],
    [{ rightEyeDegreeAfterGlasses: "HM" }, "Right eye"],
    [{ leftEyeDegreeAfterGlasses: "HM" }, "Left eye"],
  ])("flags HM and the affected eye for %j", async (data, eyes) => {
    mocks.eyesight = data;
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `Hand movement only (HM): ${eyes}.`,
    );
  });

  it("shows the after-glasses readings as read-only fields", async () => {
    mocks.eyesight = {
      rightEyeDegreeAfterGlasses: "6/9",
      leftEyeDegreeAfterGlasses: "6/12",
    };
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await screen.findByText("Right Eye After Glasses")).toBeVisible();
    expect(screen.getByText("Left Eye After Glasses")).toBeVisible();
    expect(screen.getByText("6/9")).toBeVisible();
    expect(screen.getByText("6/12")).toBeVisible();
  });

  it("shows HM and NLP findings together for different eyes", async () => {
    mocks.eyesight = { rightEyeDegree: "HM", leftEyeDegree: "NLP" };
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Hand movement only (HM): Right eye.");
    expect(alert).toHaveTextContent("No light perception (NLP): Left eye.");
  });

  it.each([
    { rightEyeDegree: "LP", leftEyeDegree: "CF" },
    { rightEyeDegree: "CF", leftEyeDegree: "6/6" },
  ])("does not flag other vision values: %j", async (data) => {
    mocks.eyesight = data;
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await screen.findByText("Right Eye")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("warns when vision records fail to load for a reason other than absence", async () => {
    mocks.eyesightError = Object.assign(new Error("boom"), { status: 500 });
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load vision records. HM/NLP findings could not be checked.",
    );
  });
});

describe("VisitSummaryPanel low-vision answers", () => {
  const alertText = async () =>
    (await screen.findByRole("alert")).textContent ?? "";

  beforeEach(() => {
    mocks.vitals = undefined;
    mocks.eyesight = undefined;
    mocks.eyesightError = undefined;
  });

  it("flags independent No HM and NLP answers even when the acuity is CF", async () => {
    mocks.eyesight = {
      rightEyeDegree: "CF",
      lowVisionResults: {
        rightEyeDegree: { fingers: true, hand: false, light: false },
      },
    };
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    const text = await alertText();
    expect(text).toContain("No light perception (NLP): Right eye.");
    expect(text).toContain("No hand movement detected: Right eye.");
    expect(text).not.toContain("Unable to count fingers");
  });

  it.each([
    [
      "6/60",
      { fingers: false, hand: true, light: true },
      "Unable to count fingers",
      ["No hand movement", "No light perception", "Hand movement only"],
    ],
    [
      "6/120",
      { fingers: true, hand: false, light: true },
      "No hand movement",
      ["Unable to count fingers", "No light perception", "Hand movement only"],
    ],
    [
      "6/60-1",
      { fingers: true, hand: true, light: false },
      "No light perception",
      ["Unable to count fingers", "No hand movement", "Hand movement only"],
    ],
  ])(
    "flags only the failed check for %s",
    async (reading, answers, failed, passing) => {
      mocks.eyesight = {
        rightEyeDegree: reading,
        lowVisionResults: { rightEyeDegree: answers },
      };
      renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
      const text = await alertText();
      expect(text).toContain(failed);
      for (const other of passing) expect(text).not.toContain(other);
    },
  );

  it("flags after-glasses answers for the left eye", async () => {
    mocks.eyesight = {
      leftEyeDegreeAfterGlasses: "6/120",
      lowVisionResults: {
        leftEyeDegreeAfterGlasses: { fingers: false, hand: false, light: true },
      },
    };
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    const text = await alertText();
    expect(text).toContain("Unable to count fingers: Left eye.");
    expect(text).toContain("No hand movement detected: Left eye.");
  });

  it.each([
    { fingers: true, hand: true, light: true },
    { fingers: null, hand: null, light: null },
  ])("does not flag passed or unperformed checks %j", async (answers) => {
    mocks.eyesight = {
      rightEyeDegree: "6/120",
      lowVisionResults: { rightEyeDegree: answers },
    };
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await screen.findByText("Right Eye")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("still flags a legacy HM record that has no answers", async () => {
    mocks.eyesight = { rightEyeDegree: "HM", lowVisionResults: null };
    renderWithQueryClient(<VisitSummaryPanel visitId={VISIT_ID} />);
    expect(await alertText()).toContain("Hand movement only (HM): Right eye.");
  });
});
