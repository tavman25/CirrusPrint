# Fastify REST API Specification - Self-Healing Print Queue System

## Overview

This document specifies all REST API endpoints for the self-healing print queue system. All endpoints use JSON for request/response bodies and follow RESTful conventions.

### Base URL
```
Production: https://api.printqueue.example.com/api
Staging: https://staging-api.printqueue.example.com/api
Development: http://localhost:3000/api
```

### API Version
```
Current: v1
Endpoint pattern: /api/v1/{resources}
```

### Authentication
All endpoints require authentication via one of:
1. Bearer Token (JWT): `Authorization: Bearer {token}`
2. API Key: `Authorization: Bearer {api_key}`
3. Basic Auth (for legacy clients): `Authorization: Basic {base64(username:password)}`

### Common Response Headers
```
X-Request-Id: {uuid}
X-API-Version: 1.0.0
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 1640000000
```

### Status Codes
- `200 OK`: Successful GET/PUT/PATCH request
- `201 Created`: Successful POST request
- `202 Accepted`: Request accepted for asynchronous processing (job submission)
- `204 No Content`: Successful DELETE request
- `400 Bad Request`: Invalid request parameters
- `401 Unauthorized`: Missing or invalid authentication
- `403 Forbidden`: Insufficient permissions
- `404 Not Found`: Resource not found
- `409 Conflict`: Idempotency violation or concurrent modification
- `429 Too Many Requests`: Rate limit exceeded
- `500 Internal Server Error`: Server-side error
- `503 Service Unavailable`: Service temporarily unavailable

---

## 1. Authentication & Authorization

### 1.1 POST /auth/login
Submit credentials and receive JWT token

**Request**
```json
{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "rememberMe": false
}
```

**Response (200 OK)**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": 3600,
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "username": "john_doe",
    "fullName": "John Doe",
    "role": "OPERATOR",
    "avatarUrl": "https://..."
  }
}
```

---

### 1.2 POST /auth/refresh
Refresh expired access token using refresh token

**Request**
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Response (200 OK)**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": 3600
}
```

---

### 1.3 POST /auth/logout
Invalidate refresh token and user session

**Response (204 No Content)**

---

### 1.4 GET /auth/me
Get current authenticated user details

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "user@example.com",
  "username": "john_doe",
  "fullName": "John Doe",
  "role": "OPERATOR",
  "avatarUrl": "https://...",
  "preferences": {
    "theme": "light",
    "notifications": true
  },
  "permissions": [
    "jobs:submit",
    "jobs:view",
    "jobs:cancel",
    "printers:view"
  ]
}
```

---

## 2. Print Job Management

### 2.1 POST /jobs
Submit a new print job

**Request**
```json
{
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "documentName": "report.pdf",
  "documentSize": 2097152,
  "documentHash": "sha256:abc123def456...",
  "jobType": "DOCUMENT",
  "copies": 2,
  "colorMode": "COLOR",
  "paperSize": "A4",
  "orientation": "PORTRAIT",
  "duplex": false,
  "priority": 5,
  "metadata": {
    "department": "Marketing",
    "projectId": "PROJ-2024-001",
    "costCenter": "1234"
  },
  "tags": ["urgent", "marketing", "quarterly-report"]
}
```

**Headers**
```
Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json
```

**Response (202 Accepted)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "status": "PENDING",
  "statusMessage": "Job accepted for processing",
  "createdAt": "2024-01-15T10:30:00Z",
  "queuePosition": 3,
  "estimatedWaitTime": 45
}
```

**Error Response (400 Bad Request)**
```json
{
  "error": "INVALID_REQUEST",
  "message": "Printer not found or disabled",
  "details": {
    "field": "printerId",
    "value": "invalid-id"
  }
}
```

---

### 2.2 GET /jobs/{jobId}
Get detailed information about a specific job

