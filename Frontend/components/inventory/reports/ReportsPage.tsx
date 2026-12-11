"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/rentals/ui";
import { RentalBadge, headingStyle } from "../InventoryUi";
import type { Gear, RentalStatus, ReportsResponse } from "../types";
import { DonorReport, type DonorReportData } from "./DonorReport";

const periods = [
  { key: "all", label: "All time" },
  { key: "month", label: "Last month" },
  { key: "year", label: "Last year" },
  { key: "custom", label: "Custom range" },
] as const;

type ReportPeriod = (typeof periods)[number]["key"];
type ReportTab = "overview" | "rentals" | "gear" | "donors";

type ChartItem = { label: string; count: number; color: string };

const calendarDate = /^\d{4}-\d{2}-\d{2}$/;
const dateLabel = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

function formatDate(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? "—" : dateLabel.format(parsed);
}

function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// The backend stores three status values. Convert checked-out rentals
// to the display labels already supported by RentalBadge.
function displayRentalStatus(
  status: string,
  checkinDate: string | null,
): RentalStatus {
  if (status === "returned") return "Returned";
  if (status === "approved") return "Trip Reserved";

  if (status === "checked_out") {
    const due = checkinDate?.slice(0, 10);
    if (!due) return "Active";

    const now = new Date();
    const today = localDate(now);
    const soon = new Date(now);
    soon.setDate(soon.getDate() + 3);

    if (due < today) return "Overdue";
    if (due <= localDate(soon)) return "Due Soon";
    return "Active";
  }

  return "Trip Reserved";
}

function rentalStatusChart(data: ReportsResponse): ChartItem[] {
  const stats = data.rentalStatusBreakdown;
  return [
    { label: "Trip Reserved", count: Number(stats.reserved), color: "bg-pine" },
    { label: "Active", count: Number(stats.active), color: "bg-pine" },
    { label: "Due Soon", count: Number(stats.dueSoon), color: "bg-moss" },
    { label: "Overdue", count: Number(stats.overdue), color: "bg-clay" },
    { label: "Returned", count: Number(stats.returned), color: "bg-text-s" },
  ];
}

function gearStatusChart(data: ReportsResponse): ChartItem[] {
  const stats = data.gearStatusBreakdown;
  return [
    { label: "Available", count: Number(stats.available), color: "bg-pine" },
    { label: "Rented", count: Number(stats.rented), color: "bg-moss" },
    {
      label: "Maintenance",
      count: Number(stats.maintenance),
      color: "bg-clay",
    },
    { label: "Inactive", count: Number(stats.inactive), color: "bg-text-s" },
  ];
}

function BarChart({ data }: { data: ChartItem[] }) {
  const max = Math.max(...data.map((item) => item.count), 1);
  return (
    <div className="space-y-3">
      {data.map((item) => (
        <div key={item.label} className="flex items-center gap-3">
          <div className="w-24 text-xs text-text-s text-right shrink-0">
            {item.label}
          </div>
          <div className="flex-1 bg-table-hd rounded-full h-5 overflow-hidden">
            <div
              className={`${item.color} h-full rounded-full transition-all duration-500 flex items-center justify-end pr-2`}
              style={{ width: `${(item.count / max) * 100}%` }}
            >
              {item.count > 0 && (
                <span className="text-xs text-white font-medium">
                  {item.count}
                </span>
              )}
            </div>
          </div>
          {item.count === 0 && <span className="text-xs text-text-dis">0</span>}
        </div>
      ))}
    </div>
  );
}

