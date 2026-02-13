// User Types
export interface User {
  id: string;
  username: string;
  email: string;
  role: 'admin' | 'operator' | 'viewer';
  createdAt: Date;
  updatedAt: Date;
}

// Printer Types
export type PrinterStatus = 'ONLINE' | 'OFFLINE' | 'ERROR' | 'OUT_OF_SERVICE';
export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface Printer {
  id: string;
  name: string;
  model: string;
  ipAddress: string;
  location?: string;
  status: PrinterStatus;
  circuitBreakerState: CircuitBreakerState;
  successCount: number;
  failureCount: number;
  lastHealthCheck?: Date;
  createdAt: Date;
  updatedAt: Date;
  circuitBreaker?: any;
}

// Print Job Types
export type JobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'RETRYING';

export interface PrintJob {
  id: string;
  userId: string;
  printerId: string;
  documentId: string;
  filename: string;
  status: JobStatus;
  priority: number;
  attemptCount: number;
  failureReason?: string;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
}

// Health Check Types
export interface HealthCheckResult {
  printerId: string;
  status: PrinterStatus;
  isAlive: boolean;
  isReady: boolean;
  responseTime: number;
  errorMessage?: string;
  timestamp: Date;
}

// API Request/Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: Date;
}

// Kafka Event Types
export interface KafkaEvent {
  type: string;
  timestamp: Date;
  data: unknown;
  correlationId: string;
}

export interface JobCreatedEvent extends KafkaEvent {
  type: 'job.created';
  data: {
    jobId: string;
    userId: string;
    printerId: string;
    filename: string;
    priority: number;
  };
}

export interface PrinterHealthCheckEvent extends KafkaEvent {
  type: 'printer.health_check';
  data: HealthCheckResult;
}