**Query Parameters**
- `includeHistory` (boolean, default: false): Include complete state history
- `includeMetrics` (boolean, default: false): Include processing metrics

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",
  "documentName": "report.pdf",
  "documentSize": 2097152,
  "status": "PROCESSING",
  "priority": 5,
  "copies": 2,
  "colorMode": "COLOR",
  "paperSize": "A4",
  "orientation": "PORTRAIT",
  "duplex": false,
  "attemptCount": 0,
  "maxRetryAttempts": 5,
  "createdAt": "2024-01-15T10:30:00Z",
  "startedAt": "2024-01-15T10:35:00Z",
  "completedAt": null,
  "estimatedDuration": 15,
  "actualDuration": null,
  "submittedBy": "550e8400-e29b-41d4-a716-446655440000",
  "metadata": {
    "department": "Marketing",
    "projectId": "PROJ-2024-001"
  },
  "tags": ["urgent", "marketing"],
  "history": [
    {
      "timestamp": "2024-01-15T10:30:00Z",
      "event": "CREATED",
      "message": "Job created",
      "createdBy": "system"
    },
    {
      "timestamp": "2024-01-15T10:35:00Z",
      "event": "PROCESSING",
      "message": "Job started processing",
      "createdBy": "worker-1"
    }
  ],
  "metrics": {
    "queueWaitTime": 300,
    "processingTime": null,
    "totalTime": null
  }
}
```

---

### 2.3 GET /jobs
List all print jobs with filtering and pagination

**Query Parameters**
```
- status: PENDING|PROCESSING|COMPLETED|FAILED|CANCELLED (comma-separated)
- printerId: UUID (filter by printer)
- submittedBy: UUID (filter by user)
- priority: 1-10 (exact match)
- priority_gte: Greater than or equal
- priority_lte: Less than or equal
- createdAfter: ISO 8601 datetime
- createdBefore: ISO 8601 datetime
- tags: Array of tags (match any)
- page: Integer (default: 1)
- limit: Integer (default: 20, max: 100)
- sort: createdAt|priority|status (default: createdAt)
- order: asc|desc (default: desc)
- search: Text search in document name
```

**Example Request**
```
GET /api/v1/jobs?status=COMPLETED&printerId=550e8400-e29b-41d4-a716-446655440001&page=2&limit=50&sort=priority&order=desc
```

**Response (200 OK)**
```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440002",
      "printerId": "550e8400-e29b-41d4-a716-446655440001",
      "printerName": "Office Printer 1",
      "documentName": "report.pdf",
      "status": "COMPLETED",
      "priority": 5,
      "createdAt": "2024-01-15T10:30:00Z",
      "completedAt": "2024-01-15T10:45:00Z",
      "actualDuration": 900
    }
  ],
  "pagination": {
    "page": 2,
    "limit": 50,
    "total": 150,
    "pages": 3
  },
  "stats": {
    "totalCount": 150,
    "completedCount": 120,
    "failedCount": 10,
    "pendingCount": 20
  }
}
```

---

### 2.4 PATCH /jobs/{jobId}/cancel
Cancel a pending or processing job

**Request**
```json
{
  "reason": "User requested cancellation",
  "notifyUser": true
}
```

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440002",
  "status": "CANCELLED",
  "cancelledAt": "2024-01-15T10:40:00Z",
  "cancelledBy": "550e8400-e29b-41d4-a716-446655440000",
  "cancellationReason": "User requested cancellation"
}
```

---

### 2.5 PATCH /jobs/{jobId}/pause
Pause a processing job temporarily

**Request**
```json
{
  "reason": "Maintenance needed"
}
```

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440002",
  "status": "PAUSED",
  "pausedAt": "2024-01-15T10:40:00Z",
  "pausedBy": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

### 2.6 PATCH /jobs/{jobId}/resume
Resume a paused job

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440002",
  "status": "QUEUED",
  "resumedAt": "2024-01-15T10:45:00Z",
  "resumedBy": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

### 2.7 POST /jobs/{jobId}/retry
Manual retry of a failed job

**Request**
```json
{
  "maxRetries": 3,
  "reason": "Printer recovered, retrying job"
}
```

**Response (202 Accepted)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440002",
  "status": "QUEUED",
  "retryCount": 1,
  "message": "Job queued for retry"
}
```

---

### 2.8 GET /jobs/{jobId}/history
Get complete state change history for a job

**Query Parameters**
- `limit`: Integer (default: 50)
- `offset`: Integer (default: 0)

**Response (200 OK)**
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "history": [
    {
      "id": 1,
      "timestamp": "2024-01-15T10:30:00Z",
      "oldStatus": null,
      "newStatus": "PENDING",
      "eventType": "CREATED",
      "message": "Job created",
      "details": {
        "priority": 5,
        "copies": 2
      },
      "createdBy": "system"
    },
    {
      "id": 2,
      "timestamp": "2024-01-15T10:35:00Z",
      "oldStatus": "PENDING",
      "newStatus": "PROCESSING",
      "eventType": "PROCESSING",
      "message": "Job sent to printer",
      "details": {
        "worker": "worker-1",
        "attempt": 1
      },
      "createdBy": "worker"
    }
  ],
  "total": 5
}
```

