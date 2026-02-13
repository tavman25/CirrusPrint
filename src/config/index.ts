import dotenv from 'dotenv';

dotenv.config();

export const config = {
  app: {
    name: process.env.APP_NAME || 'self-healing-print-spooler',
    port: parseInt(process.env.APP_PORT || '3000', 10),
    host: process.env.APP_HOST || '0.0.0.0',
    env: process.env.NODE_ENV || 'development',
  },
  database: {
    url: process.env.DATABASE_URL,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'print_spooler',
    user: process.env.DB_USER || 'print_user',
    password: process.env.DB_PASSWORD || 'print_password',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
  },
  kafka: {
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    groupId: process.env.KAFKA_GROUP_ID || 'print-spooler',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-key',
  },
  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
  printer: {
    healthCheckInterval: parseInt(process.env.PRINTER_HEALTH_CHECK_INTERVAL || '30000', 10),
    healthCheckTimeout: parseInt(process.env.PRINTER_HEALTH_CHECK_TIMEOUT || '5000', 10),
    circuitBreakerFailureThreshold: parseInt(process.env.CIRCUIT_BREAKER_FAILURE_THRESHOLD || '5', 10),
    circuitBreakerResetTimeout: parseInt(process.env.CIRCUIT_BREAKER_RESET_TIMEOUT || '60000', 10),
  },
  job: {
    retryAttempts: parseInt(process.env.JOB_RETRY_ATTEMPTS || '5', 10),
    retryDelay: parseInt(process.env.JOB_RETRY_DELAY || '2000', 10),
  },
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3001',
  },
};
