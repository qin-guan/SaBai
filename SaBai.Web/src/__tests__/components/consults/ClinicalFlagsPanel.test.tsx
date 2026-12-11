import { screen } from "@testing-library/react";
import { ClinicalFlagsPanel } from "@/components/consults/ClinicalFlagsPanel";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const mocks = vi.hoisted(() => ({
  childVitals: undefined as unknown,
  puberty: undefined as unknown,
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpointQueryOptions: () => ({
      queryKey: ["child-vitals"],
      queryFn: () =>
        mocks.childVitals
          ? Promise.resolve(mocks.childVitals)
          : Promise.reject(new Error("not found")),
    }),
    saBaiAPIEndpointsPubertyGetByVitalsGetEndpointQueryOptions: () => ({
      queryKey: ["puberty"],
      queryFn: () =>
        mocks.puberty
          ? Promise.resolve(mocks.puberty)
          : Promise.reject(new Error("not found")),
    }),
  };
});

const PATIENT = {
  dateOfBirth: "2015-01-01T00:00:00",
  gender: "female" as const,
};

const VITALS = {
  id: "01930000-0000-7000-8000-000000000001",
  systolic: 88,
  diastolic: 54,
  temperature: 38.2,
  heartRate: 110,
  height: 95,
  weight: 12,
};

describe("ClinicalFlagsPanel", () => {
  beforeEach(() => {
    mocks.childVitals = { scoliosis: "abnormal", pallor: true };
    mocks.puberty = undefined;
  });

  it("renders vital flags above registration screening answers", async () => {
    renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={VITALS}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Clinical Flags" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Hypotension")).toBeInTheDocument();
    expect(screen.getByText("Fever")).toBeInTheDocument();
    expect(screen.getByText("Tachycardia")).toBeInTheDocument();
    expect(screen.getByText("Low Height")).toBeInTheDocument();
    expect(screen.getByText("Low Weight")).toBeInTheDocument();

    expect(
      await screen.findByText("Registration Screening"),
    ).toBeInTheDocument();
    expect(screen.getByText("Scoliosis")).toBeInTheDocument();
    expect(screen.getByText("Pallor")).toBeInTheDocument();
    expect(screen.getAllByText("Yes")).toHaveLength(2);
  });

  it("shows a negative screening answer as No", async () => {
    mocks.childVitals = { scoliosis: "normal", pallor: false };

    renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={VITALS}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(
      await screen.findByText("Registration Screening"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("No")).toHaveLength(2);
  });

  it("still flags vitals when no child vitals were recorded", async () => {
    mocks.childVitals = undefined;

    renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={VITALS}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(screen.getByText("Hypotension")).toBeInTheDocument();
    expect(
      screen.queryByText("Registration Screening"),
    ).not.toBeInTheDocument();
  });

  it("renders nothing when there are no flags or screening answers", () => {
    mocks.childVitals = undefined;

    const { container } = renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={{
          id: VITALS.id,
          systolic: 110,
          diastolic: 70,
          temperature: 36.8,
        }}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing without vitals", () => {
    const { container } = renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={null}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("shows the patient's gender's puberty answers without flagging a Yes", async () => {
    mocks.childVitals = undefined;
    mocks.puberty = {
      menarche: true,
      menarcheAge: 12,
      thelarche: false,
      // The other gender's answers and vitals-only milestones are not shown.
      voiceChange: true,
      testicularGrowth: true,
    };

    renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={{ id: VITALS.id, systolic: 110, diastolic: 70 }}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(
      await screen.findByText("Registration Screening"),
    ).toBeInTheDocument();
    expect(screen.getByText("Menarche")).toBeInTheDocument();
    expect(
      screen.getByText("Thelarche (Breast Development)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
    expect(screen.queryByText("Voice Change")).not.toBeInTheDocument();
    expect(screen.queryByText("Testicular Growth")).not.toBeInTheDocument();
    // Yes is context, not an abnormal flag: no warning icon beside the answer.
    expect(screen.getByText("Yes").querySelector("svg")).toBeNull();
  });

  it("shows male puberty answers for a male patient and skips unanswered ones", async () => {
    mocks.childVitals = undefined;
    mocks.puberty = { voiceChange: true, pubarche: null, menarche: true };

    renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={{ id: VITALS.id, systolic: 110, diastolic: 70 }}
        visitDate={new Date("2020-01-01")}
        patient={{ ...PATIENT, gender: "male" }}
      />,
    );

    expect(await screen.findByText("Voice Change")).toBeInTheDocument();
    expect(screen.queryByText(/Pubarche/)).not.toBeInTheDocument();
    expect(screen.queryByText("Menarche")).not.toBeInTheDocument();
  });

  it("still shows child vitals when no puberty assessment was recorded", async () => {
    mocks.puberty = undefined;

    renderWithQueryClient(
      <ClinicalFlagsPanel
        vitals={VITALS}
        visitDate={new Date("2020-01-01")}
        patient={PATIENT}
      />,
    );

    expect(await screen.findByText("Scoliosis")).toBeInTheDocument();
    expect(screen.queryByText("Menarche")).not.toBeInTheDocument();
  });
});
