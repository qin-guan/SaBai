import { screen } from "@testing-library/react";
import { renderWithQueryClient } from "@/__tests__/utils/renderWithQueryClient";
import SidebarLayout from "@/components/layouts/SidebarLayout";

vi.mock("next/router", () => ({
  useRouter: () => ({ pathname: "/", push: vi.fn() }),
}));

vi.mock("@/components/VillageSelector", () => ({
  default: () => <div />,
}));

vi.mock("@/lib/api/session", () => ({
  endSession: vi.fn(),
}));

vi.mock("@/lib/appVersion", () => ({
  getAppVersionLabel: () => "v1.2.3-4-gabcd123",
  getAppVersionTitle: () => "main · abcd123",
}));

describe("SidebarLayout", () => {
  it("shows the build version under Sign out", () => {
    renderWithQueryClient(<SidebarLayout>content</SidebarLayout>);

    const versions = screen.getAllByTestId("app-version");
    expect(versions.length).toBeGreaterThan(0);
    for (const version of versions) {
      expect(version).toHaveTextContent("v1.2.3-4-gabcd123");
      expect(version).toHaveAttribute("title", "main · abcd123");
    }
  });
});
