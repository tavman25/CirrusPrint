# Kafka Topics & Event Design - Self-Healing Print Queue System

## Overview

Apache Kafka is used for event streaming, audit trails, and inter-service communication. All events are published to specific topics and consumed by multiple services for event-driven processing and complete audit trails.

---

## Topic Design

### Topic Naming Convention
```
{domain}.{entity}.{event}
Examples:
- print.job.created
- print.job.completed
- printer.health.checked
- printer.status.changed
- system.alert.triggered
```

### Topic Configuration (Production)

```properties
# Standard production settings
num_partitions=3                    # Scale with write throughput
replication_factor=3                # HA requirement
min_insync_replicas=2               # Durability
retention_ms=2592000000             # 30 days
retention_bytes=-1                  # Unlimited
cleanup.policy=delete
compression.type=snappy
```

---

## Topics & Events

### 1. print.job.created
**Purpose**: Notify all consumers that a new job was created
**Partition Key**: `jobId`
**Retention**: 30 days

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440010",
  "eventType": "JOB_CREATED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:30:00Z",
  "source": "api-server-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "documentName": "report.pdf",
  "documentSize": 2097152,
  "documentHash": "sha256:abc123def456...",

  "jobDetails": {
    "copies": 2,
    "colorMode": "COLOR",
    "paperSize": "A4",
    "orientation": "PORTRAIT",
    "duplex": false,
    "priority": 5
  },

  "submittedBy": "550e8400-e29b-41d4-a716-446655440000",
  "submittedFrom": "192.168.1.100",

  "metadata": {
    "department": "Marketing",
    "projectId": "PROJ-2024-001",
    "costCenter": "1234"
  },

  "idempotencyKey": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

### 2. print.job.queued
**Purpose**: Job added to processing queue
**Partition Key**: `jobId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440011",
  "eventType": "JOB_QUEUED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:32:00Z",
  "source": "queue-manager-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",

  "queuePosition": 3,
  "estimatedWaitSeconds": 240,

  "transition": {
    "from": "PENDING",
    "to": "QUEUED"
  }
}
```

---

### 3. print.job.processing
**Purpose**: Job started processing on printer
**Partition Key**: `jobId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440012",
  "eventType": "JOB_PROCESSING",
  "version": "1.0",
  "timestamp": "2024-01-15T10:35:00Z",
  "source": "worker-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "workerId": "worker-1",
  "workerHost": "worker-node-1",

  "attemptNumber": 1,
  "estimatedDurationSeconds": 15,

  "transition": {
    "from": "QUEUED",
    "to": "PROCESSING"
  }
}
```

---

### 4. print.job.completed
**Purpose**: Job successfully completed
**Partition Key**: `jobId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440013",
  "eventType": "JOB_COMPLETED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:45:00Z",
  "source": "worker-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "workerId": "worker-1",
  "workerHost": "worker-node-1",

  "actualDurationSeconds": 12,
  "attemptNumber": 1,

  "printerStatus": {
    "paperLevel": 75,
    "inkLevel": 60,
    "queueSize": 1,
    "errorCodes": []
  },

  "transition": {
    "from": "PROCESSING",
    "to": "COMPLETED"
  }
}
```

---

### 5. print.job.failed
**Purpose**: Job failed after all retries
**Partition Key**: `jobId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440014",
  "eventType": "JOB_FAILED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:55:00Z",
  "source": "worker-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "workerId": "worker-1",
  "workerHost": "worker-node-1",

  "failureReason": "Printer offline",
  "failureCategory": "NETWORK_ERROR",
  "errorCode": "ECONNREFUSED",
  "errorMessage": "connect ECONNREFUSED 192.168.20.232:631",
  "errorStackTrace": "Error: connect ECONNREFUSED...",

  "attemptNumber": 5,
  "maxRetries": 5,
  "totalAttemptDurationSeconds": 45,

  "printerStatus": {
    "circuitBreakerState": "OPEN",
    "isOnline": false,
    "lastSuccessfulCheck": "2024-01-15T10:00:00Z"
  },

  "transition": {
    "from": "PROCESSING",
    "to": "FAILED"
  },

  "nextAction": "MOVED_TO_DLQ"
}
```

---

### 6. print.job.retried
**Purpose**: Job retry attempt initiated
**Partition Key**: `jobId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440015",
  "eventType": "JOB_RETRY_ATTEMPT",
  "version": "1.0",
  "timestamp": "2024-01-15T10:40:00Z",
  "source": "worker-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",

  "attemptNumber": 2,
  "maxRetries": 5,
  "lastError": {
    "errorCode": "TIMEOUT",
    "message": "Job processing timeout",
    "timestamp": "2024-01-15T10:39:00Z"
  },

  "backoffDelaySeconds": 2,
  "retryScheduledFor": "2024-01-15T10:40:02Z"
}
```

