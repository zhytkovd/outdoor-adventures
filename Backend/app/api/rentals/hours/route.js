import { requireStaff } from '../../../../lib/staffAuth';
import {
  getRentalHours,
  saveRentalHours,
  RentalHoursError,
} from '../../../../lib/rentals/hours';

export const dynamic = 'force-dynamic';

// GET /api/rentals/hours
// Public: returns the active Base Camp pickup/return schedule used by renters and staff.
export async function GET() {
  try {
    const hours = await getRentalHours();
    return Response.json(hours);
  } catch (error) {
    console.error('GET /api/rentals/hours failed:', error);
    return Response.json({ error: 'Failed to load rental hours.' }, { status: 500 });
  }
}

// PATCH /api/rentals/hours
// Staff-only: updates Base Camp pickup/return days and hours in `rental_settings`.
export async function PATCH(request) {
  const { account: staffAccount, denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return Response.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    const updated = await saveRentalHours(body, staffAccount);
    return Response.json(updated);
  } catch (error) {
    if (error instanceof RentalHoursError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('PATCH /api/rentals/hours failed:', error);
    return Response.json({ error: 'Failed to update rental hours.' }, { status: 500 });
  }
}
