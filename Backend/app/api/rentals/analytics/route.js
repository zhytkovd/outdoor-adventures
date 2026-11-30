import { getRentalUserAnalytics, RentalError } from '../../../../lib/rentals/reservations';

export const dynamic = 'force-dynamic';

// GET /api/rentals/analytics?start=YYYY-MM-DD&end=YYYY-MM-DD
// Returns active renter metrics and unique renters count for a chosen date window.
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('start') || null;
    const endDate = searchParams.get('end') || null;

    const analytics = await getRentalUserAnalytics({ startDate, endDate });
    return Response.json(analytics);
  } catch (error) {
    if (error instanceof RentalError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('GET /api/rentals/analytics failed:', error);
    return Response.json({ error: 'Failed to load rental user analytics.' }, { status: 500 });
  }
}