---

### 7. print.job.cancelled
**Purpose**: Job cancelled by user or system
**Partition Key**: `jobId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440016",
  "eventType": "JOB_CANCELLED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:40:00Z",
  "source": "api-server-1",

  "jobId": "550e8400-e29b-41d4-a716-446655440002",
  "printerId": "550e8400-e29b-41d4-a716-446655440001",

  "cancelledBy": "550e8400-e29b-41d4-a716-446655440000",
  "cancellationReason": "User requested cancellation",
  "cancelledFrom": "192.168.1.100",

  "transition": {
    "from": "PENDING",
    "to": "CANCELLED"
  }
}
```

---

### 8. printer.health.check
**Purpose**: Periodic health check results
**Partition Key**: `printerId`
**Retention**: 7 days

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440020",
  "eventType": "HEALTH_CHECK",
  "version": "1.0",
  "timestamp": "2024-01-15T10:30:00Z",
  "source": "health-monitor-1",

  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",
  "printerModel": "ET-2803",
  "printerIp": "192.168.20.232",

  "checkType": "FULL",
  "status": "HEALTHY",

  "connectivity": {
    "isOnline": true,
    "ping": {
      "responseTime": 120,
      "packetsLost": 0
    }
  },

  "resources": {
    "paperLevel": {
      "percent": 80,
      "status": "GOOD"
    },
    "inkLevel": {
      "percent": 65,
      "status": "GOOD"
    },
    "memory": {
      "used": 512,
      "total": 2048
    },
    "cpu": {
      "percent": 15
    }
  },

  "errorCodes": [],
  "warnings": [],

  "job": {
    "currentQueueSize": 2,
    "activeJobs": 1,
    "jobsCompletedLastHour": 8
  },

  "performance": {
    "responseTimeMs": 125,
    "uptime": 99.9,
    "averageJobProcessingSeconds": 35
  }
}
```

---

### 9. printer.status.changed
**Purpose**: Printer status changed (ONLINE <-> OFFLINE, etc)
**Partition Key**: `printerId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440021",
  "eventType": "STATUS_CHANGED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:35:00Z",
  "source": "health-monitor-1",

  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "statusTransition": {
    "from": "ONLINE",
    "to": "OFFLINE"
  },

  "reason": "Failed health check - no response",
  "severity": "HIGH",

  "circuitBreakerImpact": {
    "state": "OPEN",
    "failureCount": 5,
    "jobsAffected": 2
  },

  "actionsTaken": [
    "Circuit breaker opened",
    "No new jobs assigned",
    "Alert sent to operators"
  ]
}
```

---

### 10. printer.recovery.started
**Purpose**: Automatic recovery mechanism initiated
**Partition Key**: `printerId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440022",
  "eventType": "RECOVERY_STARTED",
  "version": "1.0",
  "timestamp": "2024-01-15T11:00:00Z",
  "source": "recovery-manager-1",

  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "recoveryType": "AUTOMATIC",
  "triggerReason": "Circuit breaker half-open timeout",

  "currentState": {
    "circuitBreakerState": "HALF_OPEN",
    "failureCount": 5,
    "lastFailure": "2024-01-15T10:35:00Z"
  },

  "recoverySteps": [
    "Verify printer connectivity",
    "Send test page",
    "Monitor success rate",
    "Transition to CLOSED if successful"
  ],

  "expectedDurationSeconds": 60
}
```

---

### 11. printer.recovery.succeeded
**Purpose**: Automatic recovery succeeded
**Partition Key**: `printerId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440023",
  "eventType": "RECOVERY_SUCCEEDED",
  "version": "1.0",
  "timestamp": "2024-01-15T11:01:00Z",
  "source": "recovery-manager-1",

  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "recoveryDurationSeconds": 60,
  "successfulTestCount": 3,

  "circuitBreakerTransition": {
    "from": "HALF_OPEN",
    "to": "CLOSED"
  },

  "systemStatus": {
    "isOnline": true,
    "responseTime": 100,
    "paperLevel": 78,
    "inkLevel": 62
  },

  "jobsResumed": {
    "count": 2,
    "jobIds": [
      "550e8400-e29b-41d4-a716-446655440002",
      "550e8400-e29b-41d4-a716-446655440003"
    ]
  }
}
```

---

### 12. printer.recovery.failed
**Purpose**: Automatic recovery failed
**Partition Key**: `printerId`

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440024",
  "eventType": "RECOVERY_FAILED",
  "version": "1.0",
  "timestamp": "2024-01-15T11:02:00Z",
  "source": "recovery-manager-1",

  "printerId": "550e8400-e29b-41d4-a716-446655440001",
  "printerName": "Office Printer 1",

  "recoveryDurationSeconds": 60,
  "failureReason": "All test jobs failed",
  "failureDetails": {
    "testJobsAttempted": 3,
    "testJobsFailed": 3,
    "connectivity": "UNREACHABLE"
  },

  "circuitBreakerState": "OPEN",

  "recommendedAction": "Manual intervention required",
  "affectedJobs": {
    "count": 5,
    "movedToDLQ": true
  },

  "alertSeverity": "CRITICAL"
}
```

