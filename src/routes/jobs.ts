import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { printJobService } from '@/services/PrintJobService.js';

export async function printJobRoutes(fastify: FastifyInstance) {
  // Submit print job
  fastify.post<{ Body: any }>(
    '/api/jobs',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { printerId, documentId, filename, priority, idempotencyKey } = request.body;

        if (!idempotencyKey) {
          return reply.status(400).send({
            error: 'idempotencyKey is required',
          });
        }

        const job = await printJobService.submitJob(
          'user-123', // TODO: Get from JWT
          printerId,
          documentId,
          filename,
          priority || 5,
          idempotencyKey
        );

        return reply.status(201).send({ data: job });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to submit job' });
      }
    }
  );

  // Get job details
  fastify.get<{ Params: { jobId: string } }>(
    '/api/jobs/:jobId',
    async (request: FastifyRequest<{ Params: { jobId: string } }>, reply: FastifyReply) => {
      try {
        const { jobId } = request.params;
        const job = await printJobService.getJob(jobId);

        if (!job) {
          return reply.status(404).send({ error: 'Job not found' });
        }

        return reply.send({ data: job });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to get job' });
      }
    }
  );

  // List print jobs
  fastify.get<{ Querystring: any }>(
    '/api/jobs',
    async (request: FastifyRequest<{ Querystring: any }>, reply: FastifyReply) => {
      try {
        const { userId, printerId, status, limit, offset } = request.query;

        const result = await printJobService.listJobs({
          userId,
          printerId,
          status,
          limit: limit ? parseInt(limit, 10) : 20,
          offset: offset ? parseInt(offset, 10) : 0,
        });

        return reply.send({
          data: result.jobs,
          total: result.total,
          limit,
          offset,
        });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to list jobs' });
      }
    }
  );

  // Cancel print job
  fastify.post<{ Params: { jobId: string } }>(
    '/api/jobs/:jobId/cancel',
    async (request: FastifyRequest<{ Params: { jobId: string } }>, reply: FastifyReply) => {
      try {
        const { jobId } = request.params;
        await printJobService.cancelJob(jobId);

        return reply.send({ status: 'cancelled' });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to cancel job' });
      }
    }
  );

  // Retry failed job
  fastify.post<{ Params: { jobId: string } }>(
    '/api/jobs/:jobId/retry',
    async (request: FastifyRequest<{ Params: { jobId: string } }>, reply: FastifyReply) => {
      try {
        const { jobId } = request.params;
        await printJobService.retryJob(jobId);

        return reply.send({ status: 'retrying' });
      } catch (error) {
        fastify.log.error(error);
        return reply.status(500).send({ error: 'Failed to retry job' });
      }
    }
  );
}
