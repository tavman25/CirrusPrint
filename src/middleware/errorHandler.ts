import { FastifyError, FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { logger } from '@/utils/logger.js';
import { AppError, ValidationError, InternalServerError } from '@/utils/errors.js';

export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    statusCode: number;
    details?: unknown;
    timestamp: string;
    requestId?: string;
  };
}

export async function errorHandler(
  error: Error | FastifyError | AppError | ZodError,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const requestId = request.id;

  // Handle Zod validation errors
  if (error instanceof ZodError) {
    const validationError = new ValidationError('Request validation failed', {
      errors: error.errors.map((err) => ({
        path: err.path.join('.'),
        message: err.message,
        code: err.code,
      })),
    });

    logger.warn(`Validation error on ${request.method} ${request.url}:`, validationError);

    return reply.status(validationError.statusCode).send({
      success: false,
      error: {
        code: validationError.code,
        message: validationError.message,
        statusCode: validationError.statusCode,
        details: validationError.details,
        timestamp: new Date().toISOString(),
        requestId,
      },
    } as ErrorResponse);
  }

  // Handle app-specific errors
  if (error instanceof AppError) {
    logger.warn(`App error on ${request.method} ${request.url}:`, {
      code: error.code,
      message: error.message,
      statusCode: error.statusCode,
    });

    return reply.status(error.statusCode).send({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        statusCode: error.statusCode,
        details: error.details,
        timestamp: new Date().toISOString(),
        requestId,
      },
    } as ErrorResponse);
  }

  // Handle Fastify errors
  if ('statusCode' in error) {
    const statusCode = (error as any).statusCode || 500;
    const code = (error as any).code || 'FASTIFY_ERROR';

    logger.warn(`Fastify error on ${request.method} ${request.url}:`, {
      code,
      message: error.message,
      statusCode,
    });

    return reply.status(statusCode).send({
      success: false,
      error: {
        code,
        message: error.message,
        statusCode,
        timestamp: new Date().toISOString(),
        requestId,
      },
    } as ErrorResponse);
  }

  // Handle unknown errors
  logger.error(`Unhandled error on ${request.method} ${request.url}:`, error);

  const internalError = new InternalServerError('An unexpected error occurred', {
    originalError: error.message,
  });

  return reply.status(internalError.statusCode).send({
    success: false,
    error: {
      code: internalError.code,
      message: internalError.message,
      statusCode: internalError.statusCode,
      timestamp: new Date().toISOString(),
      requestId,
    },
  } as ErrorResponse);
}

export function registerErrorHandler(fastify: FastifyInstance) {
  fastify.setErrorHandler(errorHandler);
}