---

### 13. system.alert.triggered
**Purpose**: System-wide alerts
**Partition Key**: N/A (broadcast)
**Retention**: 30 days

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440030",
  "eventType": "ALERT_TRIGGERED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:35:00Z",
  "source": "alert-manager-1",

  "alertId": "550e8400-e29b-41d4-a716-446655440000",
  "alertType": "PRINTER_OFFLINE",
  "severity": "HIGH",

  "affected": {
    "resourceType": "PRINTER",
    "resourceId": "550e8400-e29b-41d4-a716-446655440001",
    "resourceName": "Office Printer 1"
  },

  "message": "Printer Office Printer 1 went offline",
  "description": "Printer at 192.168.20.232 failed health check 5 times consecutively",

  "impactMetrics": {
    "affectedJobs": 2,
    "queuedJobs": 5,
    "estimatedRecoveryMinutes": 30
  },

  "recommendedActions": [
    "Check physical connection to printer",
    "Verify network connectivity",
    "Check printer for error codes",
    "Restart printer if needed"
  ],

  "notificationChannels": ["email", "slack", "pagerduty"]
}
```

---

### 14. user.action.performed
**Purpose**: User action audit trail
**Partition Key**: `userId`
**Retention**: 1 year

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440040",
  "eventType": "USER_ACTION",
  "version": "1.0",
  "timestamp": "2024-01-15T10:30:00Z",
  "source": "api-server-1",

  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "username": "john_doe",
  "email": "john.doe@example.com",

  "action": "JOB_CREATED",
  "resourceType": "JOB",
  "resourceId": "550e8400-e29b-41d4-a716-446655440002",

  "changes": {
    "created": {
      "printerId": "550e8400-e29b-41d4-a716-446655440001",
      "documentName": "report.pdf",
      "priority": 5
    }
  },

  "sourceIp": "192.168.1.100",
  "userAgent": "Mozilla/5.0...",
  "requestId": "550e8400-e29b-41d4-a716-446655440000",

  "result": "SUCCESS"
}
```

---

### 15. system.metrics.collected
**Purpose**: Performance metrics collection
**Partition Key**: N/A (broadcast)
**Retention**: 7 days

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440041",
  "eventType": "METRICS_COLLECTED",
  "version": "1.0",
  "timestamp": "2024-01-15T10:30:00Z",
  "source": "metrics-collector-1",

  "metrics": {
    "jobProcessing": {
      "totalSubmitted": 156,
      "totalCompleted": 145,
      "totalFailed": 5,
      "averageProcessingSeconds": 38,
      "p95ProcessingSeconds": 95,
      "p99ProcessingSeconds": 115,
      "successRate": 96.7
    },
    "printerMetrics": {
      "onlinePrinters": 4,
      "totalPrinters": 5,
      "averageResponseTime": 125,
      "activeJobs": 2,
      "totalQueuedJobs": 8
    },
    "systemHealth": {
      "databaseLatency": 5,
      "redisLatency": 2,
      "kafkaLag": 0,
      "apiAvailability": 99.95
    }
  },

  "timeWindow": {
    "start": "2024-01-15T10:00:00Z",
    "end": "2024-01-15T11:00:00Z",
    "durationSeconds": 3600
  }
}
```

---

## Consumer Groups

### Consumer Group: job-processor-workers
**Purpose**: Process print jobs
**Topics**: `print.job.queued`, `print.job.retry`
**Instances**: Multiple (horizontal scaling)
**Processing**: At-least-once
**Auto-offset**: false (manual commit)

### Consumer Group: job-status-updater
**Purpose**: Update database with job status changes
**Topics**: `print.job.created`, `print.job.processing`, `print.job.completed`, `print.job.failed`
**Instances**: 1 (single writer for consistency)
**Processing**: Exactly-once
**Auto-offset**: true (offset committed after DB write)

### Consumer Group: notification-service
**Purpose**: Send notifications for job/printer events
**Topics**: `print.job.completed`, `print.job.failed`, `printer.status.changed`, `system.alert.triggered`
**Instances**: Multiple (can be scaled)
**Processing**: At-least-once
**Auto-offset**: true

### Consumer Group: analytics-aggregator
**Purpose**: Aggregate metrics and generate reports
**Topics**: All topics
**Instances**: 1 (single writer)
**Processing**: At-least-once
**Auto-offset**: true

### Consumer Group: audit-logger
**Purpose**: Log all events for compliance
**Topics**: All topics
**Instances**: 1 (single writer)
**Processing**: At-least-once
**Auto-offset**: true

### Consumer Group: recovery-orchestrator
**Purpose**: Handle automatic recovery operations
**Topics**: `printer.status.changed`, `printer.recovery.started`, `printer.recovery.succeeded`
**Instances**: 1 (orchestration)
**Processing**: Exactly-once
**Auto-offset**: false (manual commit after action)

---

## Kafka Configuration

### Production Broker Configuration

```properties
# Replication
auto.create.topics.enable=false
num.network.threads=8
num.io.threads=8
log.flush.interval.bytes=10485760
log.flush.interval.ms=1000

