import { requireRenter } from '../../../../../lib/rentals/renterAuth';
import { getReservationsByUser } from '../../../../../lib/rentals/reservations';

export const dynamic = 'force-dynamic';

// GET /api/rentals/reservations/mine
// Renter-only: returns only the reservations belonging to the signed-in renter session.
export async function GET(request) {
  const { renter, denied } = await requireRenter(request);
  if (denied) return denied;

  try {
    const reservations = await getReservationsByUser(renter.bNumber);
    return Response.json(reservations);
  } catch (error) {
    console.error('GET /api/rentals/reservations/mine failed:', error);
    return Response.json({ error: 'Failed to load your reservations.' }, { status: 500 });
  }
}
