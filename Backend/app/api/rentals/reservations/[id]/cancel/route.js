import { requireRenter } from '../../../../../../lib/rentals/renterAuth';
import {
  cancelPendingReservationByRenter,
  RentalError,
} from '../../../../../../lib/rentals/reservations';

export const dynamic = 'force-dynamic';

// POST /api/rentals/reservations/[id]/cancel
// Renter-only: lets a signed-in renter cancel their own Pending reservation.
export async function POST(request, context) {
  const { renter, denied } = await requireRenter(request);
  if (denied) return denied;

  try {
    const params = await Promise.resolve(context?.params || {});
    const reservationId = decodeURIComponent(params.id || '');
    const updated = await cancelPendingReservationByRenter(reservationId, renter);
    return Response.json({
      ...updated,
      historyEntry: updated.editHistory[updated.editHistory.length - 1],
    });
  } catch (error) {
    if (error instanceof RentalError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('POST /api/rentals/reservations/[id]/cancel failed:', error);
    return Response.json({ error: 'Failed to cancel reservation.' }, { status: 500 });
  }
}
