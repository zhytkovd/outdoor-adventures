import pool from '../../db';

export const DEFAULT_RENTAL_HOURS = {
  daysOfWeek: [1, 2, 3, 4], // Monday–Thursday (0=Sun .. 6=Sat)
  openTime: '18:00',        // 6:00 PM
  closeTime: '21:00',       // 9:00 PM
};

const SETTING_KEY = 'base_camp_hours';
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

let settingsTableReady = false;

export class RentalHoursError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function formatTime12hServer(time24) {
  const m = TIME_RE.exec(String(time24 || '').trim());
  if (!m) return String(time24 || '');
  const h24 = Number(m[1]);
  const mins = m[2];
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins} ${suffix}`;
}

export function formatDaysSummary(daysOfWeek) {
  const sorted = [...new Set(daysOfWeek)].sort((a, b) => a - b);
  if (sorted.length === 0) return 'Closed';
  if (sorted.length === 7) return 'Daily';

  // Group contiguous runs (e.g., [1,2,3,4] -> "Mon–Thu")
  const runs = [];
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

  return runs
    .map(([a, b]) => {
      if (a === b) return DAY_SHORT[a];
      if (b === a + 1) return `${DAY_SHORT[a]}, ${DAY_SHORT[b]}`;
      return `${DAY_SHORT[a]}–${DAY_SHORT[b]}`;
    })
    .join(', ');
}

export function formatRentalHoursLabel(hours) {
  const days = formatDaysSummary(hours.daysOfWeek);
  return `${days}, ${formatTime12hServer(hours.openTime)} – ${formatTime12hServer(hours.closeTime)}`;
}

export function normalizeRentalHours(input) {
  if (!input || typeof input !== 'object') {
    throw new RentalHoursError('Invalid rental hours payload.', 400);
  }

  const rawDays = Array.isArray(input.daysOfWeek) ? input.daysOfWeek : [];
  const daysOfWeek = Array.from(
    new Set(
      rawDays
        .map(d => Number(d))
        .filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);

  if (daysOfWeek.length === 0) {
    throw new RentalHoursError('Select at least one open day of the week.', 400);
  }

  const openTime = String(input.openTime || '').trim();
  const closeTime = String(input.closeTime || '').trim();

  if (!TIME_RE.test(openTime) || !TIME_RE.test(closeTime)) {
    throw new RentalHoursError('Open and close times must be valid HH:MM values (24-hour).', 400);
  }
  if (openTime >= closeTime) {
    throw new RentalHoursError('Closing time must be after opening time.', 400);
  }

  return {
    daysOfWeek,
    openTime,
    closeTime,
    label: formatRentalHoursLabel({ daysOfWeek, openTime, closeTime }),
  };
}

export function getDayOfWeekFromIsoDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt.getUTCDay();
}

/**
 * Validates that a YYYY-MM-DD date and HH:MM time fall within the configured Base Camp hours.
 * Throws RentalHoursError (400) if outside allowed days or hours.
 */
export function assertWithinRentalHours(dateStr, timeStr, hours, fieldLabel = 'Pickup') {
  const dow = getDayOfWeekFromIsoDate(dateStr);
  if (dow === null) {
    throw new RentalHoursError(`Invalid ${fieldLabel.toLowerCase()} date.`, 400);
  }
  if (!hours.daysOfWeek.includes(dow)) {
    throw new RentalHoursError(
      `${fieldLabel} date (${dateStr.slice(0, 10)}, ${DAY_FULL[dow]}) is outside Base Camp hours (${hours.label}).`,
      400
    );
  }
  const cleanTime = String(timeStr || '').trim();
  if (!TIME_RE.test(cleanTime)) {
    throw new RentalHoursError(`Invalid ${fieldLabel.toLowerCase()} time.`, 400);
  }
  if (cleanTime < hours.openTime || cleanTime > hours.closeTime) {
    throw new RentalHoursError(
      `${fieldLabel} time (${formatTime12hServer(cleanTime)}) must be within Base Camp hours (${hours.label}).`,
      400
    );
  }
}

async function ensureSettingsTable(db = pool) {
  if (settingsTableReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS rental_settings (
      setting_key VARCHAR(64) PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_by VARCHAR(50) NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  settingsTableReady = true;
}

export async function getRentalHours(db = pool) {
  const fallback = {
    ...DEFAULT_RENTAL_HOURS,
    label: formatRentalHoursLabel(DEFAULT_RENTAL_HOURS),
  };

  try {
    await ensureSettingsTable(db);
    const [[row]] = await db.query(
      `SELECT setting_value FROM rental_settings WHERE setting_key = ?`,
      [SETTING_KEY]
    );
    if (!row || !row.setting_value) return fallback;
    const parsed = JSON.parse(row.setting_value);
    return normalizeRentalHours(parsed);
  } catch {
    return fallback;
  }
}

export async function saveRentalHours(input, staffAccount, db = pool) {
  if (!staffAccount?.username) {
    throw new RentalHoursError('Staff login required.', 401);
  }

  const normalized = normalizeRentalHours(input);
  await ensureSettingsTable(db);

  const payload = JSON.stringify({
    daysOfWeek: normalized.daysOfWeek,
    openTime: normalized.openTime,
    closeTime: normalized.closeTime,
  });

  await db.query(
    `INSERT INTO rental_settings (setting_key, setting_value, updated_by)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       setting_value = VALUES(setting_value),
       updated_by = VALUES(updated_by)`,
    [SETTING_KEY, payload, staffAccount.username]
  );

  return normalized;
}