---

## 3. Printer Management

### 3.1 POST /printers
Register a new printer

**Request**
```json
{
  "name": "Office Printer 1",
  "model": "ET-2803",
  "manufacturer": "Epson",
  "ipAddress": "192.168.20.232",
  "port": 631,
  "hostname": "printer-office-1",
  "location": "Floor 2 - Marketing",
  "username": "admin",
  "password": "SecurePass123!",
  "maxConcurrentJobs": 3,
  "healthCheckInterval": 30,
  "jobTimeout": 300,
  "maxRetryAttempts": 5,
  "circuitBreakerThreshold": 5,
  "circuitBreakerWindowSeconds": 60,
  "paperSize": "A4",
  "colorCapable": true,
  "duplexCapable": false,
  "metadata": {
    "brand": "Epson",
    "purchaseDate": "2023-01-15",
    "warrantyExpires": "2025-01-15",
    "department": "Marketing",
    "costCenter": "1234"
  }
}
```

**Response (201 Created)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "name": "Office Printer 1",
  "model": "ET-2803",
  "manufacturer": "Epson",
  "ipAddress": "192.168.20.232",
  "port": 631,
  "status": "UNKNOWN",
  "enabled": true,
  "createdAt": "2024-01-15T10:00:00Z",
  "location": "Floor 2 - Marketing"
}
```

---

### 3.2 GET /printers
List all registered printers with filtering

**Query Parameters**
```
- status: ONLINE|OFFLINE|ERROR|MAINTENANCE|UNKNOWN (comma-separated)
- enabled: true|false
- location: String filter
- model: String filter
- hasError: true|false
- page: Integer (default: 1)
- limit: Integer (default: 20)
- sort: name|status|createdAt
- order: asc|desc
```

**Response (200 OK)**
```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "name": "Office Printer 1",
      "model": "ET-2803",
      "manufacturer": "Epson",
      "ipAddress": "192.168.20.232",
      "status": "ONLINE",
      "enabled": true,
      "location": "Floor 2 - Marketing",
      "lastHealthCheck": "2024-01-15T10:28:00Z",
      "lastHealthCheckSuccess": true,
      "activeJobs": 1,
      "queuedJobs": 3,
      "completedToday": 15,
      "failedToday": 0
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 5,
    "pages": 1
  },
  "stats": {
    "totalPrinters": 5,
    "onlineCount": 4,
    "offlineCount": 1,
    "errorCount": 0
  }
}
```

---

### 3.3 GET /printers/{printerId}
Get detailed printer information

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "name": "Office Printer 1",
  "model": "ET-2803",
  "manufacturer": "Epson",
  "ipAddress": "192.168.20.232",
  "port": 631,
  "hostname": "printer-office-1",
  "location": "Floor 2 - Marketing",
  "status": "ONLINE",
  "enabled": true,
  "isDefault": false,
  "maxConcurrentJobs": 3,
  "colorCapable": true,
  "duplexCapable": false,
  "paperSize": "A4",
  "healthCheckInterval": 30,
  "jobTimeout": 300,
  "maxRetryAttempts": 5,
  "circuitBreakerState": {
    "state": "CLOSED",
    "failureCount": 0,
    "lastFailure": null,
    "successCountInHalfOpen": 0
  },
  "metrics": {
    "averageProcessingTime": 45,
    "successRate": 98.5,
    "totalJobsProcessed": 234,
    "uptime": 99.9
  },
  "lastHealthCheck": "2024-01-15T10:28:00Z",
  "lastHealthCheckSuccess": true,
  "healthStatus": {
    "isOnline": true,
    "errorCode": null,
    "paperLevel": 80,
    "inkLevel": 65,
    "responseTime": 120
  },
  "createdAt": "2024-01-15T10:00:00Z",
  "updatedAt": "2024-01-15T10:28:00Z"
}
```

---

### 3.4 PATCH /printers/{printerId}
Update printer configuration

**Request**
```json
{
  "name": "Office Printer 1 - Updated",
  "location": "Floor 3 - Marketing",
  "enabled": true,
  "maxConcurrentJobs": 5,
  "healthCheckInterval": 45,
  "jobTimeout": 600,
  "circuitBreakerThreshold": 7
}
```

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "name": "Office Printer 1 - Updated",
  "location": "Floor 3 - Marketing",
  "updatedAt": "2024-01-15T10:30:00Z"
}
```

---

### 3.5 DELETE /printers/{printerId}
Remove a printer from the system

**Response (204 No Content)**

---

### 3.6 POST /printers/{printerId}/enable
Enable a disabled printer

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "enabled": true,
  "status": "ONLINE"
}
```

