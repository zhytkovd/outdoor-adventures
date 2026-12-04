import { describe, expect, it } from 'vitest';
import { validateGearData, validateGearId } from '../lib/gear/validation.js';
import { validGear } from './fixtures.js';

describe('gear validation', () => {
  it('accepts a complete inventory item', () => {
    expect(validateGearData(validGear)).toBeNull();
  });

  it.each([
    ['missing name', { name: '' }, 'Invalid gear name'],
    ['invalid category', { category_id: 0 }, 'Invalid categoryId'],
    ['invalid subcategory', { subcategory_id: 0 }, 'Invalid subcategory'],
    ['zero quantity', { total_quantity: 0 }, 'Quantity must be a positive integer no greater than 2147483647'],
    ['maintenance over quantity', { maintenance_count: 5 }, 'Maintanance count must be no greater than total quantity'],
    ['negative cost', { unit_cost: -1 }, 'Invalid unit cost'],
    ['more than two decimal places', { unit_cost: 1.001 }, 'Invalid unit cost'],
    ['unknown condition', { condition_status: 'lost' }, 'Invalid gear condition'],
    ['invalid date', { purchase_date: '2025-02-30' }, 'Invalid purchase date'],
    ['invalid boolean', { is_active: 'true' }, 'Invalid is_active'],
  ])('rejects %s', (_caseName, change, message) => {
    expect(validateGearData({ ...validGear, ...change })).toBe(message);
  });

  it('allows nullable subcategory, expiration date, and description', () => {
    expect(validateGearData({
      ...validGear,
      subcategory_id: null,
      expiration_date: null,
      description: null,
    })).toBeNull();
  });

  it.each([
    ['1', 1],
    [7, 7],
  ])('normalizes a valid gear id', (input, expected) => {
    expect(validateGearId(input)).toBe(expected);
  });

  it.each(['', '0', '-1', '1.5', 'abc', null, undefined])('rejects invalid gear id %s', input => {
    expect(validateGearId(input)).toBeNull();
  });
});
