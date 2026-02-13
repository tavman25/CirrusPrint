import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { printerRegistry } from '@/services/PrinterRegistry.js';
import { RegisterPrinterSchema, RegisterPrinterRequest } from '@/schemas/index.js';
import { NotFoundError, ValidationError, AuthorizationError } from '@/utils/errors.js';
import { requireAuth, requireRole } from '@/middleware/auth.js';

export async function printerRoutes(fastify: FastifyInstance) {
  // Register new printer
  fastify.post<{ Body: RegisterPrinterRequest }>(
    '/api/printers',
    { preHandler: [requireAuth(), requireRole('admin')] },
    async (request: FastifyRequest<{ Body: RegisterPrinterRequest }>, reply: FastifyReply) => {
      const validation = RegisterPrinterSchema.safeParse(request.body);
      if (!validation.success) {
        throw new ValidationError('Invalid printer registration', validation.error.errors);
      }

      const { name, model, ipAddress, location } = validation.data;

      const printer = await printerRegistry.registerPrinter(name, model, ipAddress, location || '');

      return reply.status(201).send({
        success: true,
        data: printer,
        timestamp: new Date().toISOString(),
      });
    }
  );

  // Get printer details
  fastify.get<{ Params: { printerId: string } }>(
    '/api/printers/:printerId',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Params: { printerId: string } }>, reply: FastifyReply) => {
      const { printerId } = request.params;
      const printer = printerRegistry.getPrinter(printerId);

      if (!printer) {
        throw new NotFoundError('Printer', printerId);
      }

      return reply.send({
        success: true,
        data: printer,
        timestamp: new Date().toISOString(),
      });
    }
  );

  // List all printers
  fastify.get(
    '/api/printers',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const printers = printerRegistry.getAllPrinters();

      return reply.send({
        success: true,
        data: printers,
        total: printers.length,
        timestamp: new Date().toISOString(),
      });
    }
  );

  // Get printer circuit breaker state
  fastify.get<{ Params: { printerId: string } }>(
    '/api/printers/:printerId/circuit-breaker',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Params: { printerId: string } }>, reply: FastifyReply) => {
      const { printerId } = request.params;
      const printer = printerRegistry.getPrinter(printerId);

      if (!printer) {
        throw new NotFoundError('Printer', printerId);
      }

      return reply.send({
        success: true,
        data: {
          printerId,
          state: printer.circuitBreakerState,
          status: printer.status,
          successCount: printer.successCount,
          failureCount: printer.failureCount,
          lastHealthCheck: printer.lastHealthCheck,
        },
        timestamp: new Date().toISOString(),
      });
    }
  );

  // Reset circuit breaker
  fastify.post<{ Params: { printerId: string } }>(
    '/api/printers/:printerId/circuit-breaker/reset',
    { preHandler: [requireAuth(), requireRole('admin')] },
    async (request: FastifyRequest<{ Params: { printerId: string } }>, reply: FastifyReply) => {
      const { printerId } = request.params;
      const printer = printerRegistry.getPrinter(printerId);

      if (!printer) {
        throw new NotFoundError('Printer', printerId);
      }

      printer.circuitBreaker.reset();

      return reply.send({
        success: true,
        data: {
          printerId,
          status: 'Circuit breaker reset to CLOSED state',
        },
        timestamp: new Date().toISOString(),
      });
    }
  );
}

