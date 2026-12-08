import ConsultsPage from "@/pages/consults/[patientId]";
import { screen } from "@testing-library/react";
import { useRouter } from "next/router";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";

vi.mock("next/router", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/components/layouts/withDefaultLayout", () => ({
  default: (page: React.ReactNode) => page,
}));

vi.mock("@/components/layouts/PatientTopMenuLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/patient-documents/PatientDocuments", () => ({
  default: () => null,
}));

const mocks = vi.hoisted(() => ({
  patient: undefined as unknown,
}));

vi.mock("@sabai/sdk/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sabai/sdk/hooks")>();
  return {
    ...actual,
    saBaiAPIEndpointsPatientsGetEndpointQueryOptions: () => ({
      queryKey: ["patient"],
      queryFn: () => Promise.resolve(mocks.patient),
      initialData: mocks.patient,
      staleTime: Infinity,
    }),
    saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions: () => ({
      queryKey: ["patient-visits"],
      queryFn: () => Promise.resolve({ visits: [] }),
      initialData: { visits: [] },
      staleTime: Infinity,
    }),
  };
});

function birthdateYearsAgo(years: number) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  date.setDate(date.getDate() - 2);
  return date.toISOString();
}

describe("ConsultsPage header", () => {
  beforeEach(() => {
    (useRouter as ReturnType<typeof vi.fn>).mockReturnValue({
      isReady: true,
      query: { patientId: "p1" },
      push: vi.fn(),
    });
  });

  test.each([
    ["male", "Male"],
    ["female", "Female"],
  ])("shows the name with ID, age and %s sex", (gender, label) => {
    mocks.patient = {
      id: "p1",
      displayId: "PC0012",
      name: "John Doe",
      gender,
      dateOfBirth: birthdateYearsAgo(30),
      drugAllergy: "None",
    };
    renderWithQueryClient(<ConsultsPage />);

    expect(
      screen.getByRole("heading", { name: "Consult — John Doe (PC0012)" }),
    ).toBeInTheDocument();
    expect(screen.getByText(`30 yrs • ${label}`)).toBeInTheDocument();
  });
});
