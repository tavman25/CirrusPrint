import { query } from '@/database/connection.js';
import { logger } from '@/utils/logger.js';

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeout: number;
}

export class CircuitBreaker {
  private printerId: string;
  private state: CircuitBreakerState = 'CLOSED';
  private failureCount: number = 0;
  private successCount: number = 0;
  private lastFailureTime: Date | null = null;
  private resetTimer: NodeJS.Timeout | null = null;
  private config: CircuitBreakerConfig;

  constructor(printerId: string, config: CircuitBreakerConfig) {
    this.printerId = printerId;
    this.config = config;
  }

  getState(): CircuitBreakerState {
    return this.state;
  }

  async recordSuccess(): Promise<void> {
    this.failureCount = 0;
    this.successCount++;

    if (this.state === 'HALF_OPEN' && this.successCount >= 3) {
      this.transitionToClosed();
    }
  }

  async recordFailure(): Promise<void> {
    this.lastFailureTime = new Date();
    this.failureCount++;
    this.successCount = 0;

    if (this.failureCount >= this.config.failureThreshold) {
      this.transitionToOpen();
    }
  }

  private transitionToOpen(): void {
    if (this.state === 'OPEN') {
      return;
    }

    this.state = 'OPEN';
    logger.warn(`Circuit breaker opened for printer ${this.printerId}`);

    // Schedule reset
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
    }

    this.resetTimer = setTimeout(() => {
      this.transitionToHalfOpen();
    }, this.config.resetTimeout);

    this.persistState();
  }

  private transitionToHalfOpen(): void {
    this.state = 'HALF_OPEN';
    this.failureCount = 0;
    this.successCount = 0;
    logger.info(`Circuit breaker half-open for printer ${this.printerId}`);
    this.persistState();
  }

  private transitionToClosed(): void {
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    logger.info(`Circuit breaker closed for printer ${this.printerId}`);
    this.persistState();
  }

  isOpen(): boolean {
    return this.state === 'OPEN';
  }

  isHalfOpen(): boolean {
    return this.state === 'HALF_OPEN';
  }

  private async persistState(): Promise<void> {
    try {
      await query(
        `INSERT INTO circuit_breaker_state
         (printer_id, state, failure_count, success_count, last_failure_time, state_changed_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (printer_id)
         DO UPDATE SET
           state = $2,
           failure_count = $3,
           success_count = $4,
           last_failure_time = $5,
           state_changed_at = NOW()`,
        [
          this.printerId,
          this.state,
          this.failureCount,
          this.successCount,
          this.lastFailureTime,
        ]
      );
    } catch (error) {
      logger.error(`Failed to persist circuit breaker state for ${this.printerId}:`, error);
    }
  }

  async restore(): Promise<void> {
    try {
      const result = await query(
        'SELECT state, failure_count, success_count FROM circuit_breaker_state WHERE printer_id = $1',
        [this.printerId]
      );

      if (result.rows.length > 0) {
        const row = result.rows[0];
        this.state = row.state;
        this.failureCount = row.failure_count;
        this.successCount = row.success_count;
        logger.info(`Restored circuit breaker state for ${this.printerId}: ${this.state}`);
      }
    } catch (error) {
      logger.error(`Failed to restore circuit breaker state for ${this.printerId}:`, error);
    }
  }

  reset(): void {
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;

    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }

    this.persistState();
  }

  destroy(): void {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
    }
  }
}
