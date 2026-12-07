import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/interactive/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import CreateModal from "@/components/medication-stock/CreateModal";
import SplittingModal from "@/components/medication-stock/SplittingModal";
import SearchInput from "@/components/interactive/inputs/SearchInput";
import {
  filterStock,
  stockMedicineDisplay,
} from "@/lib/utils/medication-stock";
import TableCell from "@/components/TableCell";
import TableHeader from "@/components/TableHeader";
import TableRow from "@/components/TableRow";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  saBaiAPIEndpointsMedicationStockUpdatePatchEndpointMutationOptions,
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey,
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryOptions,
} from "@sabai/sdk/hooks";
import { apiConfig } from "@/lib/api/config";
import { getApiErrorMessage } from "@/lib/api/errors";
import Link from "next/link";
import { paths } from "@/utils/paths";
import { SetStateAction, useMemo, useState } from "react";
import clsx from "clsx";
import {
  MedicationStockWithBrandAndActiveIngredient,
  StockStatus,
  stockStatusDropdown,
} from "@/types/medication-stock";
import { FormProvider, SubmitHandler, useForm } from "react-hook-form";
import EditableCell from "@/components/interactive/EditableCell";
import { RHFDropdown } from "@/components/interactive/RHF/RHFDropdown";
import toast from "react-hot-toast";

function Header() {
  const [modalIsOpen, setModalIsOpen] = useState<boolean>(false);

  return (
    <>
      {modalIsOpen && <CreateModal setModalIsOpen={setModalIsOpen} />}
      <PageHeader
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Medication Stock" },
        ]}
        title="Medication Stock"
        description="Manage medication stock."
        actions={
          <Button
            onClick={() => setModalIsOpen(true)}
            title="Add Stock"
            colour="indigo"
          />
        }
      />
    </>
  );
}

