import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import { config } from '@/config/index.js';
import { logger } from '@/utils/logger.js';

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

  // Health check endpoint
  fastify.get('/health', async () => {
    return {
      status: 'up',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  });

  // Root endpoint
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
