const pool = require("../../db");

async function getRentalStats(filters) {
  const dateClause =
    filters.start && filters.end ? " AND r.checkout_date BETWEEN ? AND ?" : "";

  const params =
    filters.start && filters.end ? [filters.start, filters.end] : [];

  const [rows] = await pool.query(
    `
        SELECT
    COUNT(DISTINCT r.reservation_id) AS totalRentals,
    COUNT(DISTINCT ri.gear_id) AS uniqueItems
    FROM reservations AS r
    LEFT JOIN reservation_items AS ri
    ON r.reservation_id = ri.reservation_id
    WHERE r.status IN ('approved', 'checked_out', 'returned')
    ${dateClause}`,
    params,
  );

  const [result] = await pool.query(
    `SELECT AVG(DATEDIFF(r.checkin_date, r.checkout_date)) AS averageDuration
   FROM reservations AS r
   WHERE r.status IN ('approved', 'checked_out', 'returned')
   ${dateClause}`,
    params,
  );

  return {
    totalRentals: rows[0].totalRentals,
    uniqueItems: rows[0].uniqueItems,
    averageDuration: Number(result[0].averageDuration ?? 0),
  };
}

async function getRentalStatusBreakdown(filters) {
  const dateClause =
    filters.start && filters.end ? " AND checkout_date BETWEEN ? AND ?" : "";

  const params =
    filters.start && filters.end ? [filters.start, filters.end] : [];

  const [rows] = await pool.query(
    `
        SELECT
        COUNT(CASE WHEN status = 'approved'
            AND checkout_date >= CURDATE()
            THEN 1 END) AS reserved,
        COUNT(CASE WHEN status = 'checked_out'
            AND checkin_date > DATE_ADD(CURDATE(), INTERVAL 3 DAY)
            THEN 1 END) AS active,
        COUNT(CASE WHEN status = 'checked_out'
            AND checkin_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 3 DAY)
            THEN 1 END) AS dueSoon,
        COUNT(CASE WHEN status = 'checked_out'
            AND checkin_date < CURDATE()
            THEN 1 END) AS overdue,
        COUNT(CASE WHEN status = 'returned' THEN 1 END) AS returned
        FROM reservations 
        WHERE status IN ('approved', 'checked_out', 'returned')
        ${dateClause}`,
    params,
  );

  return rows[0];
}

async function getGearStatusBreakdown() {
  const [rows] = await pool.query(`
    SELECT
        g.gear_id,
        g.total_quantity,
        g.is_active,
        g.condition_status,
        g.needs_cleaning,
        COALESCE(rented.rentedQuantity, 0) AS rentedQuantity

    FROM gear AS g

    LEFT JOIN (
        SELECT
            ri.gear_id,
            SUM(ri.quantity) AS rentedQuantity

        FROM reservations AS r
        JOIN reservation_items AS ri
            ON r.reservation_id = ri.reservation_id

        WHERE r.status = 'checked_out'
        AND ri.gear_id IS NOT NULL

        GROUP BY ri.gear_id
    ) AS rented
        ON g.gear_id = rented.gear_id
  `);

  const stats = {
    maintenance: 0,
    inactive: 0,
    rented: 0,
    available: 0,
  };

  for (const gear of rows) {
    const total = Number(gear.total_quantity);
    const rented = Math.min(total, Number(gear.rentedQuantity));
    const remaining = total - rented;

    stats.rented += rented;

    if (Number(gear.is_active) === 0) {
      stats.inactive += remaining;
    } else if (
      gear.condition_status === "damaged" ||
      Number(gear.needs_cleaning) === 1
    ) {
      stats.maintenance += remaining;
    } else {
      stats.available += remaining;
    }
  }

  return stats;
}

async function getRentalHistory(filters) {
  const dateClause =
    filters.start && filters.end ? " AND r.checkout_date BETWEEN ? AND ?" : "";

  const params =
    filters.start && filters.end ? [filters.start, filters.end] : [];

  const [rows] = await pool.query(
    `
        SELECT
        r.reservation_id,
        u.name AS student,
        GROUP_CONCAT(
             g.name
            ORDER BY g.name
            SEPARATOR ', '
        ) AS gear,
        r.checkout_date,
        r.checkin_date,
        r.status
    FROM reservations AS r
    JOIN users AS u ON r.user_id = u.bnumber
    LEFT JOIN reservation_items AS ri ON r.reservation_id = ri.reservation_id
    LEFT JOIN gear AS g ON ri.gear_id = g.gear_id
    WHERE r.status IN ('approved', 'checked_out', 'returned')
    ${dateClause}
    GROUP BY
        r.reservation_id,
        u.name,
        r.checkin_date,
        r.checkout_date,
        r.status,
        r.reservation_date
    ORDER BY r.reservation_date DESC, r.reservation_id DESC`,
    params,
  );

  return rows;
}