function MedicationStockBasePage() {
  const {
    data: stock,
    isLoading,
    isError,
  } = useQuery(
    saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryOptions(apiConfig),
  );

  // The API returns the whole list, so the search filters it here.
  const [searchText, setSearchText] = useState("");
  const search = searchText.trim();
  const filteredStock = useMemo(
    () => (stock ? filterStock(stock, search) : []),
    [stock, search],
  );

  const [splittingStock, setSplittingStock] =
    useState<MedicationStockWithBrandAndActiveIngredient | null>(null);

  function renderContent() {
    if (isError) {
      return <h1 className="text-red-500">An error has occurred!</h1>;
    }

    if (isLoading) {
      return <LoadingSpinner message="Loading stock..." className="p-12" />;
    }

    if (!stock || stock.length === 0) {
      return (
        <div className="p-12 text-center text-slate-500">
          No stock found. Seed the database or add a new record.
        </div>
      );
    }

    if (filteredStock.length === 0) {
      return (
        <div className="p-12 text-center text-slate-500">
          No stock matches your search.
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        {splittingStock && (
          <SplittingModal
            onClose={() => setSplittingStock(null)}
            stock={splittingStock}
          />
        )}
        <table className="min-w-full divide-y divide-slate-200">
          <TableHeader
            headers={[
              "Active Ingredient",
              "Brand",
              "Location",
              "On hand",
              "Reserved",
              "Available",
              "Expiry",
              "State",
              "Remarks",
              "Actions",
            ]}
          />
          <tbody className="bg-white divide-y divide-slate-200">
            {filteredStock.map((item) => (
              <Row
                key={item.id}
                setSplittingStock={setSplittingStock}
                item={item}
              />
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex-1 p-8">
      <Header />
      <SearchInput
        searchText={searchText}
        setSearchText={setSearchText}
        ariaLabel="Search medication stock"
        placeholder="Search ingredient, brand, location or remarks…"
        className="mb-4"
      />
      {renderContent()}
      <div className="mt-8">
        <button
          type="submit"
          className={`mb-2 flex-1 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 mr-3`}
        >
          <Link
            href={paths.medicationBrands()}
            className="group flex items-center p-2 rounded-md"
          >
            <span>Manage Brands</span>
          </Link>
        </button>
        <button
          type="submit"
          className={`flex-1 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 mr-3`}
        >
          <Link
            href={paths.medicationActiveIngredients()}
            className="group flex items-center p-2 rounded-md"
          >
            <span>Manage Active Ingredients</span>
          </Link>
        </button>
      </div>
    </div>
  );
}

// Only able to edit location, stockStatus and remarks.
// All other fields are locked from editing.
type EditFormFields = {
  id: string;
  location: string;
  stockStatus: StockStatus;
  remarks: string;
};

function Row({
  item,
  setSplittingStock,
}: {
  item: MedicationStockWithBrandAndActiveIngredient;
  setSplittingStock: React.Dispatch<
    SetStateAction<MedicationStockWithBrandAndActiveIngredient | null>
  >;
}) {
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const form = useForm<EditFormFields>({
    values: {
      id: item.id,
      location: item.location,
      stockStatus: item.stockStatus,
      remarks: item.remarks ?? "",
    },
  });

  const { isDirty } = form.formState;
  const display = stockMedicineDisplay(item.ingredientName, item.remarks);

  // Expired batches are skipped when orders reserve stock, so flag them.
  // The time is read once on mount, as render must not read the clock.
  const [now] = useState(Date.now);
  const isExpired = new Date(item.expiry).getTime() < now;

  const queryClient = useQueryClient();

  const updateMutation = useMutation({
    ...saBaiAPIEndpointsMedicationStockUpdatePatchEndpointMutationOptions(
      apiConfig,
    ),
    onSuccess: () => {
      toast.success("Successfully updated!");
      queryClient.invalidateQueries({
        queryKey:
          saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey(),
      });
      form.reset();
      setIsEditing(false);
    },
    onError: (err) => {
      console.error(err);
      toast.error(
        getApiErrorMessage(
          err,
          "An error has occurred while updating the stock. Refresh and try again.",
        ),
      );
    },
  });

  const handleSubmit: SubmitHandler<EditFormFields> = async (data) => {
    if (isDirty) {
      updateMutation.mutate({
        path: { id: data.id },
        body: {
          location: data.location,
          stockStatus: data.stockStatus,
          remarks: data.remarks,
        },
      });
    } else {
      toast.error("No fields changed!");
    }
  };

  return (
    <TableRow
      key={item.id}
      className={item.isLowStock ? "bg-red-50 hover:!bg-red-100" : ""}
    >
      <FormProvider {...form}>
        <TableCell>
          <span className="text-sm font-medium text-slate-900">
            {display.name}
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-medium text-slate-900">
            {item.brandName}
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-medium text-slate-900">
            <EditableCell
              isEditing={isEditing}
              name="location"
              type="text"
              value={form.getValues().location}
              label=""
              registerOptions={{
                required: true,
              }}
            />
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-medium text-slate-900">
            {item.quantity}
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-medium text-slate-500">
            {item.reservedQuantity}
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-semibold text-slate-900">
            {item.availableQuantity}
          </span>
        </TableCell>
        {/* `relative` keeps the sr-only text inside the cell. */}
        <TableCell className="relative">
          <span
            className={clsx(
              "text-sm",
              isExpired
                ? "font-bold text-red-700"
                : "font-medium text-slate-900",
            )}
          >
            {new Date(item.expiry).toLocaleDateString()}
            {isExpired && <span className="sr-only"> (expired)</span>}
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-medium text-slate-900">
            {isEditing && item.reservedQuantity === 0 ? (
              <RHFDropdown
                name="stockStatus"
                label=""
                dropdownOptions={stockStatusDropdown}
              />
            ) : isEditing ? (
              <span title="The status stays active while units are reserved for pending orders.">
                {`${form.getValues().stockStatus} (${item.reservedQuantity} reserved)`}
              </span>
            ) : (
              form.getValues().stockStatus
            )}
          </span>
        </TableCell>
        <TableCell className="!whitespace-normal max-w-xs break-words">
          <span className="text-sm font-medium text-slate-900">
            <EditableCell
              isEditing={isEditing}
              name="remarks"
              type="text"
              value={display.remarks}
              label=""
              multiline
            />
          </span>
        </TableCell>
        <TableCell>
          <span className="text-sm font-medium text-slate-900 flex flex-row gap-2">
            {isEditing ? (
              <Button
                onClick={() => {
                  form.handleSubmit(handleSubmit)();
                }}
                colour="emerald"
                title="Save"
                loading={updateMutation.isPending}
              />
            ) : (
              <Button
                onClick={() => setIsEditing(true)}
                colour="emerald"
                title="Edit"
              />
            )}
            {isEditing ? (
              <Button
                onClick={() => {
                  setIsEditing(false);
                  form.reset();
                }}
                colour="red"
                title="Cancel"
              />
            ) : (
              <Button
                onClick={() => setSplittingStock(item)}
                colour="indigo"
                title="Split"
                disabled={item.availableQuantity === 0}
              />
            )}
          </span>
        </TableCell>
      </FormProvider>
    </TableRow>
  );
}

export default MedicationStockBasePage;
