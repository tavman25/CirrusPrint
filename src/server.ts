import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import { config } from '@/config/index.js';
import { logger } from '@/utils/logger.js';
import { printerRoutes } from '@/routes/printers.js';
import { printJobRoutes } from '@/routes/jobs.js';
import { printerRegistry } from '@/services/PrinterRegistry.js';
import { registerErrorHandler } from '@/middleware/errorHandler.js';
import { registerAuth } from '@/middleware/auth.js';

export async function createServer() {
  const fastify = Fastify({
    logger,
    requestTimeout: 30000,
  });

  // Register plugins
  await fastify.register(fastifyCors, {
    origin: config.cors.origin,
    credentials: true,
  });

  await fastify.register(fastifyJwt, {
    secret: config.jwt.secret,
  });

  await fastify.register(fastifyRateLimit, {
    max: 100,
    timeWindow: '15 minutes',
  });

  // Register middleware
  await registerAuth(fastify);
  registerErrorHandler(fastify);

  // Initialize printer registry
  await printerRegistry.initialize();

  // Register routes
  await printerRoutes(fastify);
  await printJobRoutes(fastify);

  // Health check endpoint (public)
  fastify.get('/health', async () => {
    return {
      status: 'up',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  });

  // Root endpoint (public)
  fastify.get('/', async () => {
    return {
      name: config.app.name,
      version: '0.1.0',
      status: 'running',
    };
  });

  return fastify;
}

export async function startServer() {
  try {
    const fastify = await createServer();

    await fastify.listen({ port: config.app.port, host: config.app.host });

    logger.info(
      `Server listening at http://${config.app.host}:${config.app.port}`
    );

    return fastify;
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}
