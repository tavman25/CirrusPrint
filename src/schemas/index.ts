import { z } from 'zod';

// Printer validation schemas
export const RegisterPrinterSchema = z.object({
  name: z.string().min(1).max(255),
  model: z.string().min(1).max(255),
  ipAddress: z.string().ip(),
  location: z.string().optional(),
});

export type RegisterPrinterRequest = z.infer<typeof RegisterPrinterSchema>;

// Print job validation schemas
export const SubmitPrintJobSchema = z.object({
  printerId: z.string().uuid(),
  documentId: z.string().min(1),
  filename: z.string().min(1).max(255),
  priority: z.number().int().min(1).max(10).default(5),
  idempotencyKey: z.string().min(1).max(255),
});

export type SubmitPrintJobRequest = z.infer<typeof SubmitPrintJobSchema>;

// List jobs query validation
export const ListJobsQuerySchema = z.object({
  userId: z.string().uuid().optional(),
  printerId: z.string().uuid().optional(),
  status: z.enum(['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'RETRYING']).optional(),
  limit: z.string().transform((val) => Math.min(parseInt(val, 10), 100)).optional(),
  offset: z.string().transform((val) => Math.max(parseInt(val, 10), 0)).optional(),
});

export type ListJobsQuery = z.infer<typeof ListJobsQuerySchema>;

// List printers query validation
export const ListPrintersQuerySchema = z.object({
  status: z.enum(['ONLINE', 'OFFLINE', 'ERROR', 'OUT_OF_SERVICE']).optional(),
  location: z.string().optional(),
});

export type ListPrintersQuery = z.infer<typeof ListPrintersQuerySchema>;

// Authentication schemas
export const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(8),
});

export type LoginRequest = z.infer<typeof LoginSchema>;

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RefreshTokenRequest = z.infer<typeof RefreshTokenSchema>;
