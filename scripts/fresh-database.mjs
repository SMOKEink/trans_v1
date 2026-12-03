// Creates (or re-creates) an EMPTY database next to the test database, for the migration check.
// Usage: node scripts/fresh-database.mjs <admin-url> <database-name>
import pg from 'pg';

const [url, name] = process.argv.slice(2);
if (!url || !/^[a-z_]+$/.test(name ?? '')) {
  console.error('usage: fresh-database.mjs <url> <name>');
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
await client.query(`CREATE DATABASE ${name}`);
await client.end();
console.log(`✓ empty database "${name}" ready`);
