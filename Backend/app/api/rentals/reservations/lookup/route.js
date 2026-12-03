import { getPublicReservationLookup, parseReservationId } from '../../../../../lib/rentals/reservations';

export const dynamic = 'force-dynamic';

// GET /api/rentals/reservations/lookup?id=R001
// Privacy-safe public status lookup by Reservation ID.
// Never returns renter PII (name, B#, email, delivery location, notes, or staff ID).
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id || !parseReservationId(id)) {
      return Response.json(
        { error: 'Enter a valid Reservation ID (e.g. R001).' },
        { status: 400 }
      );
    }

    const result = await getPublicReservationLookup(id);
    if (!result) {
      return Response.json({ error: 'Reservation not found.' }, { status: 404 });
    }
    return Response.json(result);
  } catch (error) {
    console.error('GET /api/rentals/reservations/lookup failed:', error);
    return Response.json({ error: 'Failed to look up reservation.' }, { status: 500 });
  }
}
