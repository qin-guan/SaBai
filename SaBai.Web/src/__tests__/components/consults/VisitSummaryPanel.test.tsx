import { screen } from "@testing-library/react";
import { VisitSummaryPanel } from "@/components/consults/VisitSummaryPanel";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

const VISIT_ID = "01930000-0000-7000-8000-000000000007";

const mocks = vi.hoisted(() => ({
  vitals: undefined as unknown,
  eyesight: undefined as unknown,
}));

const respond = (data: unknown) =>
  data ? Promise.resolve(data) : Promise.reject(new Error("not found"));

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
      queryFn: () => respond(mocks.eyesight),
    }),
  };
});

describe("VisitSummaryPanel", () => {
  beforeEach(() => {
    mocks.vitals = undefined;
    mocks.eyesight = undefined;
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
    expect(screen.getByText("Urinalysis Diagnostics")).toBeInTheDocument();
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
});
