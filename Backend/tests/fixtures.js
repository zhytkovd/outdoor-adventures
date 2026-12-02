export const validGear = {
  name: 'Two-person tent',
  category_id: 1,
  subcategory_id: 2,
  total_quantity: 4,
  maintenance_count: 0,
  unit_cost: 125.5,
  condition_status: 'good',
  purchase_date: '2025-01-15',
  expiration_date: null,
  description: 'A test fixture',
  size: '2-person',
  needs_cleaning: false,
  delivery_allowed: true,
  faculty_only: false,
  is_high_risk: false,
  is_active: true,
};

export function jsonRequest(url, body, init = {}) {
  return new Request(`http://localhost${url}`, {
    method: 'POST',
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers || {}) },
    body: JSON.stringify(body),
  });
}

export async function responseJson(response) {
  return { status: response.status, body: await response.json() };
}
