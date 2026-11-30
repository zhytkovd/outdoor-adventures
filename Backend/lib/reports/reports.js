const pool = require("../../db");

getRentalStats(filters);

getRentalStatusBreakdown(filters);

getGearStatusBreakdown();

getRentalHistory(filters);

getGearDemand(filters);

getActiveUsers();

module.exports = {
  getRentalStats,
  getRentalStatusBreakdown,
  getGearStatusBreakdown,
  getRentalHistory,
  getGearDemand,
  getActiveUsers,
};
