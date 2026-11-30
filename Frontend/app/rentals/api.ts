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
} from './types';

const API_BASE = '/api/rentals';

export const OAP_PROGRAM_NAME = 'Berea College Outdoor Adventures Program';
export const OAP_SHORT_NAME = 'Outdoor Adventures Program';
export const OAP_CONTACT_EMAIL = 'outdooradventures@berea.edu';
export const BASE_CAMP_HOURS_LABEL = 'Mon–Fri, 9:00 AM – 5:00 PM';
export const DEFAULT_PICKUP_TIME = '09:00';
export const DEFAULT_RETURN_TIME = '16:00';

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

// ── Email helpers (SMTP + mailto fallback) ───────────────────────────────────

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

export function buildReceiptEmailDraft(reservation: Reservation): { to: string; subject: string; text: string } {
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
      `Base Camp Pickup Hours: ${BASE_CAMP_HOURS_LABEL}`,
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
  reason: string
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
      `If you have questions or would like to adjust your dates or gear, please reply to ${OAP_CONTACT_EMAIL} or visit Base Camp (${BASE_CAMP_HOURS_LABEL}).`,
      '',
      'Best regards,',
      OAP_PROGRAM_NAME,
      OAP_CONTACT_EMAIL,
    ].join('\n'),
  };
}

export function buildStudentContactEmailDraft(reservation: Reservation): { to: string; subject: string; text: string } {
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
      `Base Camp Pickup Hours: ${BASE_CAMP_HOURS_LABEL}`,
      `Contact: ${OAP_CONTACT_EMAIL}`,
      '',
      'Best regards,',
      OAP_PROGRAM_NAME,
    ].join('\n'),
  };
}

export async function sendEmailViaBackend(payload: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}): Promise<EmailSendResult> {
  try {
    const res = await fetch(`${API_BASE}/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        replyTo: payload.replyTo || OAP_CONTACT_EMAIL,
      }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      sent: Boolean(data.sent),
      configured: Boolean(data.configured),
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch {
    return {
      sent: false,
      configured: false,
      error: 'Could not reach the backend email endpoint.',
    };
  }
}

/**
 * Fetch equipment catalog and availability from the database via Rentals API.
 * Returns an empty array if the backend database API is not running or has no items yet.
 */
export async function fetchGearItems(): Promise<GearItem[]> {
  try {
    const res = await fetch(`${API_BASE}/items`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return [];
  }
}

/**
 * Create a new gear item or set in the database via Rentals/Inventory API.
 */
export async function createGearItemInDb(
  item: GearItem,
  staffId: string
): Promise<GearItem> {
  try {
    const res = await fetch(`${API_BASE}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...item, staffId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return item;
  }
}

/**
 * Update an existing gear item's logistics/details in the database.
 */
export async function updateGearItemInDb(
  item: GearItem,
  staffId: string
): Promise<GearItem> {
  try {
    const res = await fetch(`${API_BASE}/items/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...item, staffId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return item;
  }
}

/**
 * Delete a gear item from the database.
 */
export async function deleteGearItemFromDb(
  gearId: string,
  staffId: string
): Promise<{ gearId: string }> {
  try {
    const res = await fetch(`${API_BASE}/items/${encodeURIComponent(gearId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { gearId };
  }
}

/**
 * Fetch all reservations from the database via Rentals API.
 * Returns an empty array if the backend database API is not running or has no reservations yet.
 */
export async function fetchReservations(): Promise<Reservation[]> {
  try {
    const res = await fetch(`${API_BASE}/reservations`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return [];
  }
}

/**
 * Submit a new equipment reservation (self-serve or OAP manual) to the database.
 */
export async function createReservation(
  payload: CreateReservationPayload,
  fallbackId: string
): Promise<Reservation> {
  const submittedAt = todayISO();
  const initialStatus: ReservationStatus = payload.initialStatus || 'Pending';
  const initialHistory: EditHistoryEntry = {
    timestamp: nowTimestamp(),
    staffId: payload.staffId || payload.user.bNumber,
    staffName: payload.staffId || payload.user.name,
    action: payload.staffId
      ? `Manual reservation created (${initialStatus})`
      : 'Reservation submitted (Pending)',
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, submittedAt, editHistory: [initialHistory] }),
    });
  } catch {
    return {
      id: fallbackId,
      userId: payload.user.userId,
      staffId: payload.staffId,
      user: payload.user,
      items: payload.items,
      status: initialStatus,
      notes: payload.notes,
      conditionNotes: '',
      submittedAt,
      checkoutDate: initialStatus === 'Checked Out' ? todayISO() : undefined,
      editHistory: [initialHistory],
      emailResult: { sent: false, configured: false },
    };
  }

  if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 409) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Could not create reservation.');
  }

  if (res.ok) {
    return await res.json();
  }

  return {
    id: fallbackId,
    userId: payload.user.userId,
    staffId: payload.staffId,
    user: payload.user,
    items: payload.items,
    status: initialStatus,
    notes: payload.notes,
    conditionNotes: '',
    submittedAt,
    checkoutDate: initialStatus === 'Checked Out' ? todayISO() : undefined,
    editHistory: [initialHistory],
    emailResult: { sent: false, configured: false },
  };
}

