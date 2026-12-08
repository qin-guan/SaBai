import { saBaiAPIEndpointsReferralsPdfGetEndpoint } from "@sabai/sdk/clients";
import { apiConfig } from "./config";

/** Reads the message out of a ProblemDetails error body fetched as a blob. */
async function errorDetail(data: unknown): Promise<string | null> {
  if (!(data instanceof Blob) || !data.type.includes("json")) return null;
  try {
    const problem = JSON.parse(await data.text()) as {
      detail?: string;
      title?: string;
    };
    return problem.detail ?? problem.title ?? null;
  } catch {
    return null;
  }
}

/**
 * Fetches a referral's PDF (`GET /referrals/{id}/pdf`) through the SDK as a
 * blob. Throws an Error with the API's message when the request fails, e.g.
 * when the referral no longer exists.
 */
export async function fetchReferralPdf(referralId: string): Promise<Blob> {
  const result = (await saBaiAPIEndpointsReferralsPdfGetEndpoint({
    ...apiConfig,
    path: { id: referralId },
    responseType: "blob",
    throwOnError: false,
  })) as unknown as { status: number; data?: unknown };

  if (result.status !== 200 || !(result.data instanceof Blob)) {
    throw new Error(
      (await errorDetail(result.data)) ?? "Failed to download referral PDF.",
    );
  }
  return result.data;
}

/** Saves a blob to the user's device by clicking a temporary download link. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked on the next tick so the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
