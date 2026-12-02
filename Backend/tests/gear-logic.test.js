import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
const execute = vi.fn();
const pool = (await import('../db.js')).default;
pool.query = query;
pool.execute = execute;
const { validateGearCategory, createGear, updateGear } = await import('../lib/gear/gear.js');

describe('gear data access logic', () => {
  beforeEach(() => {
    query.mockReset();
    execute.mockReset();
  });

  it('accepts an existing category with no subcategory', async () => {
    query.mockResolvedValueOnce([[{ category_id: 1 }]]);
    await expect(validateGearCategory(1, null)).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing category', async () => {
    query.mockResolvedValueOnce([[]]);
    await expect(validateGearCategory(999, null)).resolves.toBe('Category not found');
  });

  it('rejects a subcategory belonging to another category', async () => {
    query
      .mockResolvedValueOnce([[{ category_id: 1 }]])
      .mockResolvedValueOnce([[]]);
    await expect(validateGearCategory(1, 22)).resolves.toBe('Subcategory does not belong to the specified category');
  });

  it('passes the complete inventory fields to INSERT', async () => {
    execute.mockResolvedValueOnce([{ insertId: 42 }]);
    const item = {
      name: 'Tent', description: null, category_id: 1, subcategory_id: null, size: null,
      total_quantity: 2, unit_cost: 50, purchase_date: '2025-01-01', expiration_date: null,
      condition_status: 'good', maintenance_count: 0, needs_cleaning: false,
      delivery_allowed: true, faculty_only: false, is_high_risk: false, is_active: true,
    };
    await expect(createGear(item)).resolves.toBe(42);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO gear'), expect.arrayContaining(['Tent', 1, 2, 50]));
  });

  it('returns affected row count for edits', async () => {
    execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
    const item = {
      name: 'Updated tent', description: 'Updated', category_id: 1, subcategory_id: null, size: null,
      total_quantity: 3, unit_cost: 60, purchase_date: '2025-01-01', expiration_date: null,
      condition_status: 'minor_wear', maintenance_count: 1, needs_cleaning: false,
      delivery_allowed: true, faculty_only: false, is_high_risk: false, is_active: true,
    };
    await expect(updateGear(7, item)).resolves.toBe(1);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('UPDATE gear'), expect.arrayContaining([7]));
  });
});
