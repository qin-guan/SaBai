import { useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { HiOutlinePencilSquare, HiOutlinePlus } from "react-icons/hi2";
import {
  saBaiAPIEndpointsDentalReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsDentalReferralsListGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpointMutationOptions,
} from "@sabai/sdk/hooks";
import type { SaBaiAPIEndpointsReferralsListByConsultGetResponse as DentalReferral } from "@sabai/sdk/types";
import { clsx } from "clsx";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Button } from "@/components/interactive/Button/Button";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  REFERRAL_PRIORITIES,
  REFERRAL_PRIORITY_LABELS,
  type ReferralPriority,
} from "@/lib/constants/referralPriorities";
import { REFERRED_FOR } from "./dentalOptions";

const OTHER = "Other";
const REASON_MAX = 2000;
const NOTES_MAX = 2000;
const FACILITY_MAX = 255;

const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";

type Draft = {
  /** One of the REFERRED_FOR values, or "" when none is chosen yet. */
  reason: string;
  /** The reason typed in when `reason` is "Other". */
  otherReason: string;
  priority: ReferralPriority | "";
  notes: string;
  facility: string;
};

const EMPTY_DRAFT: Draft = {
  reason: "",
  otherReason: "",
  priority: "",
  notes: "",
  facility: "",
};

/** The reason text of a saved referral as the chips show it; unknown text is "Other". */
function draftFromReferral(referral: DentalReferral): Draft {
  const preset = REFERRED_FOR.find(
    (option) =>
      option.value !== OTHER &&
      option.value.toLowerCase() === referral.referredFor.toLowerCase(),
  );
  return {
    reason: preset ? preset.value : OTHER,
    otherReason: preset
      ? ""
      : referral.referredFor.toLowerCase() === OTHER.toLowerCase()
        ? ""
        : referral.referredFor,
    priority: referral.priority ?? "",
    notes: referral.referralNotes ?? "",
    facility: referral.recommendedFacility ?? "",
  };
}

/** What the API takes: the chosen reason, or what was typed for "Other". */
export function referredForText(draft: Draft) {
  return draft.reason === OTHER
    ? draft.otherReason.trim() || OTHER
    : draft.reason;
}

