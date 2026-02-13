# Self-Healing Cloud Print Queue/Spooler System - Architecture Design

## Table of Contents
1. [System Overview](#system-overview)
2. [High-Level Architecture](#high-level-architecture)
3. [Component Breakdown](#component-breakdown)
4. [Data Flow](#data-flow)
5. [Self-Healing Mechanisms](#self-healing-mechanisms)
6. [Technology Stack](#technology-stack)

---

## System Overview

The Self-Healing Cloud Print Queue/Spooler System is a distributed, resilient print job management platform designed to:
- Accept print jobs from multiple clients
- Queue and schedule jobs efficiently
- Monitor printer health and status
- Automatically recover from failures
- Provide audit trails and job tracking
- Offer a user-friendly dashboard for management

### Key Features
- **Automatic Recovery**: Circuit breakers, health monitoring, and job retry mechanisms
- **Idempotent Processing**: Job deduplication and safe retries
- **Scalability**: Support for multiple printers with horizontal scaling
- **Real-time Monitoring**: Live printer status and job tracking
- **Audit Trail**: Complete event history via Kafka
- **Multi-tier Persistence**: PostgreSQL for durability, Redis for fast access

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                     CLIENT APPLICATIONS                             │
│  (Web Browser, Mobile App, REST Clients, Print Drivers)             │
└────────────────────────────┬────────────────────────────────────────┘
                             │
                             │ HTTP/HTTPS
                             ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    LOAD BALANCER / API GATEWAY                      │
│  (Nginx / HAProxy - TLS termination, rate limiting, routing)        │
└────────────────────────────┬────────────────────────────────────────┘
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
        ▼                    ▼                    ▼
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Fastify     │    │  Fastify     │    │  Fastify     │
│  Server 1    │    │  Server 2    │    │  Server N    │
│ (Node.js +   │    │ (Node.js +   │    │ (Node.js +   │
│  TypeScript) │    │  TypeScript) │    │  TypeScript) │
└──────┬───────┘    └──────┬───────┘    └──────┬───────┘
       │                   │                   │
       │ (Shared)          │ (Shared)          │ (Shared)
       └───────────────────┼───────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
        ▼                  ▼                  ▼
   ┌─────────┐         ┌────────┐      ┌──────────┐
   │PostgreSQL│        │  Redis │      │  Kafka   │
   │Database  │        │ Cache/ │      │ Event    │
   │(Master)  │        │ Queue  │      │ Stream   │
   │          │        │ (Bull) │      │          │
   └─────────┘        └────────┘      └──────────┘
        │                  │                │
        │ Replication      │ Sentinel      │ Partitioned
        │                  │                │
        ▼                  ▼                │
   ┌─────────┐         ┌────────┐          │
   │PostgreSQL│        │  Redis │          │
   │Database  │        │Replica │          │
   │(Replica) │        └────────┘          │
   └─────────┘                             │
                               ┌───────────┴────────────┐
                               │                        │
                               ▼                        ▼
                        ┌──────────────┐      ┌──────────────┐
                        │  Job Worker  │      │ Health Check │
                        │  Consumers   │      │ Consumers    │
                        │  (Multiple)  │      │  (Multiple)  │
                        └──────┬───────┘      └──────┬───────┘
                               │                    │
                ┌──────────────┴────────┬───────────┴──────┐
                │                       │                  │
                ▼                       ▼                  ▼
        ┌─────────────┐        ┌──────────────┐    ┌────────────┐
        │  Printer    │        │  Printer     │    │ Monitoring │
        │  Driver API │        │  Health      │    │ & Logging  │
        │  (REST)     │        │  Monitoring  │    │ System     │
        └─────────────┘        └──────────────┘    └────────────┘
                │
        ┌───────┴───────┐
        │               │
        ▼               ▼
   ┌──────────┐   ┌──────────┐
   │Epson ET  │   │ Generic  │
   │2803 Printer  │Printers  │
   │(192.168  │   │(Network) │
   │.20.232)  │   │          │
   └──────────┘   └──────────┘
        │               │
        └───────┬───────┘
                ▼
        ┌──────────────┐
        │Print Job    │
        │Output       │
        └──────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                    FRONTEND LAYER                                   │
├─────────────────────────────────────────────────────────────────────┤
│  Next.js Dashboard                                                  │
│  ├── Job Management (Submit, Track, Cancel)                         │
│  ├── Printer Monitoring (Status, Health, History)                   │
│  ├── Queue Analytics (Performance, Throughput, Errors)              │
│  ├── System Configuration (Printer Registry, Settings)              │
│  └── Audit Logs (Event History, Troubleshooting)                    │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Component Breakdown

### 1. Load Balancer / API Gateway
**Responsibility**: Request routing, SSL/TLS termination, rate limiting
- Distribute requests across multiple Fastify instances
- Circuit breaker at gateway level
- Request validation and sanitization
- Rate limiting per client/API key

### 2. Fastify Backend Servers (Node.js + TypeScript)
**Responsibility**: REST API, request handling, business logic
- Handle print job submissions
- Manage printer registry and configuration
- Provide health status endpoints
- Serve administrative interfaces
- WebSocket support for real-time updates

**Key Services**:
- `JobService`: Job submission, cancellation, tracking
- `PrinterService`: Printer registration, discovery, status
- `HealthService`: Health checks, monitoring
- `QueueService`: Job queue management
- `AuthService`: Authentication and authorization
- `AuditService`: Event logging

### 3. PostgreSQL Database
**Responsibility**: Durable storage of print jobs, printer info, and historical data
- Primary database for all persistent data
- ACID compliance for transaction safety
- Backup and disaster recovery support
- Read replicas for scaling read operations

### 4. Redis with Bull
**Responsibility**: In-memory job queue, caching, session management
- Bull queue for job processing
- Idempotency tracking
- Session storage
- Rate limit counters
- Real-time metrics

### 5. Kafka
**Responsibility**: Event streaming, audit trails, inter-service communication
- Job state change events
- Printer status events
- Error and recovery events
- Health check results
- System metrics

### 6. Job Worker Consumers
**Responsibility**: Process jobs from queue and communicate with printers
- Consume jobs from Redis queue
- Implement retry logic with exponential backoff
- Handle circuit breaker pattern
- Communicate with printer APIs
- Update job status

### 7. Health Monitor Service
**Responsibility**: Periodic health checks and monitoring
- Poll printer status periodically
- Detect unhealthy printers
- Trigger recovery mechanisms
- Track health history

### 8. Next.js Frontend
**Responsibility**: User interface for print job management and monitoring
- Job submission interface
- Real-time status dashboard
- Printer management console
- Analytics and reporting
- Audit log viewer

### 9. Monitoring & Logging
**Responsibility**: System observability
- Structured logging (Winston, Pino)
- Metrics collection (Prometheus)
- Distributed tracing (Jaeger/OpenTelemetry)
- Alerting (Alertmanager, PagerDuty)

---

## Data Flow

### Print Job Submission Flow
```
1. Client → POST /api/jobs
   ├─ Validate request (schema, authentication)
   ├─ Check idempotency (idempotency-key header)
   ├─ Create job record in PostgreSQL
   ├─ Publish "JobCreated" event to Kafka
   ├─ Add job to Redis Bull queue
   └─ Return job ID and status (202 Accepted)

2. Job Worker Consumer ← Redis Bull
   ├─ Dequeue job
   ├─ Update job status → "PROCESSING"
   ├─ Check printer health
   ├─ Execute print job with circuit breaker
   ├─ Publish "JobProcessing" event
   ├─ On success:
   │  ├─ Update PostgreSQL
   │  ├─ Publish "JobCompleted" event
   │  └─ Record metrics
   └─ On failure (with retry):
      ├─ Implement exponential backoff
      ├─ Retry up to max attempts
      ├─ Update job status → "FAILED"
      ├─ Move to dead-letter queue
      └─ Publish "JobFailed" event

3. Health Monitor Service (Periodic)
   ├─ Query printer status every N seconds
   ├─ Update PostgreSQL health history
   ├─ Detect state changes
   ├─ Trigger recovery if needed
   └─ Publish "HealthCheckCompleted" event
```

---

## Self-Healing Mechanisms

### 1. Circuit Breaker Pattern
```
CLOSED (Normal) ───[Failures > Threshold]──→ OPEN (Failing)
   │                                             │
   │                                      [Timeout N]
   │                                             │
   │←─────────[Recovery Succeeded]────── HALF_OPEN (Testing)
   │
[Continue Normal Operation]
```

**Implementation**:
- Track failure count per printer
- Track last failure timestamp
- Configurable thresholds (default: 5 failures in 60 seconds)
- Exponential backoff for HALF_OPEN state
- Automatic state transition to OPEN
- Manual recovery triggers via API

### 2. Health Monitoring
```
Periodic Health Check (every 30 seconds)
   ├─ Ping printer API/TCP port
   ├─ Check paper/ink levels
   ├─ Check for error codes
   ├─ Measure response time
   └─ Record health metrics
        ↓
   [Status Change?]
        ├─ YES: Publish event, alert, update DB
        └─ NO: Continue monitoring
```

### 3. Automatic Job Retry
```
Job Execution
   ├─ Attempt 1: Execute → [Fail]
   ├─ Wait: 1 second
   ├─ Attempt 2: Execute → [Fail]
   ├─ Wait: 2 seconds
   ├─ Attempt 3: Execute → [Fail]
   ├─ Wait: 4 seconds
   ├─ Attempt 4: Execute → [Fail]
   ├─ Wait: 8 seconds
   ├─ Attempt 5: Execute → [Fail]
   └─ Move to DLQ (Dead Letter Queue)
      └─ Alert operator/admin
```

**Retry Strategy**:
- Exponential backoff: 2^(attempt-1) seconds
- Max 5 retry attempts (configurable)
- Only retry transient errors
- Non-transient errors fail immediately

### 4. Idempotent Processing
```
Job Submission with Idempotency Key
   ├─ Check Redis for existing execution
   ├─ If exists: Return cached result
   └─ If not: Process and cache result
        ↓
Job Processing
   ├─ Generate execution ID
   ├─ Check if already executed
   ├─ If yes: Return previous result
   └─ If no: Execute and record result
```

**Implementation**:
- Idempotency-Key header in API
- Redis cache with TTL (24 hours)
- Database record of processed jobs
- Unique constraint on idempotency key + printer

### 5. Dead Letter Queue (DLQ) Handling
```
Failed Job (after max retries)
   ├─ Move to DLQ table in PostgreSQL
   ├─ Store error details
   ├─ Create alert/ticket for operator
   ├─ Allow manual retry
   └─ Support diagnostic analysis
```

---

## Technology Stack

### Backend
- **Runtime**: Node.js 20+ LTS
- **Language**: TypeScript
- **API Framework**: Fastify 4.x
- **Database**: PostgreSQL 15+
- **Cache/Queue**: Redis 7.x with Bull
- **Event Stream**: Apache Kafka 3.x+
- **Logging**: Pino, Winston
- **Monitoring**: Prometheus, OpenTelemetry
- **Testing**: Jest, Supertest

### Frontend
- **Framework**: Next.js 14+
- **Language**: TypeScript
- **UI Library**: React 18+
- **Styling**: Tailwind CSS / MUI
- **State Management**: Redux Toolkit / Zustand
- **Real-time**: Socket.io
- **Testing**: Jest, React Testing Library

### Infrastructure
- **Container**: Docker
- **Orchestration**: Kubernetes (optional)
- **Cloud**: AWS / GCP / Azure
- **CI/CD**: GitHub Actions / GitLab CI
- **IaC**: Terraform / CloudFormation

### Printer Integration
- **Epson ET-2803**: Native REST API
- **Protocol**: HTTP/HTTPS
- **Authentication**: Basic Auth or API Key
- **Status Polling**: 30-second intervals (configurable)

---

## Disaster Recovery & High Availability

### RTO/RPO Targets
- **RTO (Recovery Time Objective)**: < 5 minutes
- **RPO (Recovery Point Objective)**: < 1 minute

### Backup Strategy
- PostgreSQL continuous archiving (WAL)
- Daily snapshots to cloud storage
- Cross-region replication setup

### Failover Mechanism
- Automatic DNS failover to standby region
- Redis Sentinel for failover
- Kafka broker redundancy (min. 3 brokers)

---

## Deployment Architecture

### Development Environment
- Docker Compose with all services
- Local PostgreSQL, Redis, Kafka
- Single Fastify instance

### Staging Environment
- Kubernetes cluster (3 nodes)
- PostgreSQL HA with replication
- Redis Sentinel (3 nodes)
- Kafka cluster (3 brokers)
- Load balancer with SSL

### Production Environment
- Kubernetes cluster (multi-region)
- PostgreSQL managed service (RDS/Cloud SQL)
- Redis cluster with Sentinel
- Kafka cluster (5+ brokers)
- CDN for frontend assets
- WAF and DDoS protection

---

## Security Considerations

1. **Authentication**: JWT tokens, API keys
2. **Authorization**: RBAC (Role-Based Access Control)
3. **Encryption**: TLS 1.3 for transport, AES-256 for data at rest
4. **API Security**: Rate limiting, input validation, CORS
5. **Database**: Encrypted backups, encrypted connections
6. **Secret Management**: Vault, AWS Secrets Manager
7. **Audit Logging**: All actions logged with user/timestamp
8. **Network**: VPC isolation, security groups, NACLs

---

## Performance Targets

- **Job Submission Latency**: < 100ms (p99)
- **Job Processing Time**: 5-30 seconds (varies by document size)
- **Queue Processing Rate**: 100+ jobs/minute per worker
- **Concurrent Printers**: 10-50 printers per cluster
- **System Availability**: 99.95% SLA
- **Database Query Time**: < 50ms (p95)

---

## Next Sections

This document continues with detailed specifications in separate sections:
- Database Schema (SCHEMA.md)
- API Specifications (API.md)
- Frontend Architecture (FRONTEND.md)
- Kafka Topics & Events (EVENTS.md)
- Deployment Guide (DEPLOYMENT.md)
- Implementation Checklist (IMPLEMENTATION.md)
