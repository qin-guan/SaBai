import {
  formatRun,
  formatRunDate,
  formatRunTime,
  fromRunOption,
  groupReferralsByRun,
  NO_RUN,
  runUnavailableReason,
  toApiTime,
  toRunOptions,
  toTimeInputValue,
} from "~/classic/lib/utils/referralRun";

describe("referral run formatting", () => {
  it("formats the day without shifting it by timezone", () => {
    expect(formatRunDate("2026-12-08")).toBe("Tue 8 Dec 2026");
    expect(formatRunDate("2026-01-01")).toBe("Thu 1 Jan 2026");
  });

  it("formats times as 12-hour clock, with or without seconds", () => {
    expect(formatRunTime("09:00:00")).toBe("9:00 AM");
    expect(formatRunTime("09:00")).toBe("9:00 AM");
    expect(formatRunTime("12:00:00")).toBe("12:00 PM");
    expect(formatRunTime("13:30:00")).toBe("1:30 PM");
    expect(formatRunTime("00:15:00")).toBe("12:15 AM");
    expect(formatRun("2026-12-08", "13:00:00")).toBe(
      "Tue 8 Dec 2026 · 1:00 PM",
    );
  });

  it("converts between the time input and API time", () => {
    expect(toTimeInputValue("09:00:00")).toBe("09:00");
    expect(toApiTime("09:00")).toBe("09:00:00");
    expect(toApiTime("09:00:30")).toBe("09:00:30");
  });
});

describe("groupReferralsByRun", () => {
  const ref = (
    id: string,
    runId: string | null,
    date: string | null,
    time: string | null,
  ) => ({ id, referralRunId: runId, runDate: date, runTime: time });

  it("groups by day then run, in departure order, keeping input order within a run", () => {
    const { days, unscheduled } = groupReferralsByRun([
      ref("a", "r3", "2026-12-09", "09:00:00"),
      ref("b", "r2", "2026-12-08", "13:00:00"),
      ref("c", null, null, null),
      ref("d", "r1", "2026-12-08", "09:00:00"),
      ref("e", "r2", "2026-12-08", "13:00:00"),
    ]);

    expect(days.map((d) => d.date)).toEqual(["2026-12-08", "2026-12-09"]);
    expect(days[0].runs.map((r) => r.runId)).toEqual(["r1", "r2"]);
    expect(days[0].runs[1].referrals.map((r) => r.id)).toEqual(["b", "e"]);
    expect(unscheduled.map((r) => r.id)).toEqual(["c"]);
  });

  it("treats a referral missing any run field as unscheduled", () => {
    const { days, unscheduled } = groupReferralsByRun([
      ref("a", "r1", null, "09:00:00"),
    ]);
    expect(days).toEqual([]);
    expect(unscheduled).toHaveLength(1);
  });
});

describe("run picker options", () => {
  const now = new Date(2026, 11, 8, 10, 0); // 8 Dec 2026, local
  const run = (id: string, date: string, accepting = true) => ({
    id,
    date,
    time: "09:00:00",
    isAcceptingNewReferrals: accepting,
  });

  it("explains why a run is unavailable: closed first, then past", () => {
    expect(runUnavailableReason(run("a", "2026-12-08"), now)).toBeNull();
    expect(runUnavailableReason(run("a", "2026-12-20"), now)).toBeNull();
    expect(runUnavailableReason(run("a", "2026-12-07"), now)).toBe("past");
    expect(runUnavailableReason(run("a", "2026-12-20", false), now)).toBe(
      "closed",
    );
    expect(runUnavailableReason(run("a", "2026-12-07", false), now)).toBe(
      "closed",
    );
  });

  it("lists Not scheduled first and disables closed and past runs", () => {
    const options = toRunOptions(
      [
        run("past", "2026-12-01"),
        run("closed", "2026-12-20", false),
        run("open", "2026-12-21"),
      ],
      null,
      now,
    );

    expect(options.map((o) => [o.value, o.disabled])).toEqual([
      [NO_RUN, undefined],
      ["past", true],
      ["closed", true],
      ["open", false],
    ]);
    expect(options[1].label).toBe("Tue 1 Dec 2026 · 9:00 AM (past)");
    expect(options[2].label).toBe("Sun 20 Dec 2026 · 9:00 AM (closed)");
    expect(options[3].label).toBe("Mon 21 Dec 2026 · 9:00 AM");
  });

  it("keeps the run already saved on the referral selectable, labelled", () => {
    const options = toRunOptions(
      [run("closed", "2026-12-20", false)],
      "closed",
      now,
    );
    expect(options[1]).toMatchObject({
      value: "closed",
      disabled: false,
      label: "Sun 20 Dec 2026 · 9:00 AM (closed)",
    });
  });

  it("maps the picker value back to a nullable run id", () => {
    expect(fromRunOption(NO_RUN)).toBeNull();
    expect(fromRunOption("")).toBeNull();
    expect(fromRunOption("run-1")).toBe("run-1");
  });
});
