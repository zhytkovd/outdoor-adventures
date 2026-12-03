import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const routeSource = file => fs.readFileSync(path.join(root, file), 'utf8');

describe('backend contracts and intentionally excluded scope', () => {
  it('defines category and subcategory foreign-key relationships in the schema', () => {
    const schema = routeSource('database/schema.sql');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS categories');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS subcategories');
    expect(schema).toContain('REFERENCES categories(category_id)');
    expect(schema).toContain('REFERENCES subcategories(subcategory_id)');
  });

  it('keeps the current deletion contract visible: gear has no DELETE handler', async () => {
    const route = await import('../app/api/gear/[id]/route.js');
    expect(route.DELETE).toBeUndefined();
  });

  it('does not create tests under the separately owned rentals folder', () => {
    const testFiles = fs.readdirSync(path.join(root, 'tests'), { recursive: true }).map(String);
    expect(testFiles.some(file => file.toLowerCase().includes('rentals'))).toBe(false);
  });
});
