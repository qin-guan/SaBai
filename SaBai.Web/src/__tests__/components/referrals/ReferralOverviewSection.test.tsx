import { screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";
import {
  ReferralOverviewSection,
  type ReferralOverview,
} from "@/components/referrals/ReferralOverviewSection";

const DATE_OF_BIRTH = new Date();
DATE_OF_BIRTH.setFullYear(DATE_OF_BIRTH.getFullYear() - 30);
DATE_OF_BIRTH.setDate(DATE_OF_BIRTH.getDate() - 2);

const REFERRAL = {
  patientId: "12",
  patientName: "Alice Tan",
  hasPhoto: false,
  patientDateOfBirth: DATE_OF_BIRTH.toISOString(),
  patientGender: "male",
  patientContactNo: "012 345 678",
  patientHasPoorCard: true,
  patientHasBS2Card: false,
  patientHasSabaiCard: false,
  villageCode: "SB",
  villageColorHex: "#ff0000",
  referredFor: "Chronic",
  referralSummary: "",
  referralNotes: "",
  kind: "Medical",
  priority: null,
  recommendedFacility: null,
  patientCode: "SB0012",
} as ReferralOverview;

describe("ReferralOverviewSection", () => {
  it("shows the age under the patient's name and in its own row", () => {
    renderWithQueryClient(<ReferralOverviewSection referral={REFERRAL} />);

    expect(screen.getByText("30 yrs • Male")).toBeInTheDocument();
    const ageRow = screen.getByText("Age").parentElement!;
    expect(within(ageRow).getByText("30 years")).toBeInTheDocument();
  });

  it("shows the gender in its own row, and Female for a female patient", () => {
    const { unmount } = renderWithQueryClient(
      <ReferralOverviewSection referral={REFERRAL} />,
    );
    expect(
      within(screen.getByText("Gender").parentElement!).getByText("Male"),
    ).toBeInTheDocument();
    unmount();

    renderWithQueryClient(
      <ReferralOverviewSection
        referral={{ ...REFERRAL, patientGender: "female" }}
      />,
    );
    expect(screen.getByText("30 yrs • Female")).toBeInTheDocument();
    expect(
      within(screen.getByText("Gender").parentElement!).getByText("Female"),
    ).toBeInTheDocument();
  });

  it("no longer repeats the age in the date of birth row", () => {
    renderWithQueryClient(<ReferralOverviewSection referral={REFERRAL} />);

    const dobRow = screen.getByText("Date of Birth").parentElement!;
    expect(dobRow).toHaveTextContent(DATE_OF_BIRTH.toLocaleDateString());
    expect(dobRow).not.toHaveTextContent(/years/);
  });

  it("shows the dental badge, priority and recommended facility of a dental referral", () => {
    renderWithQueryClient(
      <ReferralOverviewSection
        referral={{
          ...REFERRAL,
          kind: "Dental",
          priority: "Early",
          recommendedFacility: "Provincial Dental Clinic",
        }}
      />,
    );

    expect(
      within(screen.getByText("Referral Type").parentElement!).getByText(
        "Dental",
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByText("Priority").parentElement!).getByText("Early"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByText("Recommended Facility").parentElement!).getByText(
        "Provincial Dental Clinic",
      ),
    ).toBeInTheDocument();
  });

  it("leaves out priority and facility when a referral has none", () => {
    renderWithQueryClient(<ReferralOverviewSection referral={REFERRAL} />);

    expect(screen.queryByText("Priority")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommended Facility")).not.toBeInTheDocument();
  });
});
