import {
  computed,
  inject,
  provide,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from "vue";
import { useQuery } from "@tanstack/vue-query";
import { getClassicQueryClient } from "~/classic/lib/api/queryClient";
import { saBaiAPIEndpointsVillageCodesListGetEndpointQueryOptions } from "#classic/sdk-hooks";
import type { SaBaiAPIEndpointsVillageCodesListGetItem } from "@sabai/sdk/types";
import { apiConfig } from "~/classic/lib/api/config";
import { useSaveOnWrite } from "~/classic/hooks/useSaveOnWrite";

/**
 * The village chosen in the sidebar, and the list of visible villages.
 *
 *   provideVillageCode(): VillageCodeContextValue     – call once, in the layout
 *   useVillageCode(): VillageCodeContextValue         – throws outside the layout
 *
 * VillageCodeContextValue = { selectedVillageCodeId: ComputedRef<string | null>,
 * setSelectedVillageCodeId(id: string | null): void,
 * villageCodes: ComputedRef<VillageCode[] | undefined>, isLoading: Ref<boolean>,
 * isError: Ref<boolean>, error: Ref<unknown> }
 */
export type VillageCode = SaBaiAPIEndpointsVillageCodesListGetItem;

interface VillageCodeContextValue {
  selectedVillageCodeId: ComputedRef<string | null>;
  setSelectedVillageCodeId: (id: string | null) => void;
  villageCodes: ComputedRef<VillageCode[] | undefined>;
  isLoading: Ref<boolean>;
  isError: Ref<boolean>;
  error: Ref<unknown>;
}

const VillageCodeContext: InjectionKey<VillageCodeContextValue> =
  Symbol("VillageCodeContext");

export function provideVillageCode(): VillageCodeContextValue {
  const { data, isLoading, isError, error } = useQuery(
    saBaiAPIEndpointsVillageCodesListGetEndpointQueryOptions(
      { query: { includeHidden: false } },
      apiConfig,
    ),
    // Named explicitly: the layout that calls this also provides the client,
    // and a component cannot inject what it provides itself.
    getClassicQueryClient(),
  );

  const villageCodes = computed(() => data.value?.villageCodes);

  const [villageState, setVillageState] = useSaveOnWrite<{
    selectedVillageCodeId: string | null;
  }>("villageCodeState", { selectedVillageCodeId: null }, [], 0);

  const selectedVillageCodeId = computed(
    () => villageState.value.selectedVillageCodeId,
  );

  const setSelectedVillageCodeId = (id: string | null) => {
    setVillageState({ selectedVillageCodeId: id });
  };

  // A hidden/deleted village drops out of the (visible-only) list, so clear it from storage
  watch(
    [villageCodes, selectedVillageCodeId],
    () => {
      if (
        villageCodes.value &&
        selectedVillageCodeId.value !== null &&
        !villageCodes.value.some((v) => v.id === selectedVillageCodeId.value)
      ) {
        setSelectedVillageCodeId(null);
      }
    },
    { immediate: true },
  );

  const context: VillageCodeContextValue = {
    selectedVillageCodeId,
    setSelectedVillageCodeId,
    villageCodes,
    isLoading,
    isError,
    error,
  };
  provide(VillageCodeContext, context);
  return context;
}

export function useVillageCode() {
  const context = inject(VillageCodeContext, undefined);
  if (context === undefined) {
    throw new Error("useVillageCode must be used within a VillageCodeProvider");
  }
  return context;
}