---

### 3.7 POST /printers/{printerId}/disable
Disable a printer (no new jobs will be assigned)

**Request**
```json
{
  "reason": "Maintenance scheduled",
  "durationMinutes": 60,
  "graceful": true
}
```

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "enabled": false,
  "status": "MAINTENANCE",
  "expectedRecoveryAt": "2024-01-15T11:30:00Z"
}
```

---

### 3.8 GET /printers/{printerId}/health-history
Get printer health check history

**Query Parameters**
- `limit`: Integer (default: 100)
- `offset`: Integer (default: 0)
- `status`: HEALTHY|DEGRADED|UNHEALTHY
- `checkType`: PING|STATUS_QUERY|PAPER_LEVEL

**Response (200 OK)**
```json
{
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "checks": [
    {
      "id": 1234,
      "timestamp": "2024-01-15T10:28:00Z",
      "checkType": "PING",
      "status": "HEALTHY",
      "responseTime": 120,
      "isOnline": true,
      "paperLevel": 80,
      "inkLevel": 65,
      "errorCode": null
    }
  ],
  "total": 2880,
  "averageResponseTime": 125,
  "uptime": 99.9,
  "healthTrend": "stable"
}
```

---

### 3.9 POST /printers/{printerId}/health-check
Trigger an immediate health check

**Response (200 OK)**
```json
{
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "status": "ONLINE",
  "responseTime": 125,
  "isOnline": true,
  "paperLevel": 80,
  "inkLevel": 65,
  "errorCode": null,
  "timestamp": "2024-01-15T10:30:00Z"
}
```

---

### 3.10 POST /printers/{printerId}/test-page
Print a test page

**Request**
```json
{
  "pageType": "STANDARD",
  "colorMode": "COLOR"
}
```

**Response (202 Accepted)**
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440003",
  "status": "PENDING",
  "message": "Test page queued for printing"
}
```

---

## 4. Circuit Breaker Management

### 4.1 GET /circuit-breakers
List circuit breaker status for all printers

**Response (200 OK)**
```json
{
  "data": [
    {
      "printerId": "550e8400-e29b-41d4-a716-446655440001",
      "printerName": "Office Printer 1",
      "state": "CLOSED",
      "failureCount": 0,
      "lastFailure": null,
      "lastStateChange": "2024-01-15T10:00:00Z",
      "config": {
        "threshold": 5,
        "windowSeconds": 60,
        "halfOpenTimeoutSeconds": 30
      }
    }
  ]
}
```

---

### 4.2 GET /circuit-breakers/{printerId}
Get circuit breaker status for specific printer

**Response (200 OK)**
```json
{
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "state": "CLOSED",
  "failureCount": 0,
  "lastFailure": null,
  "firstFailureInWindow": null,
  "lastStateChange": "2024-01-15T10:00:00Z",
  "successCountInHalfOpen": 0,
  "config": {
    "threshold": 5,
    "windowSeconds": 60,
    "halfOpenTimeoutSeconds": 30
  }
}
```

---

### 4.3 POST /circuit-breakers/{printerId}/reset
Manually reset a circuit breaker to CLOSED state