/**
 * Update a reservation's status (Approve, Deny, Check Out) in the database.
 */
export async function updateReservationStatus(
  id: string,
  status: ReservationStatus,
  staffId: string,
  staffName: string,
  options?: { denialReason?: string; sendEmail?: boolean }
): Promise<{
  id: string;
  status: ReservationStatus;
  staffId: string;
  checkoutDate?: string;
  denialReason?: string;
  historyEntry: EditHistoryEntry;
  emailResult?: EmailSendResult | null;
}> {
  const checkoutDate = status === 'Checked Out' ? todayISO() : undefined;
  const action =
    status === 'Checked Out'
      ? 'Checked Out gear'
      : `Ticket status set to ${status}`;

  const historyEntry: EditHistoryEntry = {
    timestamp: nowTimestamp(),
    staffId,
    staffName,
    action,
  };

  try {
    const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        staffId,
        checkoutDate,
        denialReason: options?.denialReason,
        sendEmail: options?.sendEmail,
        historyEntry,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return {
      id,
      status,
      staffId,
      checkoutDate,
      denialReason: options?.denialReason,
      historyEntry,
      emailResult: options?.sendEmail ? { sent: false, configured: false } : null,
    };
  }
}

/**
 * Record item check-in / return with condition, cleaning flag, and notes in the database.
 */
export async function checkInReservation(
  id: string,
  condition: GearCondition,
  needsCleaning: boolean,
  notes: string,
  staffId: string,
  staffName: string
): Promise<{
  id: string;
  status: ReservationStatus;
  returnCondition: GearCondition;
  needsCleaning: boolean;
  conditionNotes: string;
  checkinDate: string;
  staffId: string;
  historyEntry: EditHistoryEntry;
}> {
  const checkinDate = todayISO();
  const flags = [condition, needsCleaning ? 'Needs Cleaning' : null].filter(Boolean).join(' · ');
  const conditionNotes = `${flags}${notes ? ' — ' + notes : ''}`;
  const historyEntry: EditHistoryEntry = {
    timestamp: nowTimestamp(),
    staffId,
    staffName,
    action: `Checked In (${flags})`,
  };

  try {
    const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'Returned',
        returnCondition: condition,
        needsCleaning,
        conditionNotes,
        checkinDate,
        staffId,
        historyEntry,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return {
      id,
      status: 'Returned',
      returnCondition: condition,
      needsCleaning,
      conditionNotes,
      checkinDate,
      staffId,
      historyEntry,
    };
  }
}

/**
 * Update staff/condition notes on a reservation in the database.
 */
export async function updateReservationNotes(
  id: string,
  notes: string,
  conditionNotes: string,
  staffId: string,
  staffName: string
): Promise<{
  id: string;
  notes: string;
  conditionNotes: string;
  historyEntry: EditHistoryEntry;
}> {
  const historyEntry: EditHistoryEntry = {
    timestamp: nowTimestamp(),
    staffId,
    staffName,
    action: 'Updated reservation / condition notes',
  };

  try {
    const res = await fetch(`${API_BASE}/reservations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes, conditionNotes, staffId, historyEntry }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { id, notes, conditionNotes, historyEntry };
  }
}

/**
 * Mark a flagged gear item as cleaned / repaired in the database so held units return to available stock.
 */
export async function markGearReadyInDb(
  gearId: string,
  staffId: string
): Promise<{ gearId: string }> {
  try {
    const res = await fetch(`${API_BASE}/items/${encodeURIComponent(gearId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ condition: 'Good', needsCleaning: false, maintenanceCount: 0, staffId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return { gearId };
  }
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
    const res = await fetch(`${API_BASE}/analytics${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return computeRentalUserAnalyticsFromReservations(fallbackReservations, startDate, endDate);
  }
}
