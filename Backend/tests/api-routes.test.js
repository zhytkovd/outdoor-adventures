import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonRequest, responseJson, validGear } from './fixtures.js';

const requireStaff = vi.fn(async request => {
  if (request.headers.get('authorization') === 'Bearer test-staff') {
    return { account: { id: 1, username: 'admin', isActive: true }, denied: null };
  }
  return { account: null, denied: Response.json({ error: 'Staff login required.' }, { status: 401 }) };
});
const listGear = vi.fn();
const createGear = vi.fn();
const getGearById = vi.fn();
const updateGear = vi.fn();
const validateGearCategory = vi.fn();

vi.mock('../lib/staffAuth', () => ({ requireStaff }));
vi.mock('../lib/gear/gear', () => ({
  listGear, createGear, getGearById, updateGear, validateGearCategory,
}));

const collectionRoute = await import('../app/api/gear/route.js');
const itemRoute = await import('../app/api/gear/[id]/route.js');

describe('gear API endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateGearCategory.mockResolvedValue(null);
  });

  it('requires staff authentication for listing gear', async () => {
    const result = await responseJson(await collectionRoute.GET(new Request('http://localhost/api/gear')));
    expect(result).toEqual({ status: 401, body: { error: 'Staff login required.' } });
    expect(listGear).not.toHaveBeenCalled();
  });

  it('lists inventory for an authenticated staff member', async () => {
    listGear.mockResolvedValue([{ gear_id: 7, name: 'Tent', category_name: 'Camping' }]);
    const result = await responseJson(await collectionRoute.GET(
      new Request('http://localhost/api/gear', { headers: { authorization: 'Bearer test-staff' } }),
    ));
    expect(result).toEqual({ status: 200, body: [{ gear_id: 7, name: 'Tent', category_name: 'Camping' }] });
  });

  it('rejects invalid inventory data before database writes', async () => {
    const result = await responseJson(await collectionRoute.POST(
      jsonRequest('/api/gear', { ...validGear, total_quantity: 0 }, { headers: { authorization: 'Bearer test-staff' } }),
    ));
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/Quantity/);
    expect(createGear).not.toHaveBeenCalled();
  });

  it('creates inventory after validating category and subcategory ownership', async () => {
    createGear.mockResolvedValue(88);
    const result = await responseJson(await collectionRoute.POST(
      jsonRequest('/api/gear', validGear, { headers: { authorization: 'Bearer test-staff' } }),
    ));
    expect(result).toEqual({ status: 201, body: { message: 'Gear created successfully', gear_id: 88 } });
    expect(validateGearCategory).toHaveBeenCalledWith(1, 2);
    expect(createGear).toHaveBeenCalledWith(validGear);
  });

  it('returns category/subcategory validation errors without creating gear', async () => {
    validateGearCategory.mockResolvedValue('Subcategory does not belong to the specified category');
    const result = await responseJson(await collectionRoute.POST(
      jsonRequest('/api/gear', validGear, { headers: { authorization: 'Bearer test-staff' } }),
    ));
    expect(result).toEqual({ status: 400, body: { error: 'Subcategory does not belong to the specified category' } });
    expect(createGear).not.toHaveBeenCalled();
  });

  it('validates item ids and returns 404 for missing inventory', async () => {
    const invalid = await responseJson(await itemRoute.GET(
      new Request('http://localhost/api/gear/not-an-id', { headers: { authorization: 'Bearer test-staff' } }),
      { params: Promise.resolve({ id: 'not-an-id' }) },
    ));
    expect(invalid).toEqual({ status: 400, body: { error: 'Invalid gear ID' } });

    getGearById.mockResolvedValue(null);
    const missing = await responseJson(await itemRoute.GET(
      new Request('http://localhost/api/gear/44', { headers: { authorization: 'Bearer test-staff' } }),
      { params: Promise.resolve({ id: '44' }) },
    ));
    expect(missing).toEqual({ status: 404, body: { error: "Gear doesn't exist" } });
  });

  it('updates an existing inventory item and reports missing updates', async () => {
    updateGear.mockResolvedValueOnce(1);
    const updated = await responseJson(await itemRoute.PUT(
      jsonRequest('/api/gear/7', validGear, { method: 'PUT', headers: { authorization: 'Bearer test-staff' } }),
      { params: Promise.resolve({ id: '7' }) },
    ));
    expect(updated).toEqual({ status: 200, body: { message: 'Gear updated successfully' } });

    updateGear.mockResolvedValueOnce(0);
    const missing = await responseJson(await itemRoute.PUT(
      jsonRequest('/api/gear/7', validGear, { method: 'PUT', headers: { authorization: 'Bearer test-staff' } }),
      { params: Promise.resolve({ id: '7' }) },
    ));
    expect(missing).toEqual({ status: 404, body: { error: 'Gear not found' } });
  });
});
