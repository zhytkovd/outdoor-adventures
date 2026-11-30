import { sendRentalEmail, OAP_CONTACT_EMAIL } from '../../../../lib/rentals/email';

export const dynamic = 'force-dynamic';

// POST /api/rentals/email
// Sends a rental confirmation, denial notice, or staff-to-student message via SMTP
// when configured; otherwise returns { sent: false, configured: false } so the
// frontend can fall back cleanly to a pre-filled mailto: link.
export async function POST(request) {
  try {
    const body = await request.json();
    const to = String(body.to || '').trim();
    const subject = String(body.subject || '').trim();
    const text = String(body.text || '').trim();
    const replyTo = String(body.replyTo || OAP_CONTACT_EMAIL).trim();

    if (!to || !subject || !text) {
      return Response.json(
        { sent: false, configured: false, error: 'Recipient, subject, and message body are required.' },
        { status: 400 }
      );
    }

    const result = await sendRentalEmail({ to, subject, text, replyTo });
    return Response.json(result, { status: 200 });
  } catch (error) {
    console.error('POST /api/rentals/email failed:', error);
    return Response.json(
      { sent: false, configured: false, error: 'Email service error.' },
      { status: 500 }
    );
  }
}
