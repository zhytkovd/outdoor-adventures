import type {
  UserInfo,
  BereaRole,
  Category,
  GearItem,
  GearCondition,
  Reservation,
  ReservationStatus,
  CreateReservationPayload,
  PublicReservationLookup,
  EditHistoryEntry,
  EmailSendResult,
  RentalUserAnalytics,
  RentalHoursConfig,
} from './types';

const API_BASE = '/api/rentals';

export const OAP_PROGRAM_NAME = 'Berea College Outdoor Adventures Program';
export const OAP_SHORT_NAME = 'Outdoor Adventures Program';
export const OAP_CONTACT_EMAIL = 'outdooradventures@berea.edu';
export const DEFAULT_RENTAL_HOURS: RentalHoursConfig = {
  daysOfWeek: [1, 2, 3, 4], // Monday–Thursday
  openTime: '18:00',
  closeTime: '21:00',
  label: 'Mon–Thu, 6:00 PM – 9:00 PM',
};
export const BASE_CAMP_HOURS_LABEL = DEFAULT_RENTAL_HOURS.label;
export const DEFAULT_PICKUP_TIME = DEFAULT_RENTAL_HOURS.openTime;
export const DEFAULT_RETURN_TIME = DEFAULT_RENTAL_HOURS.closeTime;

/**
 * Verify user credentials and role against the backend User table (POST /api/rentals/auth).
 * - If the backend returns 400/401/403/409, throws an error to block sign-in with the server message.
 * - If the backend returns 200, returns the DB-verified UserInfo (enforcing the DB's authoritative role).
 * - If the backend server is not running yet (network/proxy error), falls back to POC client session.
 */
export async function verifyUserSignIn(payload: {
  bNumber: string;
  email: string;
  fullName: string;
  userType: BereaRole;
}): Promise<UserInfo> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return {
      userId: `U-${payload.bNumber.slice(1)}`,
      bNumber: payload.bNumber,
      email: payload.email,
      fullName: payload.fullName,
      userType: payload.userType,
    };
  }

  if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 409) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      errData.error || 'Unauthorized role or credentials. Your B# is not authorized for the selected role.'
    );
  }

  if (res.ok) {
    return await res.json();
  }

  // Fallback for 404/502 when Backend API routes are not yet deployed
  return {
    userId: `U-${payload.bNumber.slice(1)}`,
    bNumber: payload.bNumber,
    email: payload.email,
    fullName: payload.fullName,
    userType: payload.userType,
  };
}

/**
 * Re-hydrate a signed-in renter from the HttpOnly `oa_renter_session` cookie
 * on page refresh (GET /api/rentals/auth). Returns null if unauthenticated.
 */
