import { requireStaff } from "../../../lib/staffAuth";

import {
  getRentalStats,
  getRentalStatusBreakdown,
  getGearStatusBreakdown,
  getRentalHistory,
  getGearDemand,
  getActiveUsers,
  getDonors,
  getContributions,
  getDonorStats,
} from "../../../lib/reports/reports";

import {
  buildDateFilter,
  validateDateFilters,
} from "../../../lib/reports/validation";

// GET ../reports
export async function GET(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);

    const filters = {
      period: searchParams.get("period") ?? "all",
      startDate: searchParams.get("startDate"),
      endDate: searchParams.get("endDate"),
    };

    const validateDateFiltersError = validateDateFilters(filters);

    if (validateDateFiltersError) {
      return Response.json(
        { error: validateDateFiltersError },
        { status: 400 },
      );
    }

    const filter = buildDateFilter(filters);

    const rentalStats = await getRentalStats(filter);
    const rentalStatusBreakdown = await getRentalStatusBreakdown(filter);
    const gearStatusBreakdown = await getGearStatusBreakdown();
    const rentalHistory = await getRentalHistory(filter);
    const gearDemand = await getGearDemand(filter);
    const activeUsers = await getActiveUsers();
    const donors = await getDonors();
    const contributions = await getContributions();
    const donorStats = await getDonorStats();

    return Response.json({
      rentalStats,
      rentalStatusBreakdown,
      gearStatusBreakdown,
      rentalHistory,
      gearDemand,
      activeUsers,
      donors,
      contributions,
      donorStats,
    });

  } catch (error) {
    console.error("GET /api/reports failed:", error);

    return Response.json({ error: "Failed to load reports." }, { status: 500 });
  }
}
