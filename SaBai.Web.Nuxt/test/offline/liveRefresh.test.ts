import { AREA_QUERY_ROOTS, createLiveRefresh, queryRootsForAreas } from "~/offline/liveRefresh";
import { queryKeys } from "~/utils/api";

describe("queryRootsForAreas", () => {
  it("lists the screens that show an area", () => {
    expect(queryRootsForAreas(["eyesight"])).toEqual([["eyesight"], ["patients", "with-latest-visit"]]);
  });

  it.each(["vitals", "eyesight", "dental", "consults", "orders", "referrals", "tags", "village-codes"])(
    "reloads the patient lists when %s change, as each row shows them",
    (area) => {
      expect(queryRootsForAreas([area])).toContainEqual([...queryKeys.patientsWithLatestVisit()]);
    },
  );

  it("drops a root a shorter one already covers", () => {
    const roots = queryRootsForAreas(["patients", "vitals"]) as string[][];
    expect(roots).toContainEqual(["patients"]);
    expect(roots.filter((r) => r[0] === "patients")).toHaveLength(1);
  });

  it("lists a root once when several areas share it", () => {
    const roots = queryRootsForAreas(["orders", "medication"]) as string[][];
    expect(roots.filter((r) => r.join("/") === "pharmacy-orders")).toHaveLength(1);
    expect(roots).toContainEqual(["orders"]);
    expect(roots).toContainEqual(["medication-stock"]);
  });

  it("reloads everything for an area it does not know (a newer server)", () => {
    expect(queryRootsForAreas(["orders", "something-new"])).toBe("all");
  });

  it("is empty for no areas", () => {
    expect(queryRootsForAreas([])).toEqual([]);
  });

  it("only names roots that query keys really start with", () => {
    const keys = [
      queryKeys.villageCodes(),
      queryKeys.patients(),
      queryKeys.patientsWithLatestVisit(),
      queryKeys.patientVitals(1),
      queryKeys.deletedPatients(),
      queryKeys.vitals(1),
      queryKeys.childVitals(1),
      queryKeys.puberty(1),
      queryKeys.eyesight(1),
      queryKeys.dental(1),
      queryKeys.dentalAttachments(1),
      queryKeys.consults(1),
      queryKeys.consult(1),
      queryKeys.referrals(),
      queryKeys.referralPartners(),
      queryKeys.referralRuns(),
      queryKeys.pnLedger(),
      queryKeys.medicationStock(),
      queryKeys.medicationBrands(),
      queryKeys.medicationIngredients(),
      queryKeys.stockChanges("1"),
      queryKeys.medicationHistory(1),
      queryKeys.pharmacyOrders(),
      queryKeys.orderAllocationOptions("1"),
      queryKeys.orders(),
      queryKeys.patientFiles(1),
      queryKeys.tags(),
      queryKeys.staffUsers(),
      queryKeys.staffRoles(),
      queryKeys.notifications(),
    ].map((key) => key.map(String));
    for (const root of Object.values(AREA_QUERY_ROOTS).flat()) {
      const used = keys.some((key) => root.every((part, i) => key[i] === part));
      expect(used, `no query key starts with ${root.join("/")}`).toBe(true);
    }
  });
});

describe("createLiveRefresh", () => {
  function setup() {
    const reload = vi.fn();
    const reloadAll = vi.fn();
    let pending: (() => void) | undefined;
    const refresh = createLiveRefresh({
      reload,
      reloadAll,
      setTimer: (fn) => {
        pending = fn;
        return 1;
      },
      clearTimer: () => {
        pending = undefined;
      },
    });
    const fire = () => {
      const fn = pending;
      pending = undefined;
      fn?.();
    };
    return { refresh, reload, reloadAll, fire, isWaiting: () => pending !== undefined };
  }

  it("waits a moment, then reloads the screens of the area", () => {
    const { refresh, reload, fire } = setup();
    refresh.notify(["eyesight"]);
    expect(reload).not.toHaveBeenCalled();
    fire();
    expect(reload.mock.calls).toEqual([[["eyesight"]], [["patients", "with-latest-visit"]]]);
  });

  it("gathers a burst of notices into one reload per screen", () => {
    const { refresh, reload, fire } = setup();
    refresh.notify(["orders"]);
    refresh.notify(["orders", "medication"]);
    refresh.notify(["orders"]);
    fire();
    const reloaded = reload.mock.calls.map(([root]) => root.join("/"));
    expect(reloaded.filter((r) => r === "orders")).toHaveLength(1);
    expect(reloaded.filter((r) => r === "pharmacy-orders")).toHaveLength(1);
    expect(reloaded).toContain("medication-stock");
  });

  it("starts afresh after reloading", () => {
    const { refresh, reload, fire } = setup();
    refresh.notify(["orders"]);
    fire();
    reload.mockClear();
    refresh.notify(["eyesight"]);
    fire();
    expect(reload.mock.calls).toEqual([[["eyesight"]], [["patients", "with-latest-visit"]]]);
  });

  it("reloads everything on a catch-up, instead of the areas gathered with it", () => {
    const { refresh, reload, reloadAll, fire } = setup();
    refresh.notify(["orders"]);
    refresh.catchUp();
    fire();
    expect(reloadAll).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does nothing for a notice without areas", () => {
    const { refresh, isWaiting } = setup();
    refresh.notify([]);
    expect(isWaiting()).toBe(false);
  });

  it("drops what it gathered when disposed", () => {
    const { refresh, reload, reloadAll, fire, isWaiting } = setup();
    refresh.notify(["orders"]);
    refresh.catchUp();
    refresh.dispose();
    expect(isWaiting()).toBe(false);
    fire();
    expect(reload).not.toHaveBeenCalled();
    expect(reloadAll).not.toHaveBeenCalled();
  });
});
