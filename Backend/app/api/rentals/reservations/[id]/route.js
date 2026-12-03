import { requireStaff } from '../../../../../lib/staffAuth';
import {
  updateReservationInDb,
  RentalError,
} from '../../../../../lib/rentals/reservations';
import { sendRentalEmail, buildDenialEmail } from '../../../../../lib/rentals/email';
import { getRentalHours } from '../../../../../lib/rentals/hours';

export const dynamic = 'force-dynamic';

// PATCH /api/rentals/reservations/[id]
// Staff-only: handles Approve, Deny (with optional denialReason + auto-email), Check Out,
// Check In (updating gear.maintenance_count / condition), and Notes edits.
export async function PATCH(request, context) {
  const { account: staffAccount, denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const params = await Promise.resolve(context?.params || {});
    const reservationId = decodeURIComponent(params.id || '');
    const body = await request.json();

    const updated = await updateReservationInDb(reservationId, body, staffAccount);

    let emailResult = null;
    if (body.status === 'Denied' && body.sendEmail && updated?.user?.email) {
      const hours = await getRentalHours();
      const { subject, text } = buildDenialEmail({
        reservation: updated,
        reason: body.denialReason || '',
        hoursLabel: hours.label,
      });
      emailResult = await sendRentalEmail({
        to: updated.user.email,
        subject,
        text,
      });
    }

    return Response.json({
      ...updated,
      historyEntry: updated.editHistory[updated.editHistory.length - 1],
      emailResult,
    });
  } catch (error) {
    if (error instanceof RentalError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('PATCH /api/rentals/reservations/[id] failed:', error);
    return Response.json({ error: 'Failed to update reservation.' }, { status: 500 });
  }
}
