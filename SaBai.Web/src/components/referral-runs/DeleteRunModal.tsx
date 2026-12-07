import Modal from "@/components/interactive/Modal";
import { Button } from "@/components/interactive/Button/Button";
import { formatRunDate, formatRunTime } from "@/lib/utils/referralRun";
import type { ReferralRun } from "./types";

export default function DeleteRunModal({
  run,
  onConfirm,
  onCancel,
  isDeleting = false,
}: {
  run: ReferralRun;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting?: boolean;
}) {
  return (
    <Modal title="Confirm Deletion?" onClose={onCancel}>
      <table>
        <tbody>
          <tr>
            <td className="pr-4">Date:</td>
            <td>{formatRunDate(run.date)}</td>
          </tr>
          <tr>
            <td>Time:</td>
            <td>{formatRunTime(run.time)}</td>
          </tr>
          <tr>
            <td>Active:</td>
            <td>{run.isAcceptingNewReferrals ? "Yes" : "No"}</td>
          </tr>
          <tr>
            <td>Referrals:</td>
            <td>{run.referralCount}</td>
          </tr>
        </tbody>
      </table>
      {run.referralCount > 0 && (
        <p className="mt-3 text-sm text-slate-600">
          A run with referrals scheduled on it cannot be deleted. Stop it
          accepting new referrals instead.
        </p>
      )}
      <div className="mt-6 flex flex-row gap-2">
        <Button
          onClick={onCancel}
          colour="red"
          title="Cancel"
          className="w-full"
        />
        <Button
          onClick={onConfirm}
          colour="emerald"
          disabled={isDeleting}
          title={isDeleting ? "Deleting..." : "Confirm"}
          className="w-full"
        />
      </div>
    </Modal>
  );
}
