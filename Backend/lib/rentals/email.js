import net from 'net';
import tls from 'tls';
import { DEFAULT_RENTAL_HOURS, formatRentalHoursLabel } from './hours';

export const OAP_CONTACT_EMAIL = 'outdooradventures@berea.edu';
export const OAP_PROGRAM_NAME = 'Berea College Outdoor Adventures Program (OAP)';
const DEFAULT_HOURS_LABEL = formatRentalHoursLabel(DEFAULT_RENTAL_HOURS);

export function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

const SAFE_EMAIL_REGEX = /^[^\s<>@,;:"()[\]\\]+@[^\s<>@,;:"()[\]\\]+\.[^\s<>@,;:"()[\]\\]+$/;

function sanitizeHeader(value) {
  return String(value || '').replace(/[\r\n\0]+/g, ' ').trim();
}

function extractAddress(from) {
  const match = /<([^>]+)>/.exec(from);
  return (match ? match[1] : from).trim();
}

function isSafeEmailAddress(addr) {
  return typeof addr === 'string' && addr.length <= 254 && SAFE_EMAIL_REGEX.test(addr);
}

function dotStuff(text) {
  return String(text || '')
    .replace(/\r?\n/g, '\r\n')
    .replace(/(^|\r\n)\./g, '$1..');
}

function createSmtpReader(socket) {
  let buffer = '';
  const queue = [];
  let waiter = null;

  const flush = () => {
    while (waiter && queue.length > 0) {
      const next = queue.shift();
      const resolve = waiter.resolve;
      waiter = null;
      resolve(next);
    }
  };

  const onData = chunk => {
    buffer += chunk.toString('utf8');
    let lines = buffer.split('\r\n');
    buffer = lines.pop() || '';
    const collected = [];
    for (const line of lines) {
      if (!line) continue;
      collected.push(line);
      // Multi-line SMTP responses have a hyphen after the 3-digit code;
      // the final line has a space (or is 3 digits only).
      if (/^\d{3}( |$)/.test(line)) {
        const code = Number(line.slice(0, 3));
        queue.push({ code, text: collected.join('\n') });
        collected.length = 0;
      }
    }
    if (collected.length > 0) {
      buffer = collected.join('\r\n') + '\r\n' + buffer;
    }
    flush();
  };

  socket.on('data', onData);

  return {
    readResponse(timeoutMs = 10000) {
      if (queue.length > 0) return Promise.resolve(queue.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiter = null;
          reject(new Error('SMTP server timed out waiting for response.'));
        }, timeoutMs);
        waiter = {
          resolve: res => {
            clearTimeout(timer);
            resolve(res);
          },
          reject: err => {
            clearTimeout(timer);
            reject(err);
          },
        };
      });
    },
    detach() {
      socket.off('data', onData);
    },
  };
}

async function sendCommand(socket, reader, cmd, expectedCodes) {
  socket.write(`${cmd}\r\n`);
  const res = await reader.readResponse();
  if (!expectedCodes.includes(res.code)) {
    throw new Error(`SMTP error (${res.code}): ${res.text}`);
  }
  return res;
}

/**
 * Sends a plain-text email over SMTP when SMTP_HOST / SMTP_USER / SMTP_PASS
 * are configured in Backend/.env. Returns { sent, configured, error? }.
 */
