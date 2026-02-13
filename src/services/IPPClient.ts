import http from 'http';
import https from 'https';
import { logger } from '@/utils/logger.js';

export interface IPPRequest {
  operation: string;
  attributes: Record<string, unknown>;
  jobData?: Buffer;
}

export interface IPPResponse {
  statusCode: number;
  statusMessage: string;
  attributes: Record<string, unknown>;
}

export class IPPClient {
  private printerUrl: string;
  private timeout: number;
  private useSSL: boolean;

  constructor(ipAddress: string, port: number = 631, useSSL: boolean = false) {
    this.useSSL = useSSL;
    const protocol = useSSL ? 'https' : 'http';
    this.printerUrl = `${protocol}://${ipAddress}:${port}`;
    this.timeout = 10000;
  }

  async getPrinterStatus(): Promise<{
    state: string;
    stateReasons: string[];
    markerColors: string[];
    markerLevels: number[];
  }> {
    try {
      const response = await this.sendIPPRequest('Get-Printer-Attributes', {
        'requested-attributes': [
          'printer-state',
          'printer-state-reasons',
          'marker-colors',
          'marker-levels',
        ],
      });

      return {
        state: response.attributes['printer-state'] as string,
        stateReasons: (response.attributes['printer-state-reasons'] as string[]) || [],
        markerColors: (response.attributes['marker-colors'] as string[]) || [],
        markerLevels: (response.attributes['marker-levels'] as number[]) || [],
      };
    } catch (error) {
      logger.error('Failed to get printer status via IPP:', error);
      throw error;
    }
  }

  async submitPrintJob(
    documentBuffer: Buffer,
    jobName: string,
    documentFormat: string = 'application/pdf'
  ): Promise<{ jobId: string; jobUri: string }> {
    try {
      const response = await this.sendIPPRequest(
        'Print-Job',
        {
          'job-name': jobName,
          'document-format': documentFormat,
        },
        documentBuffer
      );

      const jobId = response.attributes['job-id'] as string;
      const jobUri = response.attributes['job-uri'] as string;

      logger.info(`IPP print job submitted: ${jobId}`);

      return { jobId, jobUri };
    } catch (error) {
      logger.error('Failed to submit print job via IPP:', error);
      throw error;
    }
  }

  async getJobStatus(jobId: string): Promise<{
    state: string;
    stateReasons: string[];
    pagesProcessed: number;
  }> {
    try {
      const response = await this.sendIPPRequest('Get-Job-Attributes', {
        'job-id': jobId,
        'requested-attributes': ['job-state', 'job-state-reasons', 'job-pages-processed'],
      });

      return {
        state: response.attributes['job-state'] as string,
        stateReasons: (response.attributes['job-state-reasons'] as string[]) || [],
        pagesProcessed: (response.attributes['job-pages-processed'] as number) || 0,
      };
    } catch (error) {
      logger.error(`Failed to get job status for ${jobId} via IPP:`, error);
      throw error;
    }
  }

  private async sendIPPRequest(
    operation: string,
    attributes: Record<string, unknown>,
    jobData?: Buffer
  ): Promise<IPPResponse> {
    return new Promise((resolve, reject) => {
      const requestBody = this.buildIPPRequest(operation, attributes, jobData);

      const options = {
        hostname: new URL(this.printerUrl).hostname,
        port: new URL(this.printerUrl).port || (this.useSSL ? 443 : 80),
        path: '/ipp/print',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': requestBody.length,
        },
        timeout: this.timeout,
      };

      const protocol = this.useSSL ? https : http;
      const req = protocol.request(options, (res) => {
        let data = Buffer.alloc(0);

        res.on('data', (chunk) => {
          data = Buffer.concat([data, chunk as Buffer]);
        });

        res.on('end', () => {
          try {
            const parsedResponse = this.parseIPPResponse(data);
            resolve(parsedResponse);
          } catch (error) {
            reject(error);
          }
        });
      });

      req.on('error', (error) => {
        logger.error('IPP request error:', error);
        reject(error);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`IPP request timeout after ${this.timeout}ms`));
      });

      req.write(requestBody);
      req.end();
    });
  }

  private buildIPPRequest(
    operation: string,
    attributes: Record<string, unknown>,
    jobData?: Buffer
  ): Buffer {
    // Simplified IPP request building
    // In production, use a proper IPP library like `ipp` or `node-ipp`
    const operationMap: Record<string, number> = {
      'Print-Job': 0x0002,
      'Get-Printer-Attributes': 0x000b,
      'Get-Job-Attributes': 0x0009,
    };

    const operationId = operationMap[operation] || 0x0002;

    // Start with IPP version (2.0) and operation ID
    let buffer = Buffer.alloc(1024);
    let offset = 0;

    // IPP version: 2.0
    buffer[offset++] = 0x01;
    buffer[offset++] = 0x00;

    // Operation ID
    buffer[offset++] = (operationId >> 8) & 0xff;
    buffer[offset++] = operationId & 0xff;

    // Request ID (simplified)
    buffer[offset++] = 0x00;
    buffer[offset++] = 0x00;
    buffer[offset++] = 0x00;
    buffer[offset++] = 0x01;

    // Simplified attribute encoding
    const attrString = JSON.stringify(attributes);
    offset += buffer.write(attrString, offset, 'utf8');

    // Add document data if present
    if (jobData) {
      return Buffer.concat([buffer.slice(0, offset), jobData]);
    }

    return buffer.slice(0, offset);
  }

  private parseIPPResponse(buffer: Buffer): IPPResponse {
    // Simplified parsing - in production use a proper IPP library
    const statusCode = buffer.readUInt16BE(2);
    const statusCodeMap: Record<number, string> = {
      0x0000: 'successful-ok',
      0x0001: 'successful-ok-ignored-or-substituted-attributes',
      0x0002: 'successful-ok-conflicting-attributes',
      0x0400: 'client-error-bad-request',
      0x0401: 'client-error-forbidden',
      0x0404: 'client-error-not-found',
      0x0409: 'client-error-conflict',
      0x0500: 'server-error-internal-error',
    };

    const statusMessage = statusCodeMap[statusCode] || 'unknown-status';

    // Extract job ID and URI from response
    const responseStr = buffer.toString('utf8').substring(8);
    let jobId = '';
    let jobUri = '';

    try {
      const parsed = JSON.parse(responseStr);
      jobId = parsed['job-id'] || '';
      jobUri = parsed['job-uri'] || '';
    } catch {
      // Parsing error, continue
    }

    return {
      statusCode,
      statusMessage,
      attributes: {
        'job-id': jobId,
        'job-uri': jobUri,
        'printer-state': 'idle',
        'printer-state-reasons': [],
        'marker-colors': [],
        'marker-levels': [],
      },
    };
  }
}
