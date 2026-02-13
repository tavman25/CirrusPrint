import { query } from '@/database/connection.js';
import { CircuitBreaker } from '@/services/CircuitBreaker.js';
import { logger } from '@/utils/logger.js';
import { config } from '@/config/index.js';
import { Printer, PrinterStatus } from '@/types/index.js';
import * as http from 'http';

export class PrinterRegistry {
  private printers: Map<string, Printer & { circuitBreaker: CircuitBreaker }> = new Map();
  private healthCheckInterval: NodeJS.Timeout | null = null;

  async initialize(): Promise<void> {
    logger.info('Initializing printer registry...');
    await this.loadPrinters();
    this.startHealthChecks();
  }

  private async loadPrinters(): Promise<void> {
    try {
      const result = await query('SELECT * FROM printers WHERE is_active = true');

      for (const row of result.rows) {
        const printer = {
          id: row.id,
          name: row.name,
          model: row.model,
          ipAddress: row.ip_address,
          location: row.location,
          status: row.status as PrinterStatus,
          circuitBreakerState: row.circuit_breaker_state,
          successCount: row.success_count,
          failureCount: row.failure_count,
          lastHealthCheck: row.last_health_check,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          circuitBreaker: new CircuitBreaker(row.id, {
            failureThreshold: config.printer.circuitBreakerFailureThreshold,
            resetTimeout: config.printer.circuitBreakerResetTimeout,
          }),
        };

        await printer.circuitBreaker.restore();
        this.printers.set(row.id, printer);
      }

      logger.info(`Loaded ${this.printers.size} printers`);
    } catch (error) {
      logger.error('Failed to load printers:', error);
    }
  }

  async registerPrinter(
    name: string,
    model: string,
    ipAddress: string,
    location: string
  ): Promise<Printer> {
    try {
      const result = await query(
        `INSERT INTO printers (name, model, ip_address, location, status)
         VALUES ($1, $2, $3, $4, 'OFFLINE')
         RETURNING *`,
        [name, model, ipAddress, location]
      );

      const row = result.rows[0];
      const printer = {
        id: row.id,
        name: row.name,
        model: row.model,
        ipAddress: row.ip_address,
        location: row.location,
        status: row.status as PrinterStatus,
        circuitBreakerState: row.circuit_breaker_state,
        successCount: row.success_count,
        failureCount: row.failure_count,
        lastHealthCheck: row.last_health_check,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        circuitBreaker: new CircuitBreaker(row.id, {
          failureThreshold: config.printer.circuitBreakerFailureThreshold,
          resetTimeout: config.printer.circuitBreakerResetTimeout,
        }),
      };

      this.printers.set(printer.id, printer);
      logger.info(`Registered printer: ${printer.name} (${printer.ipAddress})`);

      return printer;
    } catch (error) {
      logger.error('Failed to register printer:', error);
      throw error;
    }
  }

  getPrinter(printerId: string): Printer | undefined {
    const entry = this.printers.get(printerId);
    return entry ? { ...entry } : undefined;
  }

  getAllPrinters(): Printer[] {
    return Array.from(this.printers.values()).map((p) => ({ ...p }));
  }

  private startHealthChecks(): void {
    this.healthCheckInterval = setInterval(
      () => this.runHealthChecks(),
      config.printer.healthCheckInterval
    );

    logger.info('Health check monitoring started');
  }

  private async runHealthChecks(): Promise<void> {
    for (const [printerId, printerData] of this.printers) {
      try {
        const isHealthy = await this.checkPrinterHealth(printerData.ipAddress);

        if (isHealthy) {
          await printerData.circuitBreaker.recordSuccess();
          await this.updatePrinterStatus(printerId, 'ONLINE');
        } else {
          await printerData.circuitBreaker.recordFailure();
          await this.updatePrinterStatus(printerId, 'OFFLINE');
        }

        // Record health check result
        await query(
          `INSERT INTO health_checks (printer_id, status, is_alive, is_ready, created_at)
           VALUES ($1, $2, $3, $3, NOW())`,
          [printerId, isHealthy ? 'ONLINE' : 'OFFLINE', isHealthy]
        );
      } catch (error) {
        logger.error(`Health check failed for printer ${printerId}:`, error);
      }
    }
  }

  private async checkPrinterHealth(ipAddress: string): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve(false);
      }, config.printer.healthCheckTimeout);

      http
        .get(`http://${ipAddress}`, { timeout: config.printer.healthCheckTimeout }, (res) => {
          clearTimeout(timeout);
          resolve(res.statusCode === 200);
        })
        .on('error', () => {
          clearTimeout(timeout);
          resolve(false);
        });
    });
  }

  private async updatePrinterStatus(printerId: string, status: PrinterStatus): Promise<void> {
    try {
      await query(
        `UPDATE printers
         SET status = $1, last_health_check = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [status, printerId]
      );

      const printer = this.printers.get(printerId);
      if (printer) {
        printer.status = status;
      }
    } catch (error) {
      logger.error(`Failed to update printer status for ${printerId}:`, error);
    }
  }

  destroy(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }

    for (const printer of this.printers.values()) {
      printer.circuitBreaker.destroy();
    }

    this.printers.clear();
  }
}

export const printerRegistry = new PrinterRegistry();
