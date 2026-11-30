const pool = require("../../db");

async function getDashboardStats() {
  // counts reserved, rentals, due soon and overdue
  // returns them in a JSON
  const [rows] = await pool.query(`
        SELECT
            COUNT(CASE WHEN status = 'approved'
            AND checkout_date >= CURDATE()
            THEN 1 END) AS reserved,

            COUNT(CASE WHEN status = 'checked_out'
            AND checkin_date > DATE_ADD(CURDATE(), INTERVAL 3 DAY)
            THEN 1 END) AS active,

            COUNT(CASE WHEN status = 'checked_out'
            AND checkin_date BETWEEN CURDATE()
            AND DATE_ADD(CURDATE(), INTERVAL 3 DAY) 
            THEN 1 END) AS dueSoon,

            COUNT(CASE WHEN status = 'checked_out'
            AND checkin_date < CURDATE()
            THEN 1 END) AS overdue
           
        FROM reservations
       
        `);

  return {
    reserved: rows[0].reserved,
    active: rows[0].active,
    dueSoon: rows[0].dueSoon,
    overdue: rows[0].overdue,
  };
}

async function getRecentRentals() {
  const [rows] = await pool.query(`
        SELECT
        r.reservation_id,
        u.name AS student,
        GROUP_CONCAT(
            COALESCE(g.name, gs.name)
            ORDER BY COALESCE(g.name, gs.name)
            SEPARATOR ', '
        ) AS gear,
        r.checkin_date,
        r.status
    FROM reservations AS r
    JOIN users AS u ON r.user_id = u.bnumber
    LEFT JOIN reservation_items AS ri ON r.reservation_id = ri.reservation_id
    LEFT JOIN gear AS g ON ri.gear_id = g.gear_id
    LEFT JOIN gear_sets AS gs ON ri.set_id = gs.set_id
    GROUP BY
        r.reservation_id,
        u.name,
        r.checkin_date,
        r.status,
        r.reservation_date
    ORDER BY r.reservation_date DESC, r.reservation_id DESC
    LIMIT 10;`);

  return rows;
}

module.exports = { getDashboardStats, getRecentRentals };
