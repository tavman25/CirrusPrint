import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { printerRegistry } from '@/services/PrinterRegistry.js';

export async function printerRoutes(fastify: FastifyInstance) {
  // Register new printer
  fastify.post<{ Body: any }>(
    '/api/printers',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { name, model, ipAddress, location } = request.body;

        if (!ipAddress) {
          return reply.status(400).send({ error: 'ipAddress is required' });
        }

        const printer = await printerRegistry.registerPrinter(
          name,
          model,
          ipAddress,
          location
        );

        return reply.status(201).send({ data: printer });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to register printer' });
      }
    }
  );

  // Get printer details
  fastify.get<{ Params: { printerId: string } }>(
    '/api/printers/:printerId',
    async (request: FastifyRequest<{ Params: { printerId: string } }>, reply: FastifyReply) => {
      try {
        const { printerId } = request.params;
        const printer = printerRegistry.getPrinter(printerId);

        if (!printer) {
          return reply.status(404).send({ error: 'Printer not found' });
        }

        return reply.send({ data: printer });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to get printer' });
      }
    }
  );

  // List all printers
  fastify.get(
    '/api/printers',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const printers = printerRegistry.getAllPrinters();
        return reply.send({ data: printers, total: printers.length });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to list printers' });
      }
    }
  );

  // Get printer circuit breaker state
  fastify.get<{ Params: { printerId: string } }>(
    '/api/printers/:printerId/circuit-breaker',
    async (request: FastifyRequest<{ Params: { printerId: string } }>, reply: FastifyReply) => {
      try {
        const { printerId } = request.params;
        const printer = printerRegistry.getPrinter(printerId);

        if (!printer) {
          return reply.status(404).send({ error: 'Printer not found' });
        }

        return reply.send({
          data: {
            printerId,
            state: printer.circuitBreakerState,
            status: printer.status,
          },
        });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to get circuit breaker state' });
      }
    }
  );

  // Reset circuit breaker
  fastify.post<{ Params: { printerId: string } }>(
    '/api/printers/:printerId/circuit-breaker/reset',
    async (request: FastifyRequest<{ Params: { printerId: string } }>, reply: FastifyReply) => {
      try {
        const { printerId } = request.params;
        const printer = printerRegistry.getPrinter(printerId);

        if (!printer) {
          return reply.status(404).send({ error: 'Printer not found' });
        }

        // Reset circuit breaker
        // TODO: Call circuitBreaker.reset() method

        return reply.send({ status: 'reset' });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to reset circuit breaker' });
      }
    }
  );
}