async function getGearDemand(filters) {
  const dateClause =
    filters.start && filters.end ? " AND r.checkout_date BETWEEN ? AND ?" : "";

  const params =
    filters.start && filters.end ? [filters.start, filters.end] : [];

  const [rows] = await pool.query(
    `
    SELECT
        g.gear_id,
        g.name,

        COUNT(DISTINCT r.reservation_id) AS timesRented,

        COALESCE(SUM(
            CASE
                WHEN r.reservation_id IS NOT NULL
                THEN ri.quantity
                ELSE 0
            END
        ), 0) AS unitsRented

    FROM gear AS g

    LEFT JOIN reservation_items AS ri
        ON g.gear_id = ri.gear_id

    LEFT JOIN reservations AS r
        ON ri.reservation_id = r.reservation_id
        AND r.status IN ('approved', 'checked_out', 'returned')
        ${dateClause}

    GROUP BY
        g.gear_id,
        g.name

    ORDER BY timesRented DESC, unitsRented DESC, g.name ASC
    `,
    params,
  );

  const gearDemand = rows.map((gear) => ({
    gear_id: gear.gear_id,
    name: gear.name,
    timesRented: Number(gear.timesRented),
    unitsRented: Number(gear.unitsRented),
  }));

  const mostRented = gearDemand.slice(0, 5);

  const leastRented = [...gearDemand]
    .sort(
      (a, b) =>
        a.timesRented - b.timesRented ||
        a.unitsRented - b.unitsRented ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 5);

  return {
    mostRented,
    leastRented,
  };
}

async function createDonor(info) {
  const [result] = await pool.query(`
    INSERT INTO donors (
      name, email, phone, notes, type, contact_name
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `, [
    info.name,
    info.email ?? null,
    info.phone ?? null,
    info.notes ?? null,
    info.type ?? "individual",
    info.contact_name ?? null
  ]);

  return result.insertId;
}

async function deleteDonor(id) {
  const [result] = await pool.query(`
    DELETE FROM donors
    WHERE id = ?
  `, [id]);

  return result.affectedRows > 0;
}


async function getDonors() {
  const [rows] = await pool.query(`
    SELECT *
    FROM donors
    ORDER BY name ASC
  `);
  return rows;
}

async function updateDonorInfo(id, info) {
  const [result] = await pool.query(`
    UPDATE donors
    SET
      name = ?,
      email = ?,
      phone = ?,
      notes = ?,
      type = ?,
      contact_name = ?
    WHERE id = ?
  `, [
    info.name,
    info.email ?? null,
    info.phone ?? null,
    info.notes ?? null,
    info.type,
    info.contact_name ?? null,
    id
  ]);

  return result.affectedRows > 0;
}


async function getDonorStats() {
  const [rows] = await pool.query(`
    SELECT
      COALESCE(SUM(estimated_value), 0) AS total_support,
      COALESCE(SUM(gear_items), 0) AS gear_donated,
      COUNT(DISTINCT donor_id) AS total_donors
    FROM donor_contributions
  `);

  return rows[0];
}

async function getDonorById(id) {
  const [rows] = await pool.query(`
    SELECT *
    FROM donors
    WHERE id = ?
  `, [id]);

  return rows[0] ?? null;
}

async function createContribution(info) {
  const [result] = await pool.query(`
    INSERT INTO donor_contributions (
      donor_id,
      estimated_value,
      gear_items,
      gift_date,
      type
    )
    VALUES (?, ?, ?, ?, ?)
  `, [
    info.donor_id,
    info.estimated_value ?? 0,
    info.gear_items ?? 0,
    info.gift_date,
    info.type
  ]);

  return result.insertId;
}

async function deleteContribution(id) {
  const [result] = await pool.query(`
    DELETE FROM donor_contributions
    WHERE id = ?
  `, [id]);

  return result.affectedRows > 0;
}

async function getContributionById(id) {
  const [rows] = await pool.query(`
    SELECT
      dc.*,
      d.name AS donor_name
    FROM donor_contributions dc
    JOIN donors d ON dc.donor_id = d.id
    WHERE dc.id = ?
  `, [id]);

  return rows[0] ?? null;
}


async function getContributions() {
  const [rows] = await pool.query(`
    SELECT
      dc.*,
      d.name AS donor_name
    FROM donor_contributions dc
    JOIN donors d ON dc.donor_id = d.id
    ORDER BY dc.gift_date DESC
  `);

  return rows;
}


async function updateContributionInfo(id, info) {
  const [result] = await pool.query(`
    UPDATE donor_contributions
    SET
      donor_id = ?,
      estimated_value = ?,
      gear_items = ?,
      gift_date = ?,
      type = ?
    WHERE id = ?
  `, [
    info.donor_id,
    info.estimated_value,
    info.gear_items,
    info.gift_date,
    info.type,
    id
  ]);

  return result.affectedRows > 0;
}

async function getContributionsByDonorId(id) {
  const [rows] = await pool.query(`
    SELECT *
    FROM donor_contributions
    WHERE donor_id = ?
    ORDER BY gift_date DESC
  `, [id]);

  return rows;
}



async function getActiveUsers() {
  const [rows] = await pool.query(`
    SELECT
        COUNT(DISTINCT r.user_id) AS activeUsers
    FROM reservations AS r
    WHERE r.status = 'checked_out'
  `);

  return Number(rows[0].activeUsers);
}


module.exports = {
  // Rental reports
  getRentalStats,
  getRentalStatusBreakdown,
  getRentalHistory,

  // Gear reports
  getGearStatusBreakdown,
  getGearDemand,

  // User reports
  getActiveUsers,

  // Donor management
  getDonors,
  getDonorById,
  createDonor,
  updateDonorInfo,
  deleteDonor,

  // Contribution management
  getContributions,
  getContributionById,
  getContributionsByDonorId,
  createContribution,
  updateContributionInfo,
  deleteContribution,

  // Donor reports
  getDonorStats,
};
