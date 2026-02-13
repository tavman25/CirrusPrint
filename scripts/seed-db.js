import dotenv from 'dotenv';
import pg from 'pg';
import crypto from 'crypto';

dotenv.config();

const { Pool } = pg;

async function seedDatabase() {
  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'print_spooler',
    user: process.env.DB_USER || 'print_user',
    password: process.env.DB_PASSWORD || 'print_password',
  });

  const client = await pool.connect();

  try {
    console.log('Seeding database...');

    // Hash password helper
    const hashPassword = (password) => crypto.createHash('sha256').update(password).digest('hex');

    // Insert sample users
    console.log('Inserting sample users...');
    const users = [
      {
        username: 'admin',
        email: 'admin@example.com',
        password: hashPassword('admin123456'),
        role: 'admin',
      },
      {
        username: 'operator',
        email: 'operator@example.com',
        password: hashPassword('operator123'),
        role: 'operator',
      },
      {
        username: 'viewer',
        email: 'viewer@example.com',
        password: hashPassword('viewer123'),
        role: 'viewer',
      },
    ];

    for (const user of users) {
      const result = await client.query(
        `INSERT INTO users (username, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO NOTHING
         RETURNING id`,
        [user.username, user.email, user.password, user.role]
      );
      console.log(`  - Created user: ${user.username}`);
    }

    // Insert sample printers
    console.log('Inserting sample printers...');
    const printers = [
      {
        name: 'Office Printer 1',
        model: 'Epson ET-2803',
        ipAddress: '192.168.20.232',
        location: 'Main Office',
      },
      {
        name: 'Conference Room Printer',
        model: 'HP LaserJet Pro',
        ipAddress: '192.168.20.100',
        location: 'Conference Room',
      },
      {
        name: 'Accounting Department',
        model: 'Brother HL-L8360',
        ipAddress: '192.168.20.101',
        location: 'Accounting',
      },
    ];

    for (const printer of printers) {
      const result = await client.query(
        `INSERT INTO printers (name, model, ip_address, location, status)
         VALUES ($1, $2, $3, $4, 'OFFLINE')
         ON CONFLICT (ip_address) DO NOTHING
         RETURNING id`,
        [printer.name, printer.model, printer.ipAddress, printer.location]
      );

      if (result.rows.length > 0) {
        const printerId = result.rows[0].id;

        // Initialize circuit breaker state
        await client.query(
          `INSERT INTO circuit_breaker_state (printer_id, state, failure_count, success_count)
           VALUES ($1, 'CLOSED', 0, 0)
           ON CONFLICT (printer_id) DO NOTHING`,
          [printerId]
        );

        console.log(`  - Created printer: ${printer.name} (${printer.ipAddress})`);
      }
    }

    console.log('Seeding completed successfully!');
  } catch (error) {
    console.error('Seeding failed:', error);
    process.exit(1);
  } finally {
    await client.end();
    await pool.end();
  }
}

seedDatabase();