# Performance
compression.type=snappy
linger.ms=10
batch.size=16384

# Retention & Cleanup
log.retention.hours=720
log.segment.bytes=1073741824
log.cleanup.policy=delete

# Security
security.protocol=SSL
ssl.keystore.location=/path/to/keystore.jks
ssl.keystore.password=***
ssl.key.password=***
ssl.truststore.location=/path/to/truststore.jks
ssl.truststore.password=***

# Monitoring
metrics.num.samples=3
metrics.sample.window.ms=30000
```

### Consumer Configuration

```properties
bootstrap.servers=kafka1:9092,kafka2:9092,kafka3:9092
group.id=job-processor-workers
auto.offset.reset=earliest
enable.auto.commit=false
max.poll.records=100
session.timeout.ms=30000
heartbeat.interval.ms=10000
```

---

## Event Publishing Patterns

### Request-Response Pattern
```
Client → POST /jobs → API Server
   ↓
API Server publishes print.job.created event
   ↓
Job Processor consumes and processes
   ↓
Job Processor publishes print.job.processing event
   ↓
Status Updater updates database
   ↓
Client polls GET /jobs/{id} for status
```

### Fanout Pattern
```
Printer Status Changed
   ↓
Triggers multiple consumers:
   ├─ Job Retry Manager (requeue failed jobs)
   ├─ Notification Service (send alerts)
   ├─ Analytics Aggregator (update metrics)
   ├─ Audit Logger (log event)
   └─ Dashboard (real-time updates via WebSocket)
```

### CQRS Pattern
```
Command: POST /jobs (JobService writes event)
   ↓
Event: print.job.created published
   ↓
Read Model Updates:
   ├─ Job Status View
   ├─ Printer Queue View
   ├─ Daily Metrics View
   └─ User Activity View
```

---

## Dead Letter Topic Strategy

### Topics with DLQ

```
print.job.queued          → print.job.queued.dlq
print.job.processing      → print.job.processing.dlq
printer.recovery.started  → printer.recovery.started.dlq
```

### DLQ Event Format

```json
{
  "originalEvent": { /* full original event */ },
  "originalTopic": "print.job.queued",
  "originalPartition": 1,
  "originalOffset": 12345,
  "deliveryAttempt": 5,
  "lastException": {
    "type": "ProcessingException",
    "message": "Failed to process job",
    "timestamp": "2024-01-15T10:30:00Z"
  },
  "dlqTimestamp": "2024-01-15T10:30:05Z"
}
```

---

## Event Version Management

### Versioning Strategy
- All events include `version` field
- Current version: 1.0
- Support backward compatibility
- Migration path for version upgrades

### Migration Example
```
Version 1.0 → 2.0:
Old Event: { version: "1.0", paperLevel: 80 }
New Event: { version: "2.0", resources: { paperLevel: { percent: 80 } } }

Consumer must handle both versions:
- If v1.0: transform paperLevel to new structure
- If v2.0: use directly
```

---

## Monitoring & Alerting

### Kafka Metrics to Monitor
- Under-Replicated Partitions: Alert if > 0
- Consumer Lag: Alert if > 10,000 messages
- Broker Disk Usage: Alert if > 85%
- Topic Growth Rate: Track for capacity planning

### Consumer Lag Monitoring

```sql
-- Monitor lag per consumer group
SELECT
  consumergroup,
  topic,
  partition,
  current_offset,
  logend_offset,
  logend_offset - current_offset as lag
FROM kafka_consumer_lag
WHERE lag > 1000
```

---

## Related Documents

- ARCHITECTURE.md - System architecture overview
- SCHEMA.md - Database schema
- API.md - API endpoint specifications
- FRONTEND.md - Frontend specifications
- DEPLOYMENT.md - Deployment guide
