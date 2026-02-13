import { Queue, QueueEvents, Worker } from 'bullmq';
import { getRedis } from '@/database/redis.js';
import { logger } from '@/utils/logger.js';

export interface PrintJobData {
  jobId: string;
  userId: string;
  printerId: string;
  documentId: string;
  filename: string;
  priority: number;
  idempotencyKey: string;
}

let printQueue: Queue<PrintJobData> | null = null;
let queueEvents: QueueEvents | null = null;

export async function initializePrintQueue(): Promise<Queue<PrintJobData>> {
  if (printQueue) {
    return printQueue;
  }

  const connection = getRedis();

  printQueue = new Queue<PrintJobData>('print-jobs', {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: {
        age: 86400, // Keep completed jobs for 24 hours
      },
      removeOnFail: false, // Keep failed jobs for analysis
    },
  });

  // Setup queue events
  queueEvents = new QueueEvents('print-jobs', {
    connection,
  });

  queueEvents.on('completed', ({ jobId }) => {
    logger.info(`Job ${jobId} completed`);
  });

  queueEvents.on('failed', ({ jobId, failedReason }) => {
    logger.warn(`Job ${jobId} failed: ${failedReason}`);
  });

  queueEvents.on('stalled', ({ jobId }) => {
    logger.warn(`Job ${jobId} stalled`);
  });

  logger.info('Print queue initialized');

  return printQueue;
}

export function getPrintQueue(): Queue<PrintJobData> {
  if (!printQueue) {
    throw new Error('Print queue not initialized. Call initializePrintQueue() first.');
  }
  return printQueue;
}

export async function addPrintJob(
  jobData: PrintJobData,
  options?: { priority?: number; delay?: number }
): Promise<string> {
  const queue = getPrintQueue();

  const job = await queue.add(`print-${jobData.jobId}`, jobData, {
    jobId: jobData.jobId,
    priority: options?.priority || jobData.priority,
    delay: options?.delay,
  });

  logger.info(`Added print job: ${jobData.jobId}`);

  return job.id!;
}

export async function closePrintQueue(): Promise<void> {
  if (queueEvents) {
    await queueEvents.close();
  }

  if (printQueue) {
    await printQueue.close();
    printQueue = null;
    logger.info('Print queue closed');
  }
}
