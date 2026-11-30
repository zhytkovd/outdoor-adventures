import { getStaffAccount } from '../../../../../lib/staffAuth';
import { markGearReadyInDb, RentalError } from '../../../../../lib/rentals/reservations';

export const dynamic = 'force-dynamic';

// PATCH /api/rentals/items/[id]
// Marks flagged gear as cleaned/repaired and restores held maintenance_count
// units back to available stock in `gear`.
export async function PATCH(request, context) {
  try {
    const params = await Promise.resolve(context?.params || {});
    const gearId = decodeURIComponent(params.id || '');
    const body = await request.json().catch(() => ({}));
    const staffAccount = await getStaffAccount(request).catch(() => null);

    const result = await markGearReadyInDb(gearId, staffAccount, body.staffId);
    return Response.json(result);
  } catch (error) {
    if (error instanceof RentalError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('PATCH /api/rentals/items/[id] failed:', error);
    return Response.json({ error: 'Failed to update gear item.' }, { status: 500 });
  }
}