function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { label: string; value: T }[];
  value: T | "";
  onChange: (value: T | "") => void;
}) {
  return (
    <div role="radiogroup" aria-label={label}>
      <span className="mb-1 block text-xs font-semibold text-slate-700">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected ? "" : option.value)}
              className={clsx(
                "rounded-full border px-3 py-1 text-xs transition",
                selected
                  ? "border-indigo-700 bg-indigo-700 font-semibold text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1 block text-xs font-semibold text-slate-700"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * The fields of one referral. Not a <form>: the editor sits inside the dental
 * consultation's form, so Enter is swallowed instead of submitting that one.
 */
function ReferralEditor({
  initial,
  submitLabel,
  isSaving,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  submitLabel: string;
  isSaving: boolean;
  onSubmit: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.key === "Enter" &&
      (event.target as HTMLElement).tagName === "INPUT"
    ) {
      event.preventDefault();
    }
  };

  return (
    <div
      role="group"
      aria-label="Dental referral details"
      onKeyDown={onKeyDown}
      className="space-y-4 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4"
    >
      <Chips
        label="Referred for"
        options={REFERRED_FOR}
        value={draft.reason}
        onChange={(value) => set("reason", value)}
      />
      {draft.reason === OTHER && (
        <Field id="dental-referral-other" label="Referred for (other)">
          <input
            id="dental-referral-other"
            value={draft.otherReason}
            maxLength={REASON_MAX}
            onChange={(e) => set("otherReason", e.target.value)}
            placeholder="e.g. Orthodontic assessment"
            className={inputClass}
          />
        </Field>
      )}
      <Chips
        label="Priority"
        options={REFERRAL_PRIORITIES.map((value) => ({
          value,
          label: REFERRAL_PRIORITY_LABELS[value],
        }))}
        value={draft.priority}
        onChange={(value) => set("priority", value)}
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="dental-referral-notes" label="Referral notes">
          <input
            id="dental-referral-notes"
            value={draft.notes}
            maxLength={NOTES_MAX}
            onChange={(e) => set("notes", e.target.value)}
            placeholder="e.g. Deep caries, needs restorative treatment"
            className={inputClass}
          />
        </Field>
        <Field id="dental-referral-facility" label="Recommended facility">
          <input
            id="dental-referral-facility"
            value={draft.facility}
            maxLength={FACILITY_MAX}
            onChange={(e) => set("facility", e.target.value)}
            placeholder="e.g. Provincial Dental Clinic"
            className={inputClass}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          colour="emerald"
          title={submitLabel}
          loading={isSaving}
          disabled={!draft.reason}
          onClick={() => onSubmit(draft)}
        />
        <Button
          colour="red"
          title="Cancel"
          disabled={isSaving}
          onClick={onCancel}
        />
      </div>
    </div>
  );
}

function ReferralRow({
  referral,
  onEdit,
}: {
  referral: DentalReferral;
  onEdit: () => void;
}) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0 space-y-0.5 text-sm">
        <p className="font-medium text-slate-900">
          {referral.referredFor}
          {referral.priority && (
            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {REFERRAL_PRIORITY_LABELS[referral.priority]}
            </span>
          )}
        </p>
        {referral.referralNotes && (
          <p className="wrap-break-word text-slate-600">
            {referral.referralNotes}
          </p>
        )}
        {referral.recommendedFacility && (
          <p className="text-slate-500">
            Recommended facility: {referral.recommendedFacility}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit referral for ${referral.referredFor}`}
        className="inline-flex shrink-0 items-center gap-1 self-start rounded p-1 text-sm text-indigo-700 transition hover:bg-indigo-50"
      >
        <HiOutlinePencilSquare className="h-4 w-4" />
        Edit
      </button>
    </li>
  );
}

/**
 * The referrals made from a visit's dental consultation: the same referrals the
 * referrals page lists, with kind Dental. They hang off the saved consultation
 * (`dentalConsultId`), so until it is saved the card says so and adding is off.
 * Each is edited through `PATCH /referrals/{id}/details`, which replaces the
 * reason, notes, priority and facility as a unit.
 */
export function DentalReferrals({
  visitId,
  dentalConsultId,
}: {
  visitId: string;
  /** Id of this visit's saved dental consultation; undefined until it is saved. */
  dentalConsultId: string | undefined;
}) {
  const isSaved = !!dentalConsultId;
  const queryClient = useQueryClient();
  // `new` for the add editor, a referral id for that referral's editor.
  const [editing, setEditing] = useState<string | null>(null);

  const {
    data: referrals,
    isLoading,
    isError,
  } = useQuery({
    ...saBaiAPIEndpointsDentalReferralsListGetEndpointQueryOptions(
      { path: { visitId } },
      apiConfig,
    ),
    enabled: isSaved,
    refetchOnMount: "always",
  });

  const refresh = (referralId?: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsDentalReferralsListGetEndpointQueryKey({
          path: { visitId },
        }),
      }),
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
      }),
      referralId
        ? queryClient.invalidateQueries({
            queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
              path: { id: referralId },
            }),
          })
        : undefined,
    ]);

  const create = useMutation({
    ...saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions(apiConfig),
    onSuccess: async () => {
      await refresh();
      setEditing(null);
      toast.success("Dental referral added");
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Failed to add dental referral")),
  });

  const update = useMutation({
    ...saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: async (_saved, { path }) => {
      await refresh(path.id);
      setEditing(null);
      toast.success("Dental referral saved");
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Failed to save dental referral")),
  });

  // The API clears an optional field that is left out, so send every field.
  const toDetails = (draft: Draft) => ({
    referredFor: referredForText(draft),
    referralNotes: draft.notes.trim() || null,
    priority: draft.priority || null,
    recommendedFacility: draft.facility.trim() || null,
  });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-500">
        Referrals for further dental care. They also appear on the referrals
        page.
      </p>

      {!isSaved && (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
        >
          Save this dental consultation before adding referrals. They are linked
          to the saved consultation.
        </p>
      )}

      {isSaved &&
        (isLoading ? (
          <LoadingSpinner message="Loading referrals..." />
        ) : isError ? (
          <p className="text-sm text-red-700">
            Could not load dental referrals.
          </p>
        ) : referrals?.length ? (
          <ul className="divide-y divide-slate-100">
            {referrals.map((referral) =>
              editing === referral.id ? (
                <li key={referral.id} className="py-3">
                  <ReferralEditor
                    initial={draftFromReferral(referral)}
                    submitLabel="Save Referral"
                    isSaving={update.isPending}
                    onSubmit={(draft) =>
                      update.mutate({
                        path: { id: referral.id },
                        body: toDetails(draft),
                      })
                    }
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <ReferralRow
                  key={referral.id}
                  referral={referral}
                  onEdit={() => setEditing(referral.id)}
                />
              ),
            )}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">
            No referrals for this consultation.
          </p>
        ))}

      {editing === "new" && isSaved && (
        <ReferralEditor
          initial={EMPTY_DRAFT}
          submitLabel="Save Referral"
          isSaving={create.isPending}
          onSubmit={(draft) =>
            create.mutate({
              body: {
                dentalConsultId,
                ...toDetails(draft),
              },
            })
          }
          onCancel={() => setEditing(null)}
        />
      )}

      <Button
        colour="emerald"
        title="Add Referral"
        icon={<HiOutlinePlus className="h-5 w-5" />}
        disabled={!isSaved || editing === "new"}
        onClick={() => setEditing("new")}
        className="self-start"
      />
    </div>
  );
}
