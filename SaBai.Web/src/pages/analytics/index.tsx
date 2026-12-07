import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { saBaiAPIEndpointsAnalyticsDailyGetEndpointQueryOptions } from "@sabai/sdk/hooks";
import PageHeader from "@/components/PageHeader";
import LoadingSpinner from "@/components/LoadingSpinner";
import DailyBarChart from "@/components/analytics/DailyBarChart";
import DailyTable from "@/components/analytics/DailyTable";
import DiagnosisTable from "@/components/analytics/DiagnosisTable";
import RangePicker, {
  type DateRange,
} from "@/components/analytics/RangePicker";
import SummaryTiles from "@/components/analytics/SummaryTiles";
import { apiConfig } from "@/lib/api/config";
import {
  browserUtcOffsetMinutes,
  lastDays,
  rangeError,
} from "@/lib/utils/analytics";

function AnalyticsPage() {
  const [range, setRange] = useState<DateRange>(() => lastDays(14));
  const invalid = rangeError(range.from, range.to) !== null;
  // Fixed per page load, so the query key stays stable.
  const utcOffsetMinutes = useMemo(() => browserUtcOffsetMinutes(), []);

  const { data, isLoading, isError, isFetching } = useQuery({
    ...saBaiAPIEndpointsAnalyticsDailyGetEndpointQueryOptions(
      { query: { ...range, utcOffsetMinutes } },
      apiConfig,
    ),
    enabled: !invalid,
    // Keep the last result on screen while a new range loads.
    placeholderData: (previous) => previous,
  });

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-7xl">
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Analytics" }]}
          title="Analytics"
          description="How many patients came through each station, day by day."
        />
        <RangePicker value={range} onChange={setRange} />
        {isError && !data ? (
          <p className="p-12 text-center text-red-500">
            Failed to load analytics. You may not have access to this page.
          </p>
        ) : isLoading || !data ? (
          invalid ? null : (
            <LoadingSpinner message="Loading analytics..." className="p-12" />
          )
        ) : (
          <div
            aria-busy={isFetching}
            className={isFetching ? "opacity-60" : ""}
          >
            <SummaryTiles totals={data.totals} />
            <DailyBarChart days={data.days} />
            <DiagnosisTable categories={data.diagnosisCategories} />
            <DailyTable days={data.days} totals={data.totals} />
          </div>
        )}
      </div>
    </div>
  );
}

export default AnalyticsPage;
