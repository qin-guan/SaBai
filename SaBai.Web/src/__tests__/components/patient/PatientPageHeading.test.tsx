import { render, screen } from "@testing-library/react";
import { PatientPageHeading } from "@/components/patient/PatientPageHeading";

const mocks = vi.hoisted(() => ({ usePatientPhoto: vi.fn() }));

vi.mock("@/lib/api/patientPhoto", () => ({
  usePatientPhoto: mocks.usePatientPhoto,
}));

describe("PatientPageHeading", () => {
  beforeEach(() => {
    mocks.usePatientPhoto.mockReset();
    mocks.usePatientPhoto.mockReturnValue(null);
  });

  it("shows the patient photo beside the title", () => {
    mocks.usePatientPhoto.mockReturnValue("blob:patient-photo");
    render(
      <PatientPageHeading
        patientId="p-1"
        hasPhoto
        patientName="John Doe"
        title="Patient Vitals — John Doe (0001)"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Patient Vitals — John Doe (0001)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "John Doe" })).toHaveAttribute(
      "src",
      "blob:patient-photo",
    );
    expect(mocks.usePatientPhoto).toHaveBeenCalledWith("p-1", true);
  });

  it("falls back to the default avatar when there is no photo", () => {
    render(
      <PatientPageHeading
        patientId="p-2"
        hasPhoto={false}
        patientName="Jane Doe"
        title="Consult — Jane Doe (0002)"
      />,
    );

    expect(screen.getByRole("img", { name: "Jane Doe" })).toHaveAttribute(
      "src",
      "/default-profile.webp",
    );
    expect(mocks.usePatientPhoto).toHaveBeenCalledWith("p-2", false);
  });

  it("renders subtitle and actions when provided", () => {
    render(
      <PatientPageHeading
        patientId="p-1"
        hasPhoto={false}
        patientName="John Doe"
        title="Consult — John Doe (0001)"
        subtitle={<p>30 yrs • Male</p>}
        actions={<button type="button">Documents</button>}
      />,
    );

    expect(screen.getByText("30 yrs • Male")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Documents" }),
    ).toBeInTheDocument();
  });
});
