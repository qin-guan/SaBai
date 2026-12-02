import { useState } from "react";
import toast from "react-hot-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsOrdersUpdatePatchEndpointMutationOptions,
  saBaiAPIEndpointsPharmacyOrdersGetEndpointQueryKey,
} from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import type { ResolvedOrderStatus } from "@/lib/constants/order";
import {
  allocationBrands,
  formatExpiry,
  type PendingOrder,
} from "@/lib/utils/pendingOrders";
import RejectConfirmModal from "./RejectConfirmModal";

/**
 * One pending prescription with buttons to approve (dispense its reserved
 * stock) or reject it (cancel it, returning its reserved stock to the shelf).
 * Rejecting asks for confirmation first.
 */
export function PendingOrderItem({ order }: { order: PendingOrder }) {
  const [isConfirmingReject, setIsConfirmingReject] = useState(false);
  const queryClient = useQueryClient();
  const resolve = useMutation({
    ...saBaiAPIEndpointsOrdersUpdatePatchEndpointMutationOptions(apiConfig),
    onSuccess: (_, { body }) => {
      toast.success(
        (body.status as ResolvedOrderStatus) === "DISPENSED"
          ? "Order approved"
          : "Order rejected",
      );
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "The order could not be updated.")),
    // Refresh on error too: a conflict means the list is stale.
    onSettled: async () => {
      setIsConfirmingReject(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsPharmacyOrdersGetEndpointQueryKey(),
        }),
        queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            (queryKey[0] as { url?: string } | undefined)?.url?.startsWith(
              "/medication-stock",
            ) ?? false,
        }),
      ]);
    },
  });

  const setStatus = (status: ResolvedOrderStatus) =>
    resolve.mutate({ path: { id: order.orderId }, body: { status } });

  const medication = order.medicationName || "Unknown medication";
  // An order can draw on several brands of the same active ingredient.
  const brands = allocationBrands(order);
  const unit = order.unitOfMeasurement ? ` ${order.unitOfMeasurement}` : "";

  return (
    <li className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-1 whitespace-normal text-sm text-slate-700">
        <p className="font-semibold text-slate-900">
          {medication}
          {brands.length > 0 && ` (${brands.join(", ")})`}
        </p>
        {order.allocations.length > 0 ? (
          <ul className="space-y-0.5">
            {order.allocations.map((item) => (
              <li key={item.stockId}>
                <p>Expiry: {formatExpiry(item.expiry)}</p>
                <p>Location: {item.location}</p>
                <p>
                  Quantity: {item.quantity}
                  {unit}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-500">
            No stock reserved - {order.quantity}
            {unit}
          </p>
        )}
        {order.isLowStock && <p className="text-amber-700">Low stock</p>}
        <p>
          <span className="font-semibold text-slate-900">
            Dosage instruction:
          </span>{" "}
          {order.dosageInstructions}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          aria-label={`Approve ${medication}`}
          title="Approve"
          disabled={resolve.isPending}
          onClick={() => setStatus("DISPENSED")}
          className="rounded-lg bg-emerald-600 p-3 text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-50"
        >
          Approve
        </button>
        <button
          type="button"
          aria-label={`Reject ${medication}`}
          title="Reject"
          disabled={resolve.isPending}
          onClick={() => setIsConfirmingReject(true)}
          className="rounded-lg bg-red-600 p-3 text-white transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-50"
        >
          Reject
        </button>
      </div>
      {isConfirmingReject && (
        <RejectConfirmModal
          medication={medication}
          quantity={`${order.quantity}${unit}`}
          dosageInstructions={order.dosageInstructions}
          isRejecting={resolve.isPending}
          onCancel={() => setIsConfirmingReject(false)}
          onConfirm={() => setStatus("CANCELLED")}
        />
      )}
    </li>
  );
}
