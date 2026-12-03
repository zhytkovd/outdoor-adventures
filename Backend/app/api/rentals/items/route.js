import { getStaffAccount } from '../../../../lib/staffAuth';
import { getAllItems } from '../../../../lib/rentals/items';

// Always read fresh data from the database; never cache this response.
export const dynamic = 'force-dynamic';

// GET /api/rentals/items: gear and sets for the catalog and the OAP
// Logistics table. Response format: Frontend/README.md §3.2.
// Only includes internal staff edit history when called by an authenticated staff session.
export async function GET(request) {
  try {
    const staffAccount = await getStaffAccount(request).catch(() => null);
    const items = await getAllItems(undefined, { includeHistory: Boolean(staffAccount) });
    return Response.json(items);
  } catch (error) {
    console.error('GET /api/rentals/items failed:', error);
    return Response.json({ error: 'Failed to load items.' }, { status: 500 });
  }
}
