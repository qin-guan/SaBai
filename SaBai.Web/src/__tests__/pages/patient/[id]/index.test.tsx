import PatientPage from "@/pages/patient/[id]";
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

vi.mock("@/components/patient/EditPatientDetailsButton", () => ({
  EditPatientDetailsButton: () => null,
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

function detailValue(label: string) {
  return screen.getByText(label, { selector: "p" }).nextElementSibling;
}

describe("PatientPage", () => {
  beforeEach(() => {
    (useRouter as ReturnType<typeof vi.fn>).mockReturnValue({
      isReady: true,
      query: { id: "1" },
      push: vi.fn(),
    });
    mocks.patient = {
      id: 1,
      displayId: "0001",
      name: "John Doe",
      hasPhoto: false,
      identificationNumber: "",
      contactNo: "",
      gender: "male",
      dateOfBirth: birthdateYearsAgo(30),
      drugAllergy: "None",
      hasPoorCard: false,
      hasBS2Card: false,
      hasSabaiCard: false,
    };
  });

  test("shows age and gender in the overview header", () => {
    renderWithQueryClient(<PatientPage />);

    expect(screen.getByText("30 yrs • Male")).toBeInTheDocument();
    expect(detailValue("Age")).toHaveTextContent("30 years");
    expect(detailValue("Gender")).toHaveTextContent(/^Male$/);
  });

  test("shows the female label in the header", () => {
    mocks.patient = { ...(mocks.patient as object), gender: "female" };
    renderWithQueryClient(<PatientPage />);

    expect(screen.getByText("30 yrs • Female")).toBeInTheDocument();
  });
});
