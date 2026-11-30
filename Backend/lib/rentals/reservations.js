import pool from '../../db';
import {
  formatGearId,
  formatSetId,
  parseItemId,
  getAllItems,
  conditionToDb,
} from './items';

const META_REGEX = /\n*<!--OAP_META:([\s\S]*?)-->\s*$/;

const DB_TO_API_STATUS = {
  pending: 'Pending',
  approved: 'Approved',
  denied: 'Denied',
  checked_out: 'Checked Out',
  returned: 'Returned',
  cancelled: 'Denied',
};

const API_TO_DB_STATUS = {
  Pending: 'pending',
  Approved: 'approved',
  Denied: 'denied',
  'Checked Out': 'checked_out',
  Returned: 'returned',
  Cancelled: 'cancelled',
};

export class RentalError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function formatReservationId(reservationId) {
  return `R${String(reservationId).padStart(3, '0')}`;
}

export function parseReservationId(raw) {
  const match = /^R?(\d+)$/i.exec(String(raw || '').trim());
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export function statusToApi(dbStatus) {
  return DB_TO_API_STATUS[String(dbStatus || '').toLowerCase()] || 'Pending';
}

export function statusToDb(apiStatus) {
  return API_TO_DB_STATUS[apiStatus] || API_TO_DB_STATUS[String(apiStatus || '').trim()] || null;
}

export function parseNotesField(raw) {
  const str = String(raw || '');
  const match = META_REGEX.exec(str);
  if (!match) {
    return { notes: str, meta: {} };
  }
  const notes = str.slice(0, match.index).trimEnd();
  try {
    const meta = JSON.parse(match[1]);
    return { notes, meta: meta && typeof meta === 'object' ? meta : {} };
  } catch {
    return { notes, meta: {} };
  }
}

export function serializeNotesField(notes, meta) {
  const cleanNotes = String(notes || '').trim();
  const cleanMeta = {};
  if (meta && typeof meta === 'object') {
    for (const [k, v] of Object.entries(meta)) {
      if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)) {
        cleanMeta[k] = v;
      }
    }
  }
  if (Object.keys(cleanMeta).length === 0) return cleanNotes;
  const serialized = `<!--OAP_META:${JSON.stringify(cleanMeta)}-->`;
  return cleanNotes ? `${cleanNotes}\n\n${serialized}` : serialized;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function splitDateTime(value, defaultTime = '09:00') {
  if (!value) return { date: '', time: defaultTime };
  if (typeof value === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(value.trim());
    if (m) return { date: m[1], time: m[2] || defaultTime };
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return { date: '', time: defaultTime };
  // db.js reads DATETIME in UTC (timezone: 'Z'), so UTC getters recover the exact stored wall time.
  return {
    date: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
    time: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`,
  };
}

function formatDateTimeDisplay(value) {
  const { date, time } = splitDateTime(value, '00:00');
  return date ? `${date} ${time}` : '';
}

function combineDateTimeSql(dateStr, timeStr, fallbackTime) {
  const cleanDate = String(dateStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new RentalError('Invalid date format. Expected YYYY-MM-DD.', 400);
  }
  const cleanTime = /^\d{2}:\d{2}$/.test(String(timeStr || '').trim())
    ? String(timeStr).trim()
    : fallbackTime;
  return `${cleanDate} ${cleanTime}:00`;
}

async function resolveValidStaffUsername(conn, candidate) {
  if (!candidate) return null;
  const username = String(candidate).trim().toLowerCase();
  if (!username) return null;
  const [[row]] = await conn.query(
    `SELECT username FROM staff_accounts WHERE username = ?`,
    [username]
  );
  return row ? row.username : null;
}

async function insertHistory(conn, staffUsername, entityType, entityId, action, amount = null, notes = null) {
  if (!staffUsername) return;
  // edit_history.action is VARCHAR(100); keep action within column limit and store details in notes (TEXT).
  const safeAction = String(action || 'Updated').trim().slice(0, 100);
  await conn.query(
    `INSERT INTO edit_history (staff_id, entity_type, entity_id, action, amount, notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [staffUsername, entityType, String(entityId), safeAction, amount, notes]
  );
}

function mapReservationRow(row, itemRows, historyRows) {
  const { notes, meta } = parseNotesField(row.notes);
  const checkout = splitDateTime(row.checkout_date, '09:00');
  const checkin = splitDateTime(row.checkin_date, '17:00');
  const submitted = splitDateTime(row.reservation_date, '00:00');
  const defaultFulfillment = row.pickup_delivery === 'delivery' ? 'Delivery' : 'Pickup';
  const schedules = Array.isArray(meta.itemSchedules) ? meta.itemSchedules : [];

  const items = itemRows.map((ri, idx) => {
    const isSet = ri.set_id != null;
    const itemId = isSet ? formatSetId(ri.set_id) : formatGearId(ri.gear_id);
    const sched =
      schedules.find(s => s.itemId === itemId && Number(s.quantity) === Number(ri.quantity)) ||
      schedules[idx] ||
      {};

    return {
      itemId,
      itemName: ri.gear_name || ri.set_name || itemId,
      isSet,
      quantity: Number(ri.quantity),
      dateNeeded: sched.dateNeeded || checkout.date,
      pickupTime: sched.pickupTime || checkout.time,
      returnDate: sched.returnDate || checkin.date,
      returnTime: sched.returnTime || checkin.time,
      fulfillment: sched.fulfillment || defaultFulfillment,
      deliveryLocation: sched.deliveryLocation || meta.deliveryLocation || undefined,
    };
  });

  const editHistory = historyRows.map(h => ({
    timestamp: formatDateTimeDisplay(h.edit_date),
    staffId: h.staff_id,
    staffName: h.staff_id,
    action: h.notes ? `${h.action} — ${h.notes}` : h.action,
  }));

  if (editHistory.length === 0) {
    editHistory.push({
      timestamp: formatDateTimeDisplay(row.reservation_date),
      staffId: row.user_id,
      staffName: row.user_name,
      action: `Reservation submitted (${statusToApi(row.status)})`,
    });
  }

  return {
    id: formatReservationId(row.reservation_id),
    userId: `U-${String(row.user_id || '').replace(/^B/i, '')}`,
    staffId: row.staff_id || undefined,
    user: {
      userId: `U-${String(row.user_id || '').replace(/^B/i, '')}`,
      name: row.user_name,
      bNumber: row.user_id,
      email: row.user_email,
      userType: row.user_role,
    },
    items,
    status: statusToApi(row.status),
    notes,
    conditionNotes: meta.conditionNotes || '',
    denialReason: meta.denialReason || undefined,
    submittedAt: submitted.date,
    checkoutDate: meta.actualCheckoutDate || (row.status === 'checked_out' || row.status === 'returned' ? checkout.date : undefined),
    checkinDate: meta.actualCheckinDate || (row.status === 'returned' ? checkin.date : undefined),
    returnCondition: meta.returnCondition || undefined,
    needsCleaning: Boolean(meta.needsCleaning),
    editHistory,
  };
}

export async function getAllReservations(db = pool) {
  const [[resRows], [itemRows], [histRows]] = await Promise.all([
    db.query(`
      SELECT
        r.reservation_id,
        r.user_id,
        r.staff_id,
        r.reservation_date,
        r.checkout_date,
        r.checkin_date,
        r.pickup_delivery,
        r.status,
        r.notes,
        u.name AS user_name,
        u.email AS user_email,
        u.role AS user_role
      FROM reservations r
      JOIN users u ON u.bnumber = r.user_id
      ORDER BY r.reservation_id DESC
    `),
    db.query(`
      SELECT
        ri.reservation_item_id,
        ri.reservation_id,
        ri.gear_id,
        ri.set_id,
        ri.quantity,
        g.name AS gear_name,
        s.name AS set_name
      FROM reservation_items ri
      LEFT JOIN gear g ON g.gear_id = ri.gear_id
      LEFT JOIN gear_sets s ON s.set_id = ri.set_id
      ORDER BY ri.reservation_item_id ASC
    `),
    db.query(`
      SELECT edit_id, staff_id, entity_id, action, notes, edit_date
      FROM edit_history
      WHERE entity_type = 'reservation'
      ORDER BY edit_date ASC, edit_id ASC
    `),
  ]);

  const itemsByRes = new Map();
  for (const row of itemRows) {
    if (!itemsByRes.has(row.reservation_id)) itemsByRes.set(row.reservation_id, []);
    itemsByRes.get(row.reservation_id).push(row);
  }

  const histByRes = new Map();
  for (const row of histRows) {
    const key = String(row.entity_id);
    if (!histByRes.has(key)) histByRes.set(key, []);
    histByRes.get(key).push(row);
  }

  return resRows.map(r =>
    mapReservationRow(
      r,
      itemsByRes.get(r.reservation_id) || [],
      histByRes.get(String(r.reservation_id)) || []
    )
  );
}

export async function getReservationById(id, db = pool) {
  const numericId = parseReservationId(id);
  if (!numericId) return null;

  const [[resRows], [itemRows], [histRows]] = await Promise.all([
    db.query(
      `SELECT
        r.reservation_id, r.user_id, r.staff_id, r.reservation_date,
        r.checkout_date, r.checkin_date, r.pickup_delivery, r.status, r.notes,
        u.name AS user_name, u.email AS user_email, u.role AS user_role
       FROM reservations r
       JOIN users u ON u.bnumber = r.user_id
       WHERE r.reservation_id = ?`,
      [numericId]
    ),
    db.query(
      `SELECT
        ri.reservation_item_id, ri.reservation_id, ri.gear_id, ri.set_id, ri.quantity,
        g.name AS gear_name, s.name AS set_name
       FROM reservation_items ri
       LEFT JOIN gear g ON g.gear_id = ri.gear_id
       LEFT JOIN gear_sets s ON s.set_id = ri.set_id
       WHERE ri.reservation_id = ?
       ORDER BY ri.reservation_item_id ASC`,
      [numericId]
    ),
    db.query(
      `SELECT edit_id, staff_id, entity_id, action, notes, edit_date
       FROM edit_history
       WHERE entity_type = 'reservation' AND entity_id = ?
       ORDER BY edit_date ASC, edit_id ASC`,
      [String(numericId)]
    ),
  ]);

  if (!resRows.length) return null;
  return mapReservationRow(resRows[0], itemRows, histRows);
}

export async function createReservationInDb(payload, staffAccount = null) {
  const user = payload.user || {};
  const bNumber = String(user.bNumber || '').trim().toUpperCase();
  const email = String(user.email || '').trim().toLowerCase();
  const name = String(user.name || user.fullName || '').trim();
  const requestedRole = ['student', 'faculty', 'staff', 'oap'].includes(user.userType)
    ? user.userType
    : 'student';
  const items = Array.isArray(payload.items) ? payload.items : [];

  if (!/^B\d{8}$/.test(bNumber)) {
    throw new RentalError('Valid B# is required (format: B followed by 8 digits).', 400);
  }
  if (!email || !email.endsWith('@berea.edu')) {
    throw new RentalError('A valid @berea.edu email address is required.', 400);
  }
  if (!name) {
    throw new RentalError('Renter full name is required.', 400);
  }
  if (items.length === 0) {
    throw new RentalError('At least one gear item is required.', 400);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Upsert or validate renter
    const [[existingUser]] = await conn.query(
      `SELECT bnumber, email, name, role, is_active FROM users WHERE bnumber = ? FOR UPDATE`,
      [bNumber]
    );

    let effectiveRole = requestedRole;
    if (existingUser) {
      if (!existingUser.is_active) {
        throw new RentalError('This account has been deactivated and cannot reserve gear.', 403);
      }
      effectiveRole = existingUser.role;
      // Keep name fresh if changed; avoid breaking email UNIQUE constraint.
      if (name && name !== existingUser.name) {
        await conn.query(`UPDATE users SET name = ? WHERE bnumber = ?`, [name, bNumber]);
      }
    } else {
      const [[emailOwner]] = await conn.query(
        `SELECT bnumber FROM users WHERE email = ?`,
        [email]
      );
      if (emailOwner) {
        throw new RentalError(
          'This @berea.edu email is already registered under a different B#.',
          409
        );
      }
      const insertRole = requestedRole === 'oap' ? 'staff' : requestedRole;
      effectiveRole = insertRole;
      await conn.query(
        `INSERT INTO users (bnumber, email, name, role, is_active) VALUES (?, ?, ?, ?, TRUE)`,
        [bNumber, email, name, insertRole]
      );
    }

    // Validate live catalog items & availability (including combined individual + set demand per underlying gear_id)
    const catalog = await getAllItems(conn);
    const catalogById = new Map(catalog.map(i => [i.id, i]));
    const [setItemRows] = await conn.query(`SELECT set_id, gear_id, quantity FROM set_items`);
    const partsBySet = new Map();
    for (const row of setItemRows) {
      if (!partsBySet.has(row.set_id)) partsBySet.set(row.set_id, []);
      partsBySet.get(row.set_id).push(row);
    }

    const requestedTotals = new Map();
    const underlyingGearDemand = new Map();

    const parsedItems = items.map(item => {
      const parsed = parseItemId(item.itemId);
      if (!parsed) {
        throw new RentalError(`Invalid item ID: ${item.itemId}`, 400);
      }
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new RentalError('Item quantity must be a positive integer.', 400);
      }
      const catalogItem = catalogById.get(item.itemId);
      if (!catalogItem) {
        throw new RentalError(`Item ${item.itemId} is no longer available.`, 404);
      }
      if (catalogItem.facultyOnly && effectiveRole === 'student' && !staffAccount) {
        throw new RentalError(`${catalogItem.name} is restricted to Faculty & Staff.`, 403);
      }

      const nextRequested = (requestedTotals.get(item.itemId) || 0) + qty;
      if (nextRequested > catalogItem.availableQuantity) {
        throw new RentalError(
          `Only ${catalogItem.availableQuantity} unit(s) of ${catalogItem.name} are currently available.`,
          409
        );
      }
      requestedTotals.set(item.itemId, nextRequested);

      // Accumulate underlying gear_id demand so mixed individual gear + sets cannot overbook shared stock
      if (parsed.kind === 'gear') {
        underlyingGearDemand.set(
          parsed.dbId,
          (underlyingGearDemand.get(parsed.dbId) || 0) + qty
        );
      } else {
        const parts = partsBySet.get(parsed.dbId) || [];
        for (const p of parts) {
          underlyingGearDemand.set(
            p.gear_id,
            (underlyingGearDemand.get(p.gear_id) || 0) + qty * Number(p.quantity)
          );
        }
      }

      const pickupSql = combineDateTimeSql(item.dateNeeded, item.pickupTime, '09:00');
      const returnSql = combineDateTimeSql(item.returnDate, item.returnTime, '17:00');
      if (returnSql <= pickupSql) {
        throw new RentalError(
          `Return date/time must be after pickup date/time for ${catalogItem.name}.`,
          400
        );
      }

      return {
        ...item,
        parsed,
        qty,
        itemName: catalogItem.name,
        pickupSql,
        returnSql,
        pickupTime: item.pickupTime || '09:00',
        returnTime: item.returnTime || '17:00',
        fulfillment: item.fulfillment === 'Delivery' ? 'Delivery' : 'Pickup',
        deliveryLocation: item.fulfillment === 'Delivery' ? String(item.deliveryLocation || '').trim() || undefined : undefined,
      };
    });

    for (const [gearDbId, totalNeeded] of underlyingGearDemand.entries()) {
      const gearItem = catalogById.get(formatGearId(gearDbId));
      if (!gearItem || totalNeeded > gearItem.availableQuantity) {
        throw new RentalError(
          `Not enough stock for ${gearItem ? gearItem.name : formatGearId(gearDbId)}: requested ${totalNeeded} across items/sets, only ${gearItem ? gearItem.availableQuantity : 0} available.`,
          409
        );
      }
    }

    // Compute reservation-level earliest checkout & latest checkin
    const earliestCheckout = parsedItems.map(i => i.pickupSql).sort()[0];
    const latestCheckin = parsedItems.map(i => i.returnSql).sort().reverse()[0];
    const hasDelivery = parsedItems.some(i => i.fulfillment === 'Delivery');
    const firstDeliveryLoc = parsedItems.find(i => i.deliveryLocation)?.deliveryLocation;

    const validStaff = await resolveValidStaffUsername(conn, staffAccount?.username || payload.staffId);
    const initialDbStatus =
      validStaff && payload.initialStatus && statusToDb(payload.initialStatus)
        ? statusToDb(payload.initialStatus)
        : 'pending';

    const meta = {
      deliveryLocation: firstDeliveryLoc,
      itemSchedules: parsedItems.map(i => ({
        itemId: i.itemId,
        quantity: i.qty,
        dateNeeded: i.dateNeeded,
        pickupTime: i.pickupTime,
        returnDate: i.returnDate,
        returnTime: i.returnTime,
        fulfillment: i.fulfillment,
        deliveryLocation: i.deliveryLocation,
      })),
      ...(initialDbStatus === 'checked_out' ? { actualCheckoutDate: earliestCheckout.slice(0, 10) } : {}),
    };

    const fullNotes = serializeNotesField(payload.notes || '', meta);

    const [insertRes] = await conn.query(
      `INSERT INTO reservations (
        user_id, staff_id, checkout_date, checkin_date, pickup_delivery, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        bNumber,
        validStaff,
        earliestCheckout,
        latestCheckin,
        hasDelivery ? 'delivery' : 'pickup',
        initialDbStatus,
        fullNotes,
      ]
    );

    const newReservationId = insertRes.insertId;

    for (const item of parsedItems) {
      await conn.query(
        `INSERT INTO reservation_items (reservation_id, gear_id, set_id, quantity)
         VALUES (?, ?, ?, ?)`,
        [
          newReservationId,
          item.parsed.kind === 'gear' ? item.parsed.dbId : null,
          item.parsed.kind === 'set' ? item.parsed.dbId : null,
          item.qty,
        ]
      );
    }

    if (validStaff) {
      await insertHistory(
        conn,
        validStaff,
        'reservation',
        newReservationId,
        `Manual reservation created (${statusToApi(initialDbStatus)})`,
        parsedItems.reduce((s, i) => s + i.qty, 0),
        `For ${name} (${bNumber})`
      );
    }

    const created = await getReservationById(newReservationId, conn);
    await conn.commit();
    return created;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function updateReservationInDb(id, body, staffAccount = null) {
  const numericId = parseReservationId(id);
  if (!numericId) {
    throw new RentalError(`Invalid reservation ID: ${id}`, 400);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[existing]] = await conn.query(
      `SELECT * FROM reservations WHERE reservation_id = ? FOR UPDATE`,
      [numericId]
    );
    if (!existing) {
      throw new RentalError(`Reservation ${id} not found.`, 404);
    }

    const { notes: existingNotes, meta: existingMeta } = parseNotesField(existing.notes);
    const nextDbStatus = body.status ? statusToDb(body.status) : existing.status;
    if (!nextDbStatus) {
      throw new RentalError(`Unsupported status: ${body.status}`, 400);
    }

    const validStaff = await resolveValidStaffUsername(conn, staffAccount?.username || body.staffId);
    const nextStaffId = validStaff || existing.staff_id;
    const nextNotes = body.notes !== undefined ? String(body.notes) : existingNotes;
    const nextMeta = { ...existingMeta };

    if (body.conditionNotes !== undefined) nextMeta.conditionNotes = body.conditionNotes;
    if (body.returnCondition !== undefined) nextMeta.returnCondition = body.returnCondition;
    if (body.needsCleaning !== undefined) nextMeta.needsCleaning = Boolean(body.needsCleaning);
    if (body.denialReason !== undefined) nextMeta.denialReason = String(body.denialReason || '').trim();
    if (body.checkoutDate) nextMeta.actualCheckoutDate = body.checkoutDate;
    if (body.checkinDate) nextMeta.actualCheckinDate = body.checkinDate;

    const fullNotes = serializeNotesField(nextNotes, nextMeta);

    await conn.query(
      `UPDATE reservations
       SET status = ?, staff_id = ?, notes = ?
       WHERE reservation_id = ?`,
      [nextDbStatus, nextStaffId, fullNotes, numericId]
    );

    // On check-in / return, if damaged or needs cleaning, increment gear.maintenance_count
    // so damaged/dirty units immediately decrement available inventory until cleared.
    if (nextDbStatus === 'returned' && existing.status !== 'returned') {
      const holdFromStock = nextMeta.returnCondition === 'Damaged' || Boolean(nextMeta.needsCleaning);
      if (holdFromStock) {
        const [resItems] = await conn.query(
          `SELECT gear_id, set_id, quantity FROM reservation_items WHERE reservation_id = ?`,
          [numericId]
        );

        const gearQtyMap = new Map();
        for (const ri of resItems) {
          if (ri.gear_id != null) {
            gearQtyMap.set(ri.gear_id, (gearQtyMap.get(ri.gear_id) || 0) + Number(ri.quantity));
          } else if (ri.set_id != null) {
            const [setParts] = await conn.query(
              `SELECT gear_id, quantity FROM set_items WHERE set_id = ?`,
              [ri.set_id]
            );
            for (const sp of setParts) {
              const total = Number(ri.quantity) * Number(sp.quantity);
              gearQtyMap.set(sp.gear_id, (gearQtyMap.get(sp.gear_id) || 0) + total);
            }
          }
        }

        const dbCondition = conditionToDb(nextMeta.returnCondition);
        for (const [gearId, qty] of gearQtyMap.entries()) {
          await conn.query(
            `UPDATE gear
             SET maintenance_count = LEAST(total_quantity, maintenance_count + ?),
                 condition_status = IF(? = 'damaged', 'damaged', condition_status),
                 needs_cleaning = IF(?, TRUE, needs_cleaning)
             WHERE gear_id = ?`,
            [qty, dbCondition || 'good', Boolean(nextMeta.needsCleaning), gearId]
          );

          await insertHistory(
            conn,
            validStaff,
            'gear',
            gearId,
            nextMeta.returnCondition === 'Damaged'
              ? 'Held for repair on check-in'
              : 'Held for cleaning on check-in',
            qty,
            nextMeta.conditionNotes || null
          );
        }
      }
    }

    // Record audit history for OAP staff actions
    if (validStaff) {
      const action =
        body.historyEntry?.action ||
        (body.status ? `Ticket status set to ${statusToApi(nextDbStatus)}` : 'Updated reservation notes');
      const histNote = body.denialReason
        ? `Reason: ${body.denialReason}`
        : body.conditionNotes || null;
      await insertHistory(conn, validStaff, 'reservation', numericId, action, null, histNote);
    }

    const updated = await getReservationById(numericId, conn);
    await conn.commit();
    return updated;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function markGearReadyInDb(gearIdStr, staffAccount = null, fallbackStaffId = null) {
  const parsed = parseItemId(gearIdStr);
  if (!parsed || parsed.kind !== 'gear') {
    throw new RentalError(`Invalid gear ID: ${gearIdStr}`, 400);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[gearRow]] = await conn.query(
      `SELECT gear_id, maintenance_count FROM gear WHERE gear_id = ? FOR UPDATE`,
      [parsed.dbId]
    );
    if (!gearRow) {
      throw new RentalError(`Gear item ${gearIdStr} not found.`, 404);
    }

    const restoredUnits = Number(gearRow.maintenance_count) || 0;
    await conn.query(
      `UPDATE gear
       SET condition_status = 'good',
           needs_cleaning = FALSE,
           maintenance_count = 0
       WHERE gear_id = ?`,
      [parsed.dbId]
    );

    const validStaff = await resolveValidStaffUsername(conn, staffAccount?.username || fallbackStaffId);
    await insertHistory(
      conn,
      validStaff,
      'gear',
      parsed.dbId,
      'Marked cleaned/repaired and restored to available stock',
      restoredUnits || 1,
      null
    );

    await conn.commit();
    return { gearId: formatGearId(parsed.dbId), restoredUnits };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/**
 * Rental-only user analytics for StaffDashboard:
 * - activeAccountsCount: registered renter accounts in `users` with is_active = TRUE.
 * - activeRentersNow: distinct renters who currently have an open reservation
 *   (status IN ('pending', 'approved', 'checked_out')).
 * - uniqueRentersInRange: distinct renters who placed non-denied/non-cancelled
 *   reservations whose checkout_date falls within [startDate, endDate] (inclusive).
 */
export async function getRentalUserAnalytics({ startDate = null, endDate = null } = {}, db = pool) {
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (startDate && !isoDate.test(startDate)) {
    throw new RentalError('Invalid start date format. Expected YYYY-MM-DD.', 400);
  }
  if (endDate && !isoDate.test(endDate)) {
    throw new RentalError('Invalid end date format. Expected YYYY-MM-DD.', 400);
  }
  if (startDate && endDate && startDate > endDate) {
    throw new RentalError('Start date cannot be after end date.', 400);
  }

  const whereParts = [`r.status NOT IN ('denied', 'cancelled')`];
  const params = [];
  if (startDate) {
    whereParts.push(`r.checkout_date >= ?`);
    params.push(`${startDate} 00:00:00`);
  }
  if (endDate) {
    whereParts.push(`r.checkout_date <= ?`);
    params.push(`${endDate} 23:59:59`);
  }
  const whereClause = whereParts.join(' AND ');

  const [[activeAcctRows], [activeNowRows], [rangeRows]] = await Promise.all([
    db.query(`SELECT COUNT(*) AS count FROM users WHERE is_active = TRUE`),
    db.query(`
      SELECT COUNT(DISTINCT user_id) AS count
      FROM reservations
      WHERE status IN ('pending', 'approved', 'checked_out')
    `),
    db.query(
      `SELECT
         u.bnumber,
         u.name,
         u.email,
         u.role,
         COUNT(r.reservation_id) AS reservation_count
       FROM reservations r
       JOIN users u ON u.bnumber = r.user_id
       WHERE ${whereClause}
       GROUP BY u.bnumber, u.name, u.email, u.role
       ORDER BY reservation_count DESC, u.name ASC`,
      params
    ),
  ]);

  const byRole = { student: 0, faculty: 0, staff: 0 };
  let totalReservationsInRange = 0;

  const uniqueRenters = rangeRows.map(row => {
    const count = Number(row.reservation_count) || 0;
    totalReservationsInRange += count;
    if (row.role === 'student') byRole.student += 1;
    else if (row.role === 'faculty') byRole.faculty += 1;
    else byRole.staff += 1;
    return {
      bNumber: row.bnumber,
      name: row.name,
      email: row.email,
      role: row.role,
      reservationCount: count,
    };
  });

  return {
    activeAccountsCount: Number(activeAcctRows[0]?.count || 0),
    activeRentersNow: Number(activeNowRows[0]?.count || 0),
    uniqueRentersInRange: uniqueRenters.length,
    totalReservationsInRange,
    byRole,
    range: {
      startDate: startDate || null,
      endDate: endDate || null,
    },
    renters: uniqueRenters,
  };
}
