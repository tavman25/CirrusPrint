import { v4 as uuidv4 } from 'uuid';
import { query } from '@/database/connection.js';
import { getPrintQueue, addPrintJob } from '@/database/queue.js';
import { logger } from '@/utils/logger.js';
import { config } from '@/config/index.js';
import { PrintJob, JobStatus } from '@/types/index.js';
import crypto from 'crypto';

export class PrintJobService {
  async submitJob(
    userId: string,
    printerId: string,
    documentId: string,
    filename: string,
    priority: number = 5,
    idempotencyKey: string
  ): Promise<PrintJob> {
    try {
      // Check idempotency
      const idempotencyResult = await query(
        'SELECT * FROM print_jobs WHERE idempotency_key = $1',
        [idempotencyKey]
      );

      if (idempotencyResult.rows.length > 0) {
        logger.info(`Duplicate job submission detected for idempotency key: ${idempotencyKey}`);
        return this.mapRowToJob(idempotencyResult.rows[0]);
      }

      // Create job record
      const jobId = uuidv4();
      const result = await query(
        `INSERT INTO print_jobs
         (id, user_id, printer_id, document_id, filename, status, priority, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, 'QUEUED', $6, $7)
         RETURNING *`,
        [jobId, userId, printerId, documentId, filename, priority, idempotencyKey]
      );

      const job = this.mapRowToJob(result.rows[0]);

      // Add to queue
      await addPrintJob(
        {
          jobId: job.id,
          userId: job.userId,
          printerId: job.printerId,
          documentId: job.documentId,
          filename: job.filename,
          priority: job.priority,
          idempotencyKey: job.idempotencyKey,
        },
        { priority: job.priority }
      );

      // Record in history
      await this.recordStatusChange(job.id, null, 'QUEUED', { submittedBy: userId });

      logger.info(`Job submitted: ${job.id}`);

      return job;
    } catch (error) {
      logger.error('Failed to submit print job:', error);
      throw error;
    }
  }

  async getJob(jobId: string): Promise<PrintJob | null> {
    try {
      const result = await query(
        'SELECT * FROM print_jobs WHERE id = $1',
        [jobId]
      );

      return result.rows.length > 0 ? this.mapRowToJob(result.rows[0]) : null;
    } catch (error) {
      logger.error('Failed to get job:', error);
      throw error;
    }
  }

  async listJobs(
    filters?: {
      userId?: string;
      printerId?: string;
      status?: JobStatus;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ jobs: PrintJob[]; total: number }> {
    try {
      let whereClause = '1=1';
      const params: unknown[] = [];
      let paramIndex = 1;

      if (filters?.userId) {
        whereClause += ` AND user_id = $${paramIndex++}`;
        params.push(filters.userId);
      }

      if (filters?.printerId) {
        whereClause += ` AND printer_id = $${paramIndex++}`;
        params.push(filters.printerId);
      }

      if (filters?.status) {
        whereClause += ` AND status = $${paramIndex++}`;
        params.push(filters.status);
      }

      const countResult = await query(
        `SELECT COUNT(*) as count FROM print_jobs WHERE ${whereClause}`,
        params
      );

      const limit = filters?.limit || 20;
      const offset = filters?.offset || 0;

      const result = await query(
        `SELECT * FROM print_jobs
         WHERE ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        [...params, limit, offset]
      );

      return {
        jobs: result.rows.map((row) => this.mapRowToJob(row)),
        total: parseInt(countResult.rows[0].count, 10),
      };
    } catch (error) {
      logger.error('Failed to list jobs:', error);
      throw error;
    }
  }

  async updateJobStatus(jobId: string, newStatus: JobStatus, reason?: string): Promise<void> {
    try {
      const job = await this.getJob(jobId);
      if (!job) {
        throw new Error(`Job not found: ${jobId}`);
      }

      await query(
        `UPDATE print_jobs
         SET status = $1, updated_at = NOW(), failure_reason = $2
         WHERE id = $3`,
        [newStatus, reason || null, jobId]
      );

      await this.recordStatusChange(jobId, job.status, newStatus, { reason });

      logger.info(`Job status updated: ${jobId} -> ${newStatus}`);
    } catch (error) {
      logger.error('Failed to update job status:', error);
      throw error;
    }
  }

  async retryJob(jobId: string): Promise<void> {
    try {
      const job = await this.getJob(jobId);
      if (!job) {
        throw new Error(`Job not found: ${jobId}`);
      }

      if (job.attemptCount >= config.job.retryAttempts) {
        throw new Error(`Job has exceeded max retry attempts: ${jobId}`);
      }

      // Increment attempt count
      await query(
        `UPDATE print_jobs
         SET status = 'RETRYING', attempt_count = attempt_count + 1, updated_at = NOW()
         WHERE id = $1`,
        [jobId]
      );

      // Re-add to queue with delay
      const queue = getPrintQueue();
      const delay = config.job.retryDelay * Math.pow(2, job.attemptCount);

      await queue.add(
        `print-${jobId}`,
        {
          jobId: job.id,
          userId: job.userId,
          printerId: job.printerId,
          documentId: job.documentId,
          filename: job.filename,
          priority: job.priority,
          idempotencyKey: job.idempotencyKey,
        },
        {
          delay,
          jobId,
          priority: job.priority,
        }
      );

      logger.info(`Job retried: ${jobId} (attempt ${job.attemptCount + 1})`);
    } catch (error) {
      logger.error('Failed to retry job:', error);
      throw error;
    }
  }

  async cancelJob(jobId: string): Promise<void> {
    try {
      await this.updateJobStatus(jobId, 'CANCELLED', 'User requested cancellation');

      // TODO: Cancel from queue if not started
      logger.info(`Job cancelled: ${jobId}`);
    } catch (error) {
      logger.error('Failed to cancel job:', error);
      throw error;
    }
  }

  private async recordStatusChange(
    jobId: string,
    oldStatus: JobStatus | null,
    newStatus: JobStatus,
    details?: object
  ): Promise<void> {
    try {
      await query(
        `INSERT INTO job_history (job_id, old_status, new_status, details, created_at)
         VALUES ($1, $2, $3, $4, NOW())`,
        [jobId, oldStatus, newStatus, JSON.stringify(details || {})]
      );
    } catch (error) {
      logger.error('Failed to record status change:', error);
    }
  }

  private mapRowToJob(row: Record<string, any>): PrintJob {
    return {
      id: row.id,
      userId: row.user_id,
      printerId: row.printer_id,
      documentId: row.document_id,
      filename: row.filename,
      status: row.status as JobStatus,
      priority: row.priority,
      attemptCount: row.attempt_count,
      failureReason: row.failure_reason,
      idempotencyKey: row.idempotency_key,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      startedAt: row.started_at ? new Date(row.started_at) : undefined,
      completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
    };
  }
}

export const printJobService = new PrintJobService();
