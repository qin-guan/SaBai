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
  patientContactNo: "012 345 678",
  patientHasPoorCard: true,
  patientHasBS2Card: false,
  patientHasSabaiCard: false,
  villageCode: "SB",
  villageColorHex: "#ff0000",
  referredFor: "Chronic",
  referralSummary: "",
  referralNotes: "",
  patientCode: "SB0012",
} as ReferralOverview;

describe("ReferralOverviewSection", () => {
  it("shows the age under the patient's name and in its own row", () => {
    renderWithQueryClient(<ReferralOverviewSection referral={REFERRAL} />);

    expect(screen.getByText("30 yrs")).toBeInTheDocument();
    const ageRow = screen.getByText("Age").parentElement!;
    expect(within(ageRow).getByText("30 years")).toBeInTheDocument();
  });

  it("no longer repeats the age in the date of birth row", () => {
    renderWithQueryClient(<ReferralOverviewSection referral={REFERRAL} />);

    const dobRow = screen.getByText("Date of Birth").parentElement!;
    expect(dobRow).toHaveTextContent(DATE_OF_BIRTH.toLocaleDateString());
    expect(dobRow).not.toHaveTextContent(/years/);
  });
});