export async function sendRentalEmail({ to, subject, text, replyTo = OAP_CONTACT_EMAIL }) {
  const recipient = sanitizeHeader(to);
  if (!isSafeEmailAddress(recipient)) {
    return { sent: false, configured: isSmtpConfigured(), error: 'Valid recipient email is required.' };
  }

  if (!isSmtpConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'SMTP is not configured on the server. Use the email client fallback to send.',
    };
  }

  const host = process.env.SMTP_HOST.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER.trim();
  const pass = process.env.SMTP_PASS;
  const fromHeader = sanitizeHeader(
    process.env.SMTP_FROM || `${OAP_PROGRAM_NAME} <${OAP_CONTACT_EMAIL}>`
  );
  const fromAddress = extractAddress(fromHeader);
  if (!isSafeEmailAddress(fromAddress)) {
    return { sent: false, configured: true, error: 'Invalid server SMTP_FROM email address.' };
  }
  const safeReplyTo = isSafeEmailAddress(sanitizeHeader(replyTo))
    ? sanitizeHeader(replyTo)
    : OAP_CONTACT_EMAIL;
  const implicitTls = process.env.SMTP_SECURE === 'true' || port === 465;

  let socket;
  try {
    socket = await new Promise((resolve, reject) => {
      const conn = implicitTls
        ? tls.connect({ host, port, servername: host }, () => resolve(conn))
        : net.connect({ host, port }, () => resolve(conn));
      conn.setTimeout(12000, () => {
        conn.destroy(new Error('SMTP connection timed out.'));
      });
      conn.once('error', reject);
    });

    let reader = createSmtpReader(socket);
    const greeting = await reader.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.text}`);
    }

    let ehlo = await sendCommand(socket, reader, 'EHLO outdoor-adventures.berea.edu', [250]);

    if (!implicitTls && /STARTTLS/i.test(ehlo.text)) {
      await sendCommand(socket, reader, 'STARTTLS', [220]);
      reader.detach();
      socket = await new Promise((resolve, reject) => {
        const secureSocket = tls.connect({ socket, servername: host }, () => resolve(secureSocket));
        secureSocket.once('error', reject);
      });
      reader = createSmtpReader(socket);
      ehlo = await sendCommand(socket, reader, 'EHLO outdoor-adventures.berea.edu', [250]);
    }

    // AUTH PLAIN (preferred) or AUTH LOGIN
    if (/AUTH[^\r\n]*PLAIN/i.test(ehlo.text)) {
      const token = Buffer.from(`\u0000${user}\u0000${pass}`, 'utf8').toString('base64');
      await sendCommand(socket, reader, `AUTH PLAIN ${token}`, [235]);
    } else {
      await sendCommand(socket, reader, 'AUTH LOGIN', [334]);
      await sendCommand(socket, reader, Buffer.from(user, 'utf8').toString('base64'), [334]);
      await sendCommand(socket, reader, Buffer.from(pass, 'utf8').toString('base64'), [235]);
    }

    await sendCommand(socket, reader, `MAIL FROM:<${fromAddress}>`, [250]);
    await sendCommand(socket, reader, `RCPT TO:<${recipient}>`, [250, 251]);
    await sendCommand(socket, reader, 'DATA', [354]);

    const message = [
      `From: ${fromHeader}`,
      `To: ${recipient}`,
      `Reply-To: ${safeReplyTo}`,
      `Subject: ${sanitizeHeader(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      '',
      dotStuff(text),
      '.',
    ].join('\r\n');

    socket.write(`${message}\r\n`);
    const dataRes = await reader.readResponse();
    if (dataRes.code !== 250) {
      throw new Error(`SMTP DATA rejected (${dataRes.code}): ${dataRes.text}`);
    }

    try {
      await sendCommand(socket, reader, 'QUIT', [221]);
    } catch {
      // Ignore QUIT errors once mail has been accepted.
    }
    socket.end();
    return { sent: true, configured: true };
  } catch (error) {
    if (socket && !socket.destroyed) socket.destroy();
    return {
      sent: false,
      configured: true,
      error: error instanceof Error ? error.message : 'Failed to send email.',
    };
  }
}

function formatItemLine(item) {
  const pickup = item.pickupTime ? `${item.dateNeeded} at ${item.pickupTime}` : item.dateNeeded;
  const ret = item.returnTime ? `${item.returnDate} at ${item.returnTime}` : item.returnDate;
  const loc = item.fulfillment === 'Delivery' && item.deliveryLocation
    ? `Delivery (${item.deliveryLocation})`
    : item.fulfillment || 'Base Camp Pickup';
  return `- ${item.itemName} x${item.quantity} | Pickup/Delivery: ${pickup} | Return: ${ret} | ${loc}`;
}

export function buildDenialEmail({ reservation, reason, hoursLabel = DEFAULT_HOURS_LABEL }) {
  const itemsText = (reservation.items || []).map(formatItemLine).join('\n');
  const subject = `${OAP_PROGRAM_NAME} — Reservation #${reservation.id} Update (Denied)`;
  const text = [
    `Hello ${reservation.user?.name || 'Renter'},`,
    '',
    `Your equipment reservation (#${reservation.id}) with the Berea College Outdoor Adventures Program could not be approved at this time.`,
    '',
    reason ? `Reason / Note from OAP Staff:\n${reason}\n` : '',
    'Requested Equipment:',
    itemsText || '- (See reservation details)',
    '',
    `If you have questions or would like to adjust your dates/items, please reply to ${OAP_CONTACT_EMAIL} or stop by Base Camp during pickup hours (${hoursLabel}).`,
    '',
    'Best regards,',
    OAP_PROGRAM_NAME,
    OAP_CONTACT_EMAIL,
  ]
    .filter(line => line !== null)
    .join('\n');

  return { subject, text };
}

export function buildReceiptEmail({ reservation, hoursLabel = DEFAULT_HOURS_LABEL }) {
  const itemsText = (reservation.items || []).map(formatItemLine).join('\n');
  const subject = `${OAP_PROGRAM_NAME} — Reservation #${reservation.id} Confirmation`;
  const text = [
    `Hello ${reservation.user?.name || 'Renter'},`,
    '',
    `Thank you for submitting reservation #${reservation.id} with the Berea College Outdoor Adventures Program.`,
    `Status: ${reservation.status}`,
    '',
    'Reserved Equipment:',
    itemsText || '- (See reservation details)',
    '',
    `Base Camp Pickup Hours: ${hoursLabel}`,
    'Standard rental period is up to 2 weeks (14 days).',
    '',
    `Questions? Contact us at ${OAP_CONTACT_EMAIL}.`,
    '',
    'Best regards,',
    OAP_PROGRAM_NAME,
  ].join('\n');

  return { subject, text };
}
