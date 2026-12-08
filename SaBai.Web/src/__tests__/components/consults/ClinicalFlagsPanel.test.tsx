import { screen } from "@testing-library/react";
import { ClinicalFlagsPanel } from "@/components/consults/ClinicalFlagsPanel";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const mocks = vi.hoisted(() => ({
  childVitals: undefined as unknown,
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
  height: 95,
  weight: 12,
};

describe("ClinicalFlagsPanel", () => {
  beforeEach(() => {
    mocks.childVitals = { scoliosis: "abnormal", pallor: true };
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
});
