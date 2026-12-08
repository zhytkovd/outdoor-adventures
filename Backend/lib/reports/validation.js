function validateDateFilters(filters) {
  const period_values = ["all", "month", "year", "custom"];

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

  if (!period_values.includes(filters.period)) {
    return "Invalid reporting period";
  }

  if (filters.period === "custom") {
    if (!filters.startDate || !filters.endDate) {
      return "Start and end dates are required";
    }
    if (!dateRegex.test(filters.startDate)) {
      return "Invalid start date format";
    }
    if (!dateRegex.test(filters.endDate)) {
      return "Invalid end date format";
    }
    if (!isValidDate(filters.startDate)) {
      return "Invalid start date";
    }

    if (!isValidDate(filters.endDate)) {
      return "Invalid end date";
    }
    if (filters.startDate > filters.endDate) {
      return "Start date cannot be after end date";
    }
  }
  return null; // All filters passed validation
}

function isValidDate(value) {
  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function buildDateFilter(filters) {
  if (filters.period === "all") {
    return { start: null, end: null };
  } else if (filters.period === "month") {
    const end = new Date();
    const start = new Date(end);

    start.setMonth(start.getMonth() - 1);

    return {
      start: start.toISOString().slice(0, 10), //Converts the date into YYYY-MM-DD format using UTC.
      end: end.toISOString().slice(0, 10), //Converts the date into YYYY-MM-DD format using UTC.
    };
  } else if (filters.period === "year") {
    const end = new Date();
    const start = new Date(end);

    start.setFullYear(start.getFullYear() - 1);

    return {
      start: start.toISOString().slice(0, 10), //Converts the date into YYYY-MM-DD format using UTC.
      end: end.toISOString().slice(0, 10), //Converts the date into YYYY-MM-DD format using UTC.
    };
  } else if (filters.period === "custom") {
    return {
      start: filters.startDate,
      end: filters.endDate,
    };
  }
}

module.exports = {
  buildDateFilter,
  validateDateFilters,
};