import { startServer } from '@/server.js';
import { initializeDatabase, closeDatabase } from '@/database/connection.js';
import { logger } from '@/utils/logger.js';

async function main() {
  try {
    // Initialize database
    logger.info('Initializing database...');
    await initializeDatabase();

    // Start server
    logger.info('Starting server...');
    const server = await startServer();

    // Graceful shutdown
    const gracefulShutdown = async (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      await server.close();
      await closeDatabase();
      process.exit(0);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  } catch (error) {
    logger.error('Failed to start application:', error);
    process.exit(1);
  }
}

main();
