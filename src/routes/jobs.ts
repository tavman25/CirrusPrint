import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { printJobService } from '@/services/PrintJobService.js';
import {
  SubmitPrintJobSchema,
  ListJobsQuerySchema,
  SubmitPrintJobRequest,
  ListJobsQuery,
} from '@/schemas/index.js';
import { NotFoundError, ValidationError } from '@/utils/errors.js';
import { getUserFromRequest, requireAuth } from '@/middleware/auth.js';

export async function printJobRoutes(fastify: FastifyInstance) {
  // Submit print job
  fastify.post<{ Body: SubmitPrintJobRequest }>(
    '/api/jobs',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Body: SubmitPrintJobRequest }>, reply: FastifyReply) => {
      const validation = SubmitPrintJobSchema.safeParse(request.body);
      if (!validation.success) {
        throw new ValidationError('Invalid print job submission', validation.error.errors);
      }

      const user = getUserFromRequest(request);
      const { printerId, documentId, filename, priority, idempotencyKey } = validation.data;

      const job = await printJobService.submitJob(
        user.id,
        printerId,
        documentId,
        filename,
        priority,
        idempotencyKey
      );

      return reply.status(201).send({
        success: true,
        data: job,
        timestamp: new Date().toISOString(),
      });
    }
  );

  // Get job details
  fastify.get<{ Params: { jobId: string } }>(
    '/api/jobs/:jobId',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Params: { jobId: string } }>, reply: FastifyReply) => {
      const { jobId } = request.params;
      const job = await printJobService.getJob(jobId);

      if (!job) {
        throw new NotFoundError('Job', jobId);
      }

      return reply.send({
        success: true,
        data: job,
        timestamp: new Date().toISOString(),
      });
    }
  );

  // List print jobs
  fastify.get<{ Querystring: ListJobsQuery }>(
    '/api/jobs',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Querystring: ListJobsQuery }>, reply: FastifyReply) => {
      const validation = ListJobsQuerySchema.safeParse(request.query);
      if (!validation.success) {
        throw new ValidationError('Invalid query parameters', validation.error.errors);
      }

      const { userId, printerId, status, limit, offset } = validation.data;

      const result = await printJobService.listJobs({
        userId,
        printerId,
        status,
        limit: limit || 20,
        offset: offset || 0,
      });

      return reply.send({
        success: true,
        data: result.jobs,
        total: result.total,
        limit: limit || 20,
        offset: offset || 0,
        timestamp: new Date().toISOString(),
      });
    }
  );

  // Cancel print job
  fastify.post<{ Params: { jobId: string } }>(
    '/api/jobs/:jobId/cancel',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Params: { jobId: string } }>, reply: FastifyReply) => {
      const { jobId } = request.params;
      await printJobService.cancelJob(jobId);

      return reply.send({
        success: true,
        data: { jobId, status: 'cancelled' },
        timestamp: new Date().toISOString(),
      });
    }
  );

  // Retry failed job
  fastify.post<{ Params: { jobId: string } }>(
    '/api/jobs/:jobId/retry',
    { preHandler: [requireAuth()] },
    async (request: FastifyRequest<{ Params: { jobId: string } }>, reply: FastifyReply) => {
      const { jobId } = request.params;
      await printJobService.retryJob(jobId);

      return reply.send({
        success: true,
        data: { jobId, status: 'retrying' },
        timestamp: new Date().toISOString(),
      });
    }
  );
}

