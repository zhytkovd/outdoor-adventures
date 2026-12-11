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

function validateId(id) {
  if (!["string", "number"].includes(typeof id)) {
    return null;
  }

  if (!/^\d+$/.test(String(id))) {
    return null;
  }

  const value = Number(id);

  if (
    !Number.isInteger(value) ||
    value <= 0 ||
    value > 2147483647
  ) {
    return null;
  }

  return value;
}

function validateDonorData(data, isUpdate = false) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "Invalid donor data";
  }

  if (
    typeof data.name !== "string" ||
    !data.name.trim() ||
    data.name.length > 255
  ) {
    return "Invalid donor name";
  }

  const validTypes = ["individual", "organization"];

  if (
    (isUpdate || data.type != null) &&
    !validTypes.includes(data.type)
  ) {
    return "Invalid donor type";
  }

  const optionalFields = {
    email: 255,
    phone: 30,
    contact_name: 255,
    notes: 16383,
  };

  for (const [field, limit] of Object.entries(optionalFields)) {
    if (
      data[field] != null &&
      (typeof data[field] !== "string" ||
        data[field].length > limit)
    ) {
      return `Invalid ${field}`;
    }
  }

  return null;
}

function validateContributionData(data, isUpdate = false) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "Invalid contribution data";
  }

  if (validateId(data.donor_id) === null) {
    return "Invalid donor ID";
  }

  const validTypes = ["Grant", "Gear", "Campaign", "Other"];

  if (!validTypes.includes(data.type)) {
    return "Invalid contribution type";
  }

  const value = isUpdate
    ? data.estimated_value
    : data.estimated_value ?? 0;

  if (
    !["string", "number"].includes(typeof value) ||
    !/^\d{1,10}(\.\d{1,2})?$/.test(String(value))
  ) {
    return "Invalid estimated value";
  }

  const gearItems = isUpdate
    ? data.gear_items
    : data.gear_items ?? 0;

  if (
    !["string", "number"].includes(typeof gearItems) ||
    !/^\d+$/.test(String(gearItems)) ||
    Number(gearItems) > 4294967295
  ) {
    return "Invalid gear item count";
  }

  if (
    typeof data.gift_date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.gift_date) ||
    !isValidDate(data.gift_date) ||
    data.gift_date < "1000-01-01"
  ) {
    return "Invalid gift date";
  }

  return null;
}


module.exports = {
  buildDateFilter,
  validateDateFilters,
  validateId,
  validateDonorData,
  validateContributionData,
};