export async function getRenterSession(): Promise<UserInfo | null> {
  try {
    const res = await fetch(`${API_BASE}/auth`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.authenticated && data?.user ? (data.user as UserInfo) : null;
  } catch {
    return null;
  }
}

/**
 * Clear the renter session cookie on sign-out.
 */
export async function signOutRenter(): Promise<void> {
  await fetch(`${API_BASE}/auth`, {
    method: 'DELETE',
    credentials: 'include',
  }).catch(() => undefined);
}

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Date helper: returns local YYYY-MM-DD offset by `days` from a given date (or today).
 * Uses local calendar dates so same-day pickup is never blocked in the evening by UTC rollover.
 */
export function addDays(baseDateStr: string, days: number): string {
  const base = baseDateStr ? new Date(`${baseDateStr}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return formatLocalDate(base);
}

export function todayISO(): string {
  return formatLocalDate(new Date());
}

export function nowTimestamp(): string {
  const now = new Date();
  return `${formatLocalDate(now)} ${now.toTimeString().slice(0, 5)}`;
}

/** Formats "14:30" -> "2:30 PM". */
export function formatTime12h(time24?: string): string {
  if (!time24) return '';
  const match = /^(\d{1,2}):(\d{2})/.exec(time24.trim());
  if (!match) return time24;
  const hour24 = Number(match[1]);
  const mins = match[2];
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${mins} ${suffix}`;
}

/** Formats YYYY-MM-DD + optional HH:MM cleanly, e.g. "Nov 30, 9:00 AM". */
export function formatDateTimeShort(dateStr?: string, time24?: string): string {
  if (!dateStr) return '—';
  const dt = new Date(`${dateStr}T00:00:00`);
  const datePart = Number.isNaN(dt.getTime())
    ? dateStr
    : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const timePart = formatTime12h(time24);
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

/** Formats YYYY-MM-DD + optional HH:MM in full, e.g. "2026-11-30 at 9:00 AM". */
export function formatDateTimeFull(dateStr?: string, time24?: string): string {
  if (!dateStr) return '—';
  const timePart = formatTime12h(time24);
  return timePart ? `${dateStr} at ${timePart}` : dateStr;
}

const DAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_FULL_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatRentalHoursLabel(
  daysOfWeek: number[],
  openTime: string,
  closeTime: string
): string {
  const sorted = Array.from(new Set(daysOfWeek)).sort((a, b) => a - b);
  let daysText = 'Closed';
  if (sorted.length === 7) {
    daysText = 'Daily';
  } else if (sorted.length > 0) {
    const runs: [number, number][] = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        runs.push([start, prev]);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    runs.push([start, prev]);
    daysText = runs
      .map(([a, b]) =>
        a === b
          ? DAY_SHORT_NAMES[a]
          : b === a + 1
          ? `${DAY_SHORT_NAMES[a]}, ${DAY_SHORT_NAMES[b]}`
          : `${DAY_SHORT_NAMES[a]}–${DAY_SHORT_NAMES[b]}`
      )
      .join(', ');
  }
  return `${daysText}, ${formatTime12h(openTime)} – ${formatTime12h(closeTime)}`;
}

export function getDayOfWeekFromDateStr(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(dt.getTime()) ? null : dt.getUTCDay();
}

export function getDayNameFromDateStr(dateStr: string): string {
  const dow = getDayOfWeekFromDateStr(dateStr);
  return dow === null ? '' : DAY_FULL_NAMES[dow];
}

export function isDateAllowedForHours(dateStr: string, hours: RentalHoursConfig): boolean {
  const dow = getDayOfWeekFromDateStr(dateStr);
  return dow !== null && hours.daysOfWeek.includes(dow);
}

export function isTimeAllowedForHours(timeStr: string, hours: RentalHoursConfig): boolean {
  const clean = String(timeStr || '').trim();
  if (!/^\d{2}:\d{2}$/.test(clean)) return false;
  return clean >= hours.openTime && clean <= hours.closeTime;
}

/** Finds the earliest allowed open date on or after `startDateStr`. */
export function nextAllowedDate(startDateStr: string, hours: RentalHoursConfig): string {
  if (!hours.daysOfWeek.length) return startDateStr;
  for (let offset = 0; offset < 7; offset++) {
    const candidate = addDays(startDateStr, offset);
    if (isDateAllowedForHours(candidate, hours)) return candidate;
  }
  return startDateStr;
}

/** Finds the latest allowed open date on or before `endDateStr` (not before `minDateStr`). */
export function prevAllowedDate(
  endDateStr: string,
  minDateStr: string,
  hours: RentalHoursConfig
): string {
  if (!hours.daysOfWeek.length) return endDateStr;
  for (let offset = 0; offset < 7; offset++) {
    const candidate = addDays(endDateStr, -offset);
    if (candidate < minDateStr) break;
    if (isDateAllowedForHours(candidate, hours)) return candidate;
  }
  return endDateStr;
}

/** Fetch current Base Camp pickup/return hours from GET /api/rentals/hours. */
export async function fetchRentalHours(): Promise<RentalHoursConfig> {
  try {
    const res = await fetch(`${API_BASE}/hours`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data?.daysOfWeek) && data?.openTime && data?.closeTime) {
      return {
        daysOfWeek: data.daysOfWeek,
        openTime: data.openTime,
        closeTime: data.closeTime,
        label: data.label || formatRentalHoursLabel(data.daysOfWeek, data.openTime, data.closeTime),
      };
    }
    return DEFAULT_RENTAL_HOURS;
  } catch {
    return DEFAULT_RENTAL_HOURS;
  }
}

/** Staff-only: update Base Camp pickup/return hours via PATCH /api/rentals/hours. */
export async function updateRentalHours(payload: {
  daysOfWeek: number[];
  openTime: string;
  closeTime: string;
}): Promise<RentalHoursConfig> {
  const res = await fetch(`${API_BASE}/hours`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Failed to update rental hours (HTTP ${res.status}).`);
  }
  return data;
}

export const DEFAULT_CATEGORIES: Category[] = [
  { categoryId: 'CAT-CAMP',  name: 'Camping',  description: 'Tents, sleeping bags, stoves, and camp comfort gear' },
  { categoryId: 'CAT-WATER', name: 'Water',    description: 'Watercraft, paddles, and personal flotation devices' },
  { categoryId: 'CAT-HIKE',  name: 'Hiking',   description: 'Backpacks and trail support equipment' },
  { categoryId: 'CAT-CLIMB', name: 'Climbing', description: 'Technical climbing harnesses and protection gear' },
  { categoryId: 'CAT-WIN',   name: 'Winter',   description: 'Snowshoes and cold-weather expedition gear' },
  { categoryId: 'CAT-SET',   name: 'Sets',     description: 'Complete pre-bundled outdoor equipment sets' },
];

/**
 * Compute next sequential Reservation ID (e.g., R101) from existing reservations.
 */
export function getNextReservationId(reservations: Reservation[]): string {
  const maxNum = reservations.reduce((max, r) => {
    const match = r.id.match(/^R(\d+)$/i);
    if (!match) return max;
    const num = parseInt(match[1], 10);
    return num > max ? num : max;
  }, 100);
  return `R${maxNum + 1}`;
}

/**
 * Compute next sequential Gear ID (e.g., G01) from existing gear items.
 */
export function getNextGearId(gearItems: GearItem[], isSet = false): string {
  const prefix = isSet ? 'SET-' : 'G';
  const maxNum = gearItems.reduce((max, g) => {
    const match = g.id.match(/^(?:G|SET-)(\d+)$/i);
    if (!match) return max;
    const num = parseInt(match[1], 10);
    return num > max ? num : max;
  }, 0);
  return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
}

/**
 * Privacy-safe lookup by Reservation # (strips all personal info: no Name, B#, Email, or Room #).
 */
export function lookupReservationPublic(
  queryId: string,
  reservations: Reservation[]
): PublicReservationLookup | null {
  const cleanId = queryId.trim().toUpperCase();
  if (!cleanId) return null;
  const found = reservations.find(r => r.id.toUpperCase() === cleanId);
  if (!found) return null;

  const totalGearCount = found.items.reduce((sum, i) => sum + i.quantity, 0);
  const sortedByPickup = [...found.items].sort((a, b) =>
    `${a.dateNeeded} ${a.pickupTime || ''}`.localeCompare(`${b.dateNeeded} ${b.pickupTime || ''}`)
  );
  const sortedByReturn = [...found.items].sort((a, b) =>
    `${b.returnDate} ${b.returnTime || ''}`.localeCompare(`${a.returnDate} ${a.returnTime || ''}`)
  );
  const earliest = sortedByPickup[0];
  const latest = sortedByReturn[0];
  const hasDelivery = found.items.some(i => i.fulfillment === 'Delivery');

  return {
    id: found.id,
    status: found.status,
    submittedAt: found.submittedAt,
    pickupDate: earliest?.dateNeeded ?? '—',
    pickupTime: earliest?.pickupTime,
    returnDate: latest?.returnDate ?? '—',
    returnTime: latest?.returnTime,
    checkoutDate: found.checkoutDate,
    checkinDate: found.checkinDate,
    fulfillment: hasDelivery ? 'Delivery' : 'Pickup',
    totalGearCount,
    itemSummaryText: `${totalGearCount} gear unit${totalGearCount !== 1 ? 's' : ''} (${found.items.length} line item${found.items.length !== 1 ? 's' : ''})`,
  };
}

/**
 * Privacy-safe server-side lookup by Reservation # (GET /api/rentals/reservations/lookup?id=...).
 * Never exposes requester PII (name, B#, email, delivery location).
 * Falls back to local lookup only if the backend cannot be reached.
 */
export async function lookupReservationById(
  queryId: string,
  fallbackReservations: Reservation[] = []
): Promise<PublicReservationLookup | null> {
  const cleanId = queryId.trim().toUpperCase();
  if (!cleanId) return null;

  try {
    const res = await fetch(
      `${API_BASE}/reservations/lookup?id=${encodeURIComponent(cleanId)}`,
      { cache: 'no-store', credentials: 'include' }
    );
    if (res.status === 400 || res.status === 404) {
      return null;
    }
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Offline fallback below
  }
  return lookupReservationPublic(cleanId, fallbackReservations);
}

// ── Email helpers (mailto drafts; server-built emails send automatically on submit/deny) ──

export function buildMailtoHref(params: { to: string; subject: string; body: string }): string {
  const subject = encodeURIComponent(params.subject);
  const body = encodeURIComponent(params.body);
  return `mailto:${params.to}?subject=${subject}&body=${body}`;
}

function formatReservationItemsForEmail(reservation: Reservation): string {
  return reservation.items
    .map(i => {
      const start = formatDateTimeFull(i.dateNeeded, i.pickupTime);
      const end = formatDateTimeFull(i.returnDate, i.returnTime);
      const method =
        i.fulfillment === 'Delivery' && i.deliveryLocation
          ? `Delivery (${i.deliveryLocation})`
          : i.fulfillment === 'Delivery'
          ? 'Campus Delivery'
          : 'Base Camp Pickup';
      return `- ${i.itemName} x${i.quantity} | ${i.fulfillment === 'Delivery' ? 'Delivery' : 'Pickup'}: ${start} | Return: ${end} | ${method}`;
    })
    .join('\n');
}

export function buildReceiptEmailDraft(
  reservation: Reservation,
  hoursLabel: string = BASE_CAMP_HOURS_LABEL
): { to: string; subject: string; text: string } {
  return {
    to: reservation.user.email,
    subject: `${OAP_PROGRAM_NAME} — Reservation #${reservation.id} Receipt`,
    text: [
      `Hello ${reservation.user.name},`,
      '',
      `Here are the details for your Outdoor Adventures Program gear reservation (#${reservation.id}).`,
      `Status: ${reservation.status}`,
      '',
      'Reserved Equipment:',
      formatReservationItemsForEmail(reservation),
      '',
      `Base Camp Pickup Hours: ${hoursLabel}`,
      'Standard rental period is up to 2 weeks (14 days).',
      '',
      `Questions? Email us at ${OAP_CONTACT_EMAIL}.`,
      '',
      'Best regards,',
      OAP_PROGRAM_NAME,
    ].join('\n'),
  };
}

export function buildDenialEmailDraft(
  reservation: Reservation,
  reason: string,
  hoursLabel: string = BASE_CAMP_HOURS_LABEL
): { to: string; subject: string; text: string } {
  return {
    to: reservation.user.email,
    subject: `${OAP_PROGRAM_NAME} — Reservation #${reservation.id} Update (Denied)`,
    text: [
      `Hello ${reservation.user.name},`,
      '',
      `Your equipment reservation (#${reservation.id}) with the ${OAP_PROGRAM_NAME} could not be approved at this time.`,
      ...(reason.trim() ? ['', `Reason / Note from OAP Staff:\n${reason.trim()}`] : []),
      '',
      'Requested Equipment:',
      formatReservationItemsForEmail(reservation),
      '',
      `If you have questions or would like to adjust your dates or gear, please reply to ${OAP_CONTACT_EMAIL} or visit Base Camp (${hoursLabel}).`,
      '',
      'Best regards,',
      OAP_PROGRAM_NAME,
      OAP_CONTACT_EMAIL,
    ].join('\n'),
  };
}

export function buildStudentContactEmailDraft(
  reservation: Reservation,
  hoursLabel: string = BASE_CAMP_HOURS_LABEL
): { to: string; subject: string; text: string } {
  return {
    to: reservation.user.email,
    subject: `${OAP_PROGRAM_NAME} — Regarding Reservation #${reservation.id}`,
    text: [
      `Hello ${reservation.user.name},`,
      '',
      `We are reaching out regarding your Outdoor Adventures Program reservation #${reservation.id} (Status: ${reservation.status}).`,
      '',
      'Reservation Summary:',
      formatReservationItemsForEmail(reservation),
      '',
      '[Write your message here]',
      '',
      `Base Camp Pickup Hours: ${hoursLabel}`,
      `Contact: ${OAP_CONTACT_EMAIL}`,
      '',
      'Best regards,',
      OAP_PROGRAM_NAME,
    ].join('\n'),
  };
}

/**
 * Fetch equipment catalog and availability from the database via Rentals API.
 * Returns an empty array if the backend database API is not running or has no items yet.
 */
export async function fetchGearItems(): Promise<GearItem[]> {
  try {
    const res = await fetch(`${API_BASE}/items`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return [];
  }
}

/**
 * Create a new gear item or set in the database via Rentals/Inventory API.
 * Staff identity is derived from the server session cookie, never sent in the body.
 */
export async function createGearItemInDb(
  item: GearItem,
  _staffId?: string
): Promise<GearItem> {
  try {
    const res = await fetch(`${API_BASE}/items`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return item;
  }
}

/**
 * Update an existing gear item's logistics/details in the database.
 * Staff identity is derived from the server session cookie, never sent in the body.
 */
export async function updateGearItemInDb(
  item: GearItem,
  _staffId?: string
): Promise<GearItem> {
  try {
    const res = await fetch(`${API_BASE}/items/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return item;
  }
}

/**
 * Delete a gear item from the database.
 * Staff identity is derived from the server session cookie, never sent in the body.
 */
export async function deleteGearItemFromDb(
  gearId: string,
  _staffId?: string
): Promise<{ gearId: string }> {
  try {
    const res = await fetch(`${API_BASE}/items/${encodeURIComponent(gearId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { gearId };
  }
}

/**
 * Staff-only: fetch all reservations from the database via GET /api/rentals/reservations.
 * Requires a valid staff session cookie.
 */
export async function fetchReservations(): Promise<Reservation[]> {
  try {
    const res = await fetch(`${API_BASE}/reservations`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return [];
  }
}

/**
 * Renter-only: fetch only the signed-in renter's own reservations via
 * GET /api/rentals/reservations/mine.
 */
export async function fetchMyReservations(): Promise<Reservation[]> {
  try {
    const res = await fetch(`${API_BASE}/reservations/mine`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return [];
  }
}

/**
 * Submit a new equipment reservation (self-serve or OAP staff manual) to the database.
 * Staff and renter identity are verified from HttpOnly session cookies (no staffId sent).
 */
export async function createReservation(
  payload: CreateReservationPayload,
  fallbackId: string
): Promise<Reservation> {
  const submittedAt = todayISO();
  const initialStatus: ReservationStatus = payload.isManual
    ? payload.initialStatus || 'Approved'
    : 'Pending';

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/reservations`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: payload.user,
        items: payload.items,
        notes: payload.notes,
        initialStatus: payload.isManual ? payload.initialStatus : undefined,
        isManual: Boolean(payload.isManual),
        sendEmail: payload.sendEmail,
      }),
    });
  } catch {
    return {
      id: fallbackId,
      userId: payload.user.userId,
      user: payload.user,
      items: payload.items,
      status: initialStatus,
      notes: payload.notes,
      conditionNotes: '',
      submittedAt,
      checkoutDate: initialStatus === 'Checked Out' ? todayISO() : undefined,
      editHistory: [
        {
          timestamp: nowTimestamp(),
          staffId: payload.user.bNumber,
          staffName: payload.user.name,
          action: `Reservation submitted (${initialStatus})`,
        },
      ],
      emailResult: { sent: false, configured: false },
    };
  }

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Could not create reservation (HTTP ${res.status}).`);
  }

  return await res.json();
}

/**
 * Renter-only: cancel the signed-in renter's own Pending reservation via
 * POST /api/rentals/reservations/:id/cancel.
 */
export async function cancelMyReservation(id: string): Promise<{
  id: string;
  status: ReservationStatus;
  historyEntry?: EditHistoryEntry;
}> {
  const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Could not cancel reservation (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Staff-only: update a reservation's status (Approve, Deny, Check Out) in the database.
 * Staff identity is verified from the session cookie (never sent in the request body).
 */
export async function updateReservationStatus(
  id: string,
  status: ReservationStatus,
  options?: { denialReason?: string; sendEmail?: boolean }
): Promise<{
  id: string;
  status: ReservationStatus;
  staffId?: string;
  checkoutDate?: string;
  denialReason?: string;
  historyEntry?: EditHistoryEntry;
  emailResult?: EmailSendResult | null;
}> {
  const checkoutDate = status === 'Checked Out' ? todayISO() : undefined;

  const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status,
      checkoutDate,
      denialReason: options?.denialReason,
      sendEmail: options?.sendEmail,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Failed to update reservation (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Staff-only: record item check-in / return with condition, cleaning flag, and notes.
 * Staff identity is verified from the session cookie (never sent in the request body).
 */
export async function checkInReservation(
  id: string,
  condition: GearCondition,
  needsCleaning: boolean,
  notes: string
): Promise<{
  id: string;
  status: ReservationStatus;
  returnCondition: GearCondition;
  needsCleaning: boolean;
  conditionNotes: string;
  checkinDate: string;
  staffId?: string;
  historyEntry?: EditHistoryEntry;
}> {
  const checkinDate = todayISO();
  const flags = [condition, needsCleaning ? 'Needs Cleaning' : null].filter(Boolean).join(' · ');
  const conditionNotes = `${flags}${notes ? ' — ' + notes : ''}`;

  const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'Returned',
      returnCondition: condition,
      needsCleaning,
      conditionNotes,
      checkinDate,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Failed to check in reservation (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Staff-only: update staff/condition notes on a reservation in the database.
 * Staff identity is verified from the session cookie (never sent in the request body).
 */
export async function updateReservationNotes(
  id: string,
  notes: string,
  conditionNotes: string
): Promise<{
  id: string;
  notes: string;
  conditionNotes: string;
  staffId?: string;
  historyEntry?: EditHistoryEntry;
}> {
  const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes, conditionNotes }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Failed to save reservation notes (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Staff-only: mark a flagged gear item as cleaned / repaired so held units return to available stock.
 * Staff identity is verified from the session cookie (never sent in the request body).
 */
export async function markGearReadyInDb(
  gearId: string
): Promise<{ gearId: string; restoredUnits?: number }> {
  const res = await fetch(`${API_BASE}/items/${encodeURIComponent(gearId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ condition: 'Good', needsCleaning: false, maintenanceCount: 0 }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Failed to restore gear item (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Compute rental-only user analytics locally from loaded reservations
 * (used as instant fallback when the backend analytics endpoint is unavailable).
 */
export function computeRentalUserAnalyticsFromReservations(
  reservations: Reservation[],
  startDate: string | null,
  endDate: string | null
): RentalUserAnalytics {
  const allUsers = new Set<string>();
  const activeNowUsers = new Set<string>();
  const rangeMap = new Map<
    string,
    { bNumber: string; name: string; email: string; role: BereaRole; reservationCount: number }
  >();
  let totalReservationsInRange = 0;

  for (const r of reservations) {
    const bNum = r.user.bNumber.toUpperCase();
    allUsers.add(bNum);

    if (r.status === 'Pending' || r.status === 'Approved' || r.status === 'Checked Out') {
      activeNowUsers.add(bNum);
    }

    if (r.status === 'Denied') continue;

    // Match backend logic: use earliest item pickup/checkout date (fallback to submittedAt)
    const checkoutDay =
      r.items.map(i => i.dateNeeded).filter(Boolean).sort()[0] || r.submittedAt || '';

    if (startDate && (!checkoutDay || checkoutDay < startDate)) continue;
    if (endDate && (!checkoutDay || checkoutDay > endDate)) continue;

    totalReservationsInRange += 1;
    const prev = rangeMap.get(bNum);
    if (prev) {
      prev.reservationCount += 1;
    } else {
      rangeMap.set(bNum, {
        bNumber: bNum,
        name: r.user.name,
        email: r.user.email,
        role: r.user.userType,
        reservationCount: 1,
      });
    }
  }

  const renters = Array.from(rangeMap.values()).sort(
    (a, b) => b.reservationCount - a.reservationCount || a.name.localeCompare(b.name)
  );
  const byRole = { student: 0, faculty: 0, staff: 0 };
  for (const u of renters) {
    if (u.role === 'student') byRole.student += 1;
    else if (u.role === 'faculty') byRole.faculty += 1;
    else byRole.staff += 1;
  }

  return {
    activeAccountsCount: allUsers.size,
    activeRentersNow: activeNowUsers.size,
    uniqueRentersInRange: renters.length,
    totalReservationsInRange,
    byRole,
    range: { startDate, endDate },
    renters,
  };
}

/**
 * Fetch rental-only user analytics from GET /api/rentals/analytics.
 * Falls back cleanly to local calculation from `fallbackReservations` if offline.
 */
export async function fetchRentalUserAnalytics(
  startDate: string | null,
  endDate: string | null,
  fallbackReservations: Reservation[]
): Promise<RentalUserAnalytics> {
  const params = new URLSearchParams();
  if (startDate) params.set('start', startDate);
  if (endDate) params.set('end', endDate);
  const qs = params.toString();

  try {
    const res = await fetch(`${API_BASE}/analytics${qs ? `?${qs}` : ''}`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return computeRentalUserAnalyticsFromReservations(fallbackReservations, startDate, endDate);
  }
}
