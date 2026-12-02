/**
 * Seed Neon database with schema + products.
 * Usage: DATABASE_URL=postgres://... node scripts/setup-db.js
 */
const fs = require('fs');
const path = require('path');

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('Set DATABASE_URL first');
    process.exit(1);
  }
  const { neon } = require('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);

  const schema = fs.readFileSync(path.join(__dirname, '../sql/schema.sql'), 'utf8');
  // Run statements one by one (neon serverless doesn't love multi-statement as well)
  const statements = schema
    .split(';')
    .map(s => s.trim())
    .filter(s => s && !s.startsWith('--'));

  for (const stmt of statements) {
    try {
      await sql(stmt);
      console.log('OK:', stmt.slice(0, 60).replace(/\n/g, ' ') + '…');
    } catch (e) {
      console.warn('Skip/warn:', e.message.slice(0, 100));
    }
  }

  // Seed products from data/products.json
  const products = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/products.json'), 'utf8'));
  for (const p of products) {
    await sql`
      INSERT INTO products (id, name, col, price, sale, stock, low_stock, sku, img, url)
      VALUES (
        ${p.id}, ${p.name}, ${p.col || null}, ${p.price}, ${p.sale ?? null},
        ${p.stock ?? 0}, ${p.lowStock ?? 5}, ${p.sku || null}, ${p.img || null}, ${p.url || null}
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name, price = EXCLUDED.price, sale = EXCLUDED.sale,
        stock = EXCLUDED.stock, low_stock = EXCLUDED.low_stock, sku = EXCLUDED.sku
    `;
  }
  console.log('Seeded', products.length, 'products');
  console.log('Done.');
}

main().catch(e => { console.error(e); process.exit(1); });
