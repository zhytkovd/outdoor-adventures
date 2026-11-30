
import { requireStaff } from "../../../lib/staffAuth";
import {
  getDashboardStats,
  getRecentRentals,
} from "../../../lib/dashboard/dashboard";

// GET ../dashboard
export async function GET(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const dashboard = await getDashboardStats();
    const recent_rentals = await getRecentRentals();
    return Response.json({
      stats: dashboard,
      recentRentals: recent_rentals,
    });

  } catch (error) {
    console.error("GET /api/dashboard failed:", error);

    return Response.json(
      { error: "Failed to load dashboard." },
      { status: 500 }
    );
  }
}