export function ReportsPage({ gear }: { gear: Gear[] }) {
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");
  const [period, setPeriod] = useState<ReportPeriod>("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [data, setData] = useState<(ReportsResponse & DonorReportData) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  const customIncomplete = period === "custom" && (!start || !end);
  const customInvalid =
    period === "custom" &&
    !customIncomplete &&
    (!calendarDate.test(start) || !calendarDate.test(end));
  const customReversed =
    period === "custom" && !customIncomplete && !customInvalid && start > end;
  const validFilters = !customIncomplete && !customInvalid && !customReversed;
  const loadDonorsWithoutRentalFilters = activeTab === "donors" && !validFilters;

  useEffect(() => {
    if (!validFilters && !loadDonorsWithoutRentalFilters) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadReports() {
      setLoading(true);
      setError(null);
      setData(null);

      const params = new URLSearchParams({
        period: loadDonorsWithoutRentalFilters ? "all" : period,
      });
      if (!loadDonorsWithoutRentalFilters && period === "custom") {
        params.set("startDate", start);
        params.set("endDate", end);
      }

      try {
        const response = await fetch(`/api/reports?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(
            body?.error ?? `Failed to load reports (${response.status})`,
          );
        }

        const result: ReportsResponse & DonorReportData = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error("Failed to fetch reports:", err);
          setError(
            err instanceof Error ? err.message : "Failed to load reports.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadReports();
    return () => controller.abort();
  }, [period, start, end, validFilters, loadDonorsWithoutRentalFilters, retry]);

  // The existing gear endpoint supplies category labels; demand totals come from Reports API.
  const categoriesByGearId = new Map(
    gear.map((item) => [item.id, item.category]),
  );

  return (
    <div className="w-full">
      <h1 style={headingStyle} className="mb-6">
        Reports
      </h1>

      <div className="flex flex-wrap gap-1 mb-6 bg-table-hd rounded-lg p-1 w-fit">
        {(["overview", "rentals", "gear", "donors"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className="seg-btn capitalize"
            data-active={activeTab === tab}
            aria-pressed={activeTab === tab}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab !== "donors" && (
        <>
          <Card className="space-y-3 p-4 mb-5">
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-text-p">
                Rental period
              </legend>
              <div className="flex w-fit flex-wrap gap-1 rounded-lg bg-table-hd p-1">
                {periods.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    className="seg-btn"
                    data-active={period === option.key}
                    aria-pressed={period === option.key}
                    onClick={() => setPeriod(option.key)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {period === "custom" && (
                <div className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm text-text-p">
                    Start date
                    <input
                      type="date"
                      max="9999-12-31"
                      value={start}
                      onChange={(event) => setStart(event.target.value)}
                      className="rounded-lg border border-border-col bg-surface px-3 py-2 focus:border-pine"
                    />
                  </label>
                  <label className="grid gap-1 text-sm text-text-p">
                    End date
                    <input
                      type="date"
                      max="9999-12-31"
                      value={end}
                      onChange={(event) => setEnd(event.target.value)}
                      className="rounded-lg border border-border-col bg-surface px-3 py-2 focus:border-pine"
                    />
                  </label>
                </div>
              )}
            </fieldset>
            {customIncomplete && (
              <p className="text-sm text-text-s">
                Choose both dates to show rental activity.
              </p>
            )}
            {customInvalid && (
              <p role="alert" className="text-sm text-clay">
                Enter dates with a four-digit year.
              </p>
            )}
            {customReversed && (
              <p role="alert" className="text-sm text-clay">
                End date must be on or after the start date.
              </p>
            )}
            {validFilters && period === "custom" && (
              <p role="status" className="text-sm text-text-s">
                Rentals starting {formatDate(start)} through {formatDate(end)}.
              </p>
            )}
            <p className="text-xs text-text-dis">
              Rental history and demand use the selected checkout period.
              Current gear status and active users are live totals.
            </p>
          </Card>

          {validFilters && loading && (
            <p role="status" className="text-sm text-text-s">
              Loading reports...
            </p>
          )}
          {validFilters && !loading && error && (
            <div role="alert" className="space-y-2">
              <p className="text-sm text-clay">{error}</p>
              <button
                type="button"
                className="seg-btn"
                onClick={() => setRetry((value) => value + 1)}
              >
                Retry
              </button>
            </div>
          )}
        </>
      )}

      {activeTab === "overview" && validFilters && !loading && data && (
        <div className="space-y-5">
          {Number(data.rentalStats.totalRentals) === 0 && (
            <p role="status" className="text-sm text-text-s">
              No rentals started in this period.
            </p>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              {
                label: "Total Rentals",
                value: data.rentalStats.totalRentals,
                sub: "started in period",
              },
              {
                label: "Unique Items",
                value: data.rentalStats.uniqueItems,
                sub: "gear records rented",
              },
              {
                label: "Avg. Duration",
                value:
                  Number(data.rentalStats.totalRentals) === 0
                    ? "—"
                    : `${Number(data.rentalStats.averageDuration).toFixed(1)}d`,
                sub: "per rental",
              },
              {
                label: "Active Now",
                value:
                  Number(data.rentalStatusBreakdown.active) +
                  Number(data.rentalStatusBreakdown.dueSoon) +
                  Number(data.rentalStatusBreakdown.overdue),
                sub: "checked out from period",
              },
              {
                label: "Active Users",
                value: data.activeUsers,
                sub: "students with gear out",
              },
            ].map((stat) => (
              <Card key={stat.label} className="p-4 text-center">
                <div className="text-2xl font-bold text-text-p">
                  {stat.value}
                </div>
                <div className="text-xs font-semibold text-text-p mt-1">
                  {stat.label}
                </div>
                <div className="text-xs text-text-dis">{stat.sub}</div>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Card className="p-5">
              <h3 className="font-semibold text-text-p mb-4 text-sm uppercase">
                Rental Status
              </h3>
              <BarChart data={rentalStatusChart(data)} />
            </Card>
            <Card className="p-5">
              <h3 className="font-semibold text-text-p mb-4 text-sm uppercase">
                Current Gear Status
              </h3>
              <BarChart data={gearStatusChart(data)} />
            </Card>
          </div>
        </div>
      )}

      {activeTab === "rentals" && validFilters && !loading && data && (
        <div className="space-y-5">
          <Card className="p-5">
            <h3 className="font-semibold text-text-p mb-4 text-sm uppercase">
              Rental Status Breakdown
            </h3>
            <BarChart data={rentalStatusChart(data)} />
          </Card>

          <Card>
            <div className="px-5 py-4 border-b border-border-col">
              <h3 className="font-semibold text-text-p text-sm uppercase">
                Rental History
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-table-hd text-text-s text-xs">
                    <th className="text-left px-5 py-3 font-medium">Student</th>
                    <th className="text-left px-5 py-3 font-medium">Gear</th>
                    <th className="text-left px-5 py-3 font-medium">
                      Checkout
                    </th>
                    <th className="text-left px-5 py-3 font-medium">Due</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rentalHistory.map((rental, i) => (
                    <tr
                      key={rental.reservation_id}
                      className={
                        i < data.rentalHistory.length - 1
                          ? "border-b border-border-col"
                          : ""
                      }
                    >
                      <td className="px-5 py-3 font-medium text-text-p">
                        {rental.student}
                      </td>
                      <td className="px-5 py-3 text-text-s">
                        {rental.gear ?? "—"}
                      </td>
                      <td className="px-5 py-3 text-text-s text-xs">
                        {formatDate(rental.checkout_date)}
                      </td>
                      <td className="px-5 py-3 text-text-s text-xs">
                        {formatDate(rental.checkin_date)}
                      </td>
                      <td className="px-5 py-3">
                        <RentalBadge
                          status={displayRentalStatus(
                            rental.status,
                            rental.checkin_date,
                          )}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.rentalHistory.length === 0 && (
              <p className="p-5 text-sm text-text-s">
                No rental history for this period.
              </p>
            )}
          </Card>
        </div>
      )}

      {activeTab === "gear" && validFilters && !loading && data && (
        <div className="space-y-5">
          <Card className="p-5">
            <h3 className="font-semibold text-text-p mb-4 text-sm uppercase">
              Current Gear Status Breakdown
            </h3>
            <BarChart data={gearStatusChart(data)} />
          </Card>

          <Card>
            <div className="px-5 py-4 border-b border-border-col">
              <h3 className="font-semibold text-text-p text-sm uppercase">
                Most Rented Gear
              </h3>
              <p className="text-xs text-text-dis mt-1">
                Ranked by reservations containing each gear record.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-table-hd text-text-s text-xs">
                    <th className="text-left px-5 py-3 font-medium">Item</th>
                    <th className="text-left px-5 py-3 font-medium">
                      Category
                    </th>
                    <th className="text-left px-5 py-3 font-medium">
                      Times Rented
                    </th>
                    <th className="text-left px-5 py-3 font-medium">
                      Units Rented
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.gearDemand.mostRented.map((item, i) => (
                    <tr
                      key={item.gear_id}
                      className={
                        i < data.gearDemand.mostRented.length - 1
                          ? "border-b border-border-col"
                          : ""
                      }
                    >
                      <td className="px-5 py-3 font-medium text-text-p">
                        {item.name}
                      </td>
                      <td className="px-5 py-3 text-text-s">
                        {categoriesByGearId.get(item.gear_id) ?? "—"}
                      </td>
                      <td className="px-5 py-3 text-text-p font-medium">
                        {item.timesRented}
                      </td>
                      <td className="px-5 py-3 text-text-p">
                        {item.unitsRented}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.gearDemand.mostRented.length === 0 && (
              <p className="p-5 text-sm text-text-s">No gear in inventory.</p>
            )}
          </Card>

          <Card>
            <div className="px-5 py-4 border-b border-border-col">
              <h3 className="font-semibold text-text-p text-sm uppercase">
                Least Rented Gear
              </h3>
              <p className="text-xs text-text-dis mt-1">
                Ranked by lowest rental frequency, including gear never rented.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-table-hd text-text-s text-xs">
                    <th className="text-left px-5 py-3 font-medium">Item</th>
                    <th className="text-left px-5 py-3 font-medium">
                      Category
                    </th>
                    <th className="text-left px-5 py-3 font-medium">
                      Times Rented
                    </th>
                    <th className="text-left px-5 py-3 font-medium">
                      Units Rented
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {data.gearDemand.leastRented.map((item, i) => (
                    <tr
                      key={item.gear_id}
                      className={
                        i < data.gearDemand.leastRented.length - 1
                          ? "border-b border-border-col"
                          : ""
                      }
                    >
                      <td className="px-5 py-3 font-medium text-text-p">
                        {item.name}
                      </td>
                      <td className="px-5 py-3 text-text-s">
                        {categoriesByGearId.get(item.gear_id) ?? "—"}
                      </td>
                      <td className="px-5 py-3 text-text-p font-medium">
                        {item.timesRented}
                      </td>
                      <td className="px-5 py-3 text-text-p">
                        {item.unitsRented}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.gearDemand.leastRented.length === 0 && (
              <p className="p-5 text-sm text-text-s">No gear in inventory.</p>
            )}
          </Card>
        </div>
      )}

      {activeTab === "donors" && (
        <DonorReport
          data={data}
          loading={loading}
          loadError={error}
          reload={() => {
            setLoading(true);
            setRetry((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}