**Response (200 OK)**
```json
{
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "state": "CLOSED",
  "resetAt": "2024-01-15T10:35:00Z",
  "resetBy": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

### 4.4 POST /circuit-breakers/{printerId}/config
Update circuit breaker configuration

**Request**
```json
{
  "threshold": 7,
  "windowSeconds": 90,
  "halfOpenTimeoutSeconds": 45
}
```

**Response (200 OK)**
```json
{
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "config": {
    "threshold": 7,
    "windowSeconds": 90,
    "halfOpenTimeoutSeconds": 45
  },
  "updatedAt": "2024-01-15T10:35:00Z"
}
```

---

## 5. Dead Letter Queue (DLQ) Management

### 5.1 GET /dlq
List all failed jobs in dead letter queue

**Query Parameters**
- `resolved`: true|false
- `failureCategory`: NETWORK_ERROR|TIMEOUT|PRINTER_ERROR
- `limit`: Integer (default: 20)
- `page`: Integer (default: 1)

**Response (200 OK)**
```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440004",
      "jobId": "550e8400-e29b-41d4-a716-446655440002",
      "printerId": "550e8400-e29b-41d4-a716-446655440001",
      "documentName": "report.pdf",
      "failureReason": "Printer offline",
      "failureCategory": "NETWORK_ERROR",
      "attemptCount": 5,
      "maxRetryAttempts": 5,
      "resolved": false,
      "createdAt": "2024-01-15T10:45:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 5,
    "pages": 1
  }
}
```

---

### 5.2 GET /dlq/{failedJobId}
Get detailed information about a failed job

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440004",
  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "documentName": "report.pdf",
  "failureReason": "Printer offline",
  "failureCategory": "NETWORK_ERROR",
  "errorStackTrace": "Error: connect ECONNREFUSED 192.168.20.232:631\n    at TCPConnectWrap...",
  "attemptCount": 5,
  "maxRetryAttempts": 5,
  "manualRetryCount": 0,
  "lastManualRetry": null,
  "notes": null,
  "resolved": false,
  "createdAt": "2024-01-15T10:45:00Z",
  "updatedAt": "2024-01-15T10:45:00Z"
}
```

---

### 5.3 POST /dlq/{failedJobId}/retry
Manually retry a dead letter queue job

**Request**
```json
{
  "maxRetries": 3,
  "reason": "Printer back online"
}
```

**Response (202 Accepted)**
```json
{
  "failedJobId": "550e8400-e29b-41d4-a716-446655440004",
  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "status": "QUEUED",
  "manualRetryCount": 1,
  "message": "Job queued for manual retry"
}
```

---

### 5.4 POST /dlq/{failedJobId}/resolve
Mark a failed job as resolved (no further action needed)

**Request**
```json
{
  "resolution": "DISCARDED",
  "notes": "Document no longer needed"
}
```

