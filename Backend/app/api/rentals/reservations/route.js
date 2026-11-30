import { getStaffAccount } from '../../../../lib/staffAuth';
import {
  getAllReservations,
  createReservationInDb,
  RentalError,
} from '../../../../lib/rentals/reservations';
import { sendRentalEmail, buildReceiptEmail } from '../../../../lib/rentals/email';

export const dynamic = 'force-dynamic';

// GET /api/rentals/reservations
export async function GET() {
  try {
    const reservations = await getAllReservations();
    return Response.json(reservations);
  } catch (error) {
    console.error('GET /api/rentals/reservations failed:', error);
    return Response.json({ error: 'Failed to load reservations.' }, { status: 500 });
  }
}

// POST /api/rentals/reservations
// Creates a new reservation (either self-serve or OAP staff manual reservation)
// and immediately decrements available gear stock.
export async function POST(request) {
  try {
    const body = await request.json();
    const staffAccount = await getStaffAccount(request).catch(() => null);
    const created = await createReservationInDb(body, staffAccount);

    let emailResult = null;
    if (body.sendEmail !== false && created?.user?.email) {
      const { subject, text } = buildReceiptEmail({ reservation: created });
      emailResult = await sendRentalEmail({
        to: created.user.email,
        subject,
        text,
      });
    }

    return Response.json({ ...created, emailResult }, { status: 201 });
  } catch (error) {
    if (error instanceof RentalError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('POST /api/rentals/reservations failed:', error);
    return Response.json({ error: 'Failed to create reservation.' }, { status: 500 });
  }
}
