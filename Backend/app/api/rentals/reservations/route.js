import { requireStaff } from '../../../../lib/staffAuth';
import { requireRenter } from '../../../../lib/rentals/renterAuth';
import {
  getAllReservations,
  createReservationInDb,
  RentalError,
} from '../../../../lib/rentals/reservations';
import { sendRentalEmail, buildReceiptEmail } from '../../../../lib/rentals/email';
import { getRentalHours } from '../../../../lib/rentals/hours';

export const dynamic = 'force-dynamic';

// GET /api/rentals/reservations
// Staff-only: returns all reservations with full renter details.
// Renters should use GET /api/rentals/reservations/mine (their own) or
// GET /api/rentals/reservations/lookup?id=R001 (privacy-safe status lookup).
export async function GET(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const reservations = await getAllReservations();
    return Response.json(reservations);
  } catch (error) {
    console.error('GET /api/rentals/reservations failed:', error);
    return Response.json({ error: 'Failed to load reservations.' }, { status: 500 });
  }
}

// POST /api/rentals/reservations
// Creates a new reservation (either renter self-serve or OAP staff manual reservation)
// and immediately decrements available gear stock.
// - Manual reservations (body.isManual === true) require a verified staff session cookie.
// - Self-serve reservations require a verified renter session cookie and bind the
//   reservation to that session's B#/email/role.
export async function POST(request) {
  try {
    const body = await request.json();

    let staffAccount = null;
    let renterAccount = null;

    if (body.isManual === true) {
      const { account, denied } = await requireStaff(request);
      if (denied) return denied;
      staffAccount = account;
    } else {
      const { renter, denied } = await requireRenter(request);
      if (denied) return denied;
      renterAccount = renter;
    }

    const created = await createReservationInDb(body, staffAccount, renterAccount);

    let emailResult = null;
    if (body.sendEmail !== false && created?.user?.email) {
      const hours = await getRentalHours();
      const { subject, text } = buildReceiptEmail({
        reservation: created,
        hoursLabel: hours.label,
      });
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
