import { Worker, Job } from 'bullmq';
import { getRedis } from '@/database/redis.js';
import { query } from '@/database/connection.js';
import { publishEvent, getProducer } from '@/database/kafka.js';
import { printerRegistry } from '@/services/PrinterRegistry.js';
import { printJobService } from '@/services/PrintJobService.js';
import { IPPClient } from '@/services/IPPClient.js';
import { logger } from '@/utils/logger.js';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';

export interface PrintJobData {
  jobId: string;
  userId: string;
  printerId: string;
  documentId: string;
  filename: string;
  priority: number;
  idempotencyKey: string;
}

let worker: Worker<PrintJobData> | null = null;

export async function startPrintWorker() {
  if (worker) {
    return worker;
  }

  const connection = getRedis();

  worker = new Worker<PrintJobData>(
    'print-jobs',
    async (job: Job<PrintJobData>) => {
      return await processPrintJob(job);
    },
    {
      connection,
      concurrency: 3, // Process 3 jobs concurrently
    }
  );

  worker.on('completed', (job) => {
    logger.info(`Job ${job.id} completed successfully`);
  });

  worker.on('failed', (job, err) => {
    logger.error(`Job ${job?.id} failed:`, err);
  });

  logger.info('Print job worker started');

  return worker;
}

async function processPrintJob(job: Job<PrintJobData>): Promise<{ success: boolean; message: string }> {
  const { jobId, printerId, documentId, filename } = job.data;
  const correlationId = uuidv4();

  try {
    logger.info(`Processing print job: ${jobId}`);

    // Update job status to PROCESSING
    await printJobService.updateJobStatus(jobId, 'PROCESSING');

    // Publish job started event
    await publishEvent('print-jobs-started', {
      type: 'job.processing',
      timestamp: new Date(),
      data: job.data,
      correlationId,
    });

    // Get printer information
    const printer = printerRegistry.getPrinter(printerId);
    if (!printer) {
      throw new Error(`Printer not found: ${printerId}`);
    }

    // Check circuit breaker
    if (printer.circuitBreakerState === 'OPEN') {
      throw new Error(`Circuit breaker is OPEN for printer ${printerId}`);
    }

    // Get document (simulated - in production, fetch from document storage)
    const documentBuffer = await getDocumentBuffer(documentId);

    // Create IPP client and send job
    const ippClient = new IPPClient(printer.ipAddress, 631, false); // Use IPP (not IPPS) initially
    const { jobId: printerJobId } = await ippClient.submitPrintJob(
      documentBuffer,
      filename,
      'application/pdf'
    );

    // Record successful send
    await query(
      `UPDATE print_jobs
       SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [jobId]
    );

    // Record circuit breaker success
    const circuitBreaker = printer.circuitBreaker;
    if (circuitBreaker) {
      await circuitBreaker.recordSuccess();
    }

    // Publish job completed event
    await publishEvent('print-jobs-completed', {
      type: 'job.completed',
      timestamp: new Date(),
      data: {
        jobId,
        printerId,
        printerJobId,
        documentId,
        filename,
      },
      correlationId,
    });

    logger.info(`Print job completed: ${jobId} (printer job: ${printerJobId})`);

    return {
      success: true,
      message: `Job ${jobId} sent to printer successfully`,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(`Print job failed: ${jobId}`, error);

    // Determine if error is retryable
    const isRetryable = isRetryableError(errorMessage);

    try {
      // Record circuit breaker failure
      const printer = printerRegistry.getPrinter(printerId);
      if (printer && printer.circuitBreaker) {
        await printer.circuitBreaker.recordFailure();
      }

      // Update job status
      if (isRetryable) {
        await printJobService.updateJobStatus(jobId, 'RETRYING', errorMessage);
      } else {
        await printJobService.updateJobStatus(jobId, 'FAILED', errorMessage);

        // Move to dead letter queue
        await query(
          `INSERT INTO failed_jobs (job_id, printer_id, failure_reason, failure_details, created_at)
           VALUES ($1, $2, $3, $4, NOW())`,
          [jobId, printerId, errorMessage, JSON.stringify({ error: errorMessage })]
        );
      }

      // Publish job failed event
      await publishEvent('print-jobs-failed', {
        type: 'job.failed',
        timestamp: new Date(),
        data: {
          jobId,
          printerId,
          documentId,
          filename,
          error: errorMessage,
          isRetryable,
        },
        correlationId,
      });
    } catch (logError) {
      logger.error('Failed to handle job error:', logError);
    }

    if (isRetryable) {
      throw error; // Re-throw to trigger Bull retry
    } else {
      return {
        success: false,
        message: `Job ${jobId} failed permanently: ${errorMessage}`,
      };
    }
  }
}

function isRetryableError(errorMessage: string): boolean {
  const retryablePatterns = [
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'Circuit breaker is OPEN',
    'printer offline',
    'temporarily unavailable',
  ];

  return retryablePatterns.some((pattern) =>
    errorMessage.toLowerCase().includes(pattern.toLowerCase())
  );
}

async function getDocumentBuffer(documentId: string): Promise<Buffer> {
  // In production, this would fetch from a document storage service
  // (S3, MinIO, file system, etc.)
  // For now, return a mock PDF

  // TODO: Implement document retrieval from storage
  logger.warn(`Using mock document for ${documentId}`);

  // Return a minimal PDF-like buffer for testing
  const mockPdf = Buffer.from('%PDF-1.4\n%Mock PDF for testing\n');
  return mockPdf;
}

export async function stopPrintWorker(): Promise<void> {
  if (worker) {
    await worker.close();
    worker = null;
    logger.info('Print job worker stopped');
  }
}

export function getPrintWorker(): Worker<PrintJobData> {
  if (!worker) {
    throw new Error('Print worker not initialized. Call startPrintWorker() first.');
  }
  return worker;
}
