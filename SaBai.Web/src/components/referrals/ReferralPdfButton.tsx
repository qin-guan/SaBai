import { useState } from "react";
import toast from "react-hot-toast";
import { HiOutlineDocumentText } from "react-icons/hi2";
import { Button } from "@/components/interactive/Button/Button";
import type { ButtonSize } from "@/components/interactive/Button/buttonStyles";
import { fetchReferralPdf, saveBlob } from "@/lib/api/referralPdf";

/**
 * Downloads the referral's PDF report. The PDF is fetched through the SDK
 * (same-origin, so the session cookie authorises it) and saved as a file; an
 * error toast shows if it fails.
 */
export function ReferralPdfButton({
  referralId,
  size = "medium",
  className,
}: {
  referralId: string;
  size?: ButtonSize;
  className?: string;
}) {
  const [isLoading, setIsLoading] = useState(false);

  const download = async () => {
    setIsLoading(true);
    try {
      saveBlob(
        await fetchReferralPdf(referralId),
        `referral-${referralId}.pdf`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to download referral PDF.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Button
      colour="indigo"
      title="Download Referral PDF"
      size={size}
      icon={<HiOutlineDocumentText className="h-5 w-5 shrink-0" />}
      loading={isLoading}
      onClick={download}
      className={className}
    />
  );
}
