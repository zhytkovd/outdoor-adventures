"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/rentals/ui";
import { RentalBadge, headingStyle } from "../InventoryUi";
import type {
  DashboardResponse,
  DashboardRecentRental,
  RentalStatus,
} from "../types";

// MySQL DATE values may arrive as YYYY-MM-DD or an ISO datetime.
function getDateParts(value: string | null) {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function formatDueDate(value: string | null): string {
  const parts = getDateParts(value);
  if (!parts) return "—";

  return new Date(parts.year, parts.month - 1, parts.day).toLocaleDateString(
    "en-US",
    { month: "short", day: "numeric", year: "numeric" },
  );
}

function getRentalStatus(rental: DashboardRecentRental): RentalStatus | null {
  if (rental.status === "approved") return "Trip Reserved";
  if (rental.status === "returned") return "Returned";
  if (rental.status !== "checked_out") return null;

  const parts = getDateParts(rental.checkin_date);
  if (!parts) return null;

  // Compare calendar days, matching the dashboard's 0–3 day due-soon window.
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const due = Date.UTC(parts.year, parts.month - 1, parts.day);
  const daysUntilDue = (due - today) / (24 * 60 * 60 * 1000);

  if (daysUntilDue < 0) return "Overdue";
  if (daysUntilDue <= 3) return "Due Soon";
  return "Active";
}

export function DashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/dashboard", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Failed to load dashboard: ${response.status}`);
        }

        const data: DashboardResponse = await response.json();
        if (!data.stats || !Array.isArray(data.recentRentals)) {
          throw new Error("Invalid dashboard response");
        }

        if (!controller.signal.aborted) setDashboard(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Failed to fetch dashboard:", error);
        setError("Failed to load dashboard. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadDashboard();
    return () => controller.abort();
  }, [refreshKey]);

  if (loading) {
    return (
      <div className="w-full">
        <h1 style={headingStyle} className="mb-6">
          Dashboard
        </h1>
        <p className="p-6 text-center text-text-s">Loading dashboard...</p>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="w-full">
        <h1 style={headingStyle} className="mb-6">
          Dashboard
        </h1>
        <div className="p-6 text-center">
          <p role="alert" className="text-red-600 mb-3">
            {error ?? "Dashboard data is unavailable."}
          </p>
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            className="cursor-pointer rounded-lg border border-border-col px-4 py-2 text-sm text-text-p hover:bg-sage"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const { stats, recentRentals } = dashboard;
  const statCards = [
    { label: "Trip Reserved", count: stats.reserved },
    { label: "Active Rentals", count: stats.active },
    { label: "Due Soon", count: stats.dueSoon },
    { label: "Overdue Rentals", count: stats.overdue },
  ];

  return (
    <div className="w-full">
      <h1 style={headingStyle} className="mb-6">
        Dashboard
      </h1>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {statCards.map(({ label, count }) => (
          <Card key={label} className="p-4 text-center">
            <div className="text-2xl font-semibold text-text-p">
              {Number(count)}
            </div>
            <div className="text-sm text-text-s">{label}</div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="px-5 py-4 border-b border-border-col flex items-center justify-between">
          <h2 className="font-semibold text-text-p">Recent Rentals</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-table-hd text-text-s text-xs">
                <th className="text-left px-5 py-3 font-medium">Student</th>
                <th className="text-left px-5 py-3 font-medium">Gear</th>
                <th className="text-left px-5 py-3 font-medium">Due Date</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {recentRentals.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-6 text-center text-text-s">
                    No recent rentals found.
                  </td>
                </tr>
              ) : (
                recentRentals.map((r, i) => {
                  const status = getRentalStatus(r);

                  return (
                    <tr
                      key={r.reservation_id}
                      className={
                        i < recentRentals.length - 1
                          ? "border-b border-border-col"
                          : ""
                      }
                    >
                      <td className="px-5 py-3 font-medium text-text-p">
                        {r.student}
                      </td>
                      <td className="px-5 py-3 text-text-s">
                        {r.gear || "No gear assigned"}
                      </td>
                      <td className="px-5 py-3 text-text-s text-xs">
                        {formatDueDate(r.checkin_date)}
                      </td>
                      <td className="px-5 py-3">
                        {status ? (
                          <RentalBadge status={status} />
                        ) : (
                          <span className="text-xs text-text-s capitalize">
                            {r.status.replace(/_/g, " ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
