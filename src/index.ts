import { startServer } from '@/server.js';
import { initializeDatabase, closeDatabase } from '@/database/connection.js';
import { initializeRedis, closeRedis } from '@/database/redis.js';
import { initializePrintQueue, closePrintQueue } from '@/database/queue.js';
import { initializeKafka, closeKafka } from '@/database/kafka.js';
import { logger } from '@/utils/logger.js';

async function main() {
  try {
    // Initialize services
    logger.info('Initializing services...');

    logger.info('Initializing database...');
    await initializeDatabase();

    logger.info('Initializing Redis...');
    await initializeRedis();

    logger.info('Initializing print queue...');
    await initializePrintQueue();

    logger.info('Initializing Kafka...');
    await initializeKafka();

    // Start server
    logger.info('Starting server...');
    const server = await startServer();

    // Graceful shutdown
    const gracefulShutdown = async (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      await server.close();
      await closePrintQueue();
      await closeRedis();
      await closeKafka();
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