**Response (200 OK)**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440004",
  "resolved": true,
  "resolvedAt": "2024-01-15T10:50:00Z",
  "resolvedBy": "550e8400-e29b-41d4-a716-446655440000",
  "resolution": "DISCARDED"
}
```

---

## 6. System & Analytics

### 6.1 GET /system/status
Get overall system health status

**Response (200 OK)**
```json
{
  "status": "HEALTHY",
  "timestamp": "2024-01-15T10:30:00Z",
  "components": {
    "database": {
      "status": "HEALTHY",
      "responseTime": 5,
      "activeConnections": 15,
      "maxConnections": 100
    },
    "redis": {
      "status": "HEALTHY",
      "responseTime": 2,
      "memoryUsage": 256,
      "maxMemory": 1024
    },
    "kafka": {
      "status": "HEALTHY",
      "brokers": 3,
      "activePartitions": 8,
      "consumerLag": 0
    }
  },
  "services": {
    "jobProcessor": "RUNNING",
    "healthMonitor": "RUNNING",
    "eventStream": "RUNNING"
  }
}
```

---

### 6.2 GET /system/metrics
Get system performance metrics

**Query Parameters**
- `metricType`: JOB_PROCESSING_TIME|PRINTER_RESPONSE_TIME|QUEUE_SIZE
- `timeRange`: 1h|24h|7d|30d (default: 24h)
- `aggregation`: MINUTE|HOUR|DAY (default: HOUR)

**Response (200 OK)**
```json
{
  "metrics": [
    {
      "timestamp": "2024-01-15T10:00:00Z",
      "jobProcessingTime": {
        "min": 5,
        "max": 120,
        "avg": 35,
        "p50": 30,
        "p95": 95,
        "p99": 115
      },
      "successRate": 98.5,
      "averageQueueSize": 3.5,
      "throughput": 45
    }
  ],
  "summary": {
    "averageProcessingTime": 35,
    "successRate": 98.5,
    "totalJobsProcessed": 2840,
    "totalJobsFailed": 42
  }
}
```

---

### 6.3 GET /audit-logs
Get system audit trail

**Query Parameters**
- `action`: JOB_CREATED|JOB_CANCELLED|PRINTER_UPDATED
- `resourceType`: JOB|PRINTER|SYSTEM
- `userId`: UUID
- `createdAfter`: ISO 8601
- `createdBefore`: ISO 8601
- `limit`: Integer (default: 50)
- `offset`: Integer (default: 0)

**Response (200 OK)**
```json
{
  "logs": [
    {
      "id": 1234,
      "userId": "550e8400-e29b-41d4-a716-446655440000",
      "action": "JOB_CREATED",
      "resourceType": "JOB",
      "resourceId": "550e8400-e29b-41d4-a716-446655440002",
      "changes": {
        "status": {
          "before": null,
          "after": "PENDING"
        }
      },
      "sourceIp": "192.168.1.100",
      "success": true,
      "timestamp": "2024-01-15T10:30:00Z"
    }
  ],
  "total": 5432
}
```

---

### 6.4 GET /dashboard/summary
Get dashboard summary for quick overview

**Response (200 OK)**
```json
{
  "timestamp": "2024-01-15T10:30:00Z",
  "today": {
    "jobsSubmitted": 156,
    "jobsCompleted": 145,
    "jobsFailed": 5,
    "jobsCancelled": 6,
    "averageProcessingTime": 38,
    "successRate": 96.7,
    "throughput": 18.1
  },
  "printers": {
    "total": 5,
    "online": 4,
    "offline": 0,
    "error": 0,
    "maintenance": 1,
    "disabled": 0
  },
  "queue": {
    "pending": 8,
    "processing": 2,
    "total": 10,
    "averageWait": 240
  },
  "alerts": [
    {
      "severity": "WARNING",
      "message": "Printer maintenance scheduled",
      "printer": "Office Printer 2"
    }
  ]
}
```

---

## 7. Configuration Management

### 7.1 GET /configuration
Get all system configuration

**Response (200 OK)**
```json
{
  "settings": {
    "maxJobSizeBytes": 104857600,
    "defaultJobTimeout": 300,
    "defaultMaxRetries": 5,
    "healthCheckInterval": 30,
    "circuitBreakerThreshold": 5,
    "circuitBreakerWindow": 60,
    "idempotencyCacheTtl": 86400,
    "jobArchiveAfterDays": 90,
    "features": {
      "asyncProcessing": true,
      "eventStreaming": true,
      "healthMonitoring": true,
      "circuitBreaker": true
    }
  }
}
```

---

### 7.2 PATCH /configuration
Update system configuration (admin only)

**Request**
```json
{
  "defaultJobTimeout": 600,
  "maxJobSizeBytes": 209715200,
  "circuitBreakerThreshold": 7
}
```

**Response (200 OK)**
```json
{
  "settings": {
    "defaultJobTimeout": 600,
    "maxJobSizeBytes": 209715200,
    "circuitBreakerThreshold": 7
  },
  "updatedAt": "2024-01-15T10:35:00Z",
  "updatedBy": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

## 8. Error Handling

### Standard Error Response Format

```json
{
  "error": "ERROR_CODE",
  "message": "Human-readable error message",
  "status": 400,
  "timestamp": "2024-01-15T10:30:00Z",
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "details": {
    "field": "optional field information",
    "suggestion": "optional suggestion for resolution"
  },
  "trace": "stack trace for debugging (dev only)"
}
```

### Common Error Codes

```
INVALID_REQUEST - Malformed request
INVALID_PRINTER - Printer not found or invalid
INVALID_JOB - Job not found or invalid
AUTHENTICATION_FAILED - Invalid credentials
AUTHORIZATION_FAILED - Insufficient permissions
RATE_LIMIT_EXCEEDED - Too many requests
PRINTER_OFFLINE - Printer unreachable
PRINTER_ERROR - Printer hardware error
TIMEOUT - Operation timeout
IDEMPOTENCY_CONFLICT - Duplicate idempotency key
INTERNAL_ERROR - Server error
SERVICE_UNAVAILABLE - Service temporarily down
```

---

## 9. Rate Limiting

- **Default**: 1000 requests per minute per API key
- **Headers**: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
- **By Endpoint**:
  - Job Submission: 100/min per user
  - Health Checks: 1000/min per printer
  - List Operations: 500/min per user
  - Configuration: 50/min per user

---

## 10. Implementation Notes

### Request/Response Compression
- All responses support gzip compression
- Accept-Encoding: gzip header support

### Content Negotiation
- Default: application/json
- All endpoints accept and return JSON

### CORS
- Configured per deployment environment
- Supports wildcard for development, specific origins for production

### Webhooks (Optional Future Feature)
- Planned for job status change notifications
- Will include event signing and retry logic

---

## Related Documents

- ARCHITECTURE.md - System architecture overview
- SCHEMA.md - Database schema
- EVENTS.md - Kafka events and events design
- FRONTEND.md - Frontend specifications
- DEPLOYMENT.md - Deployment guide
