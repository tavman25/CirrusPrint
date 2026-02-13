# PostgreSQL Database Schema - Self-Healing Print Queue System

## Schema Overview

This document defines the complete PostgreSQL schema for the self-healing print queue system. All tables include:
- Timestamps for audit trails
- UUID primary keys for distributed systems
- Appropriate indexes for query optimization
- Foreign key constraints for referential integrity

---

## Tables

### 1. printers (Printer Registry)

```sql
CREATE TABLE printers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL UNIQUE,
  model VARCHAR(128) NOT NULL,
  manufacturer VARCHAR(128) NOT NULL,
  ip_address INET NOT NULL UNIQUE,
  port INTEGER NOT NULL DEFAULT 631,
  hostname VARCHAR(255),
  location VARCHAR(255),

  -- Authentication
  username VARCHAR(128),
  password_hash VARCHAR(255),
  api_key_hash VARCHAR(255),

  -- Configuration
  enabled BOOLEAN NOT NULL DEFAULT true,
  is_default BOOLEAN NOT NULL DEFAULT false,
  max_concurrent_jobs INTEGER NOT NULL DEFAULT 3,
  health_check_interval_seconds INTEGER NOT NULL DEFAULT 30,
  job_timeout_seconds INTEGER NOT NULL DEFAULT 300,
  max_retry_attempts INTEGER NOT NULL DEFAULT 5,

  -- Circuit Breaker Config
  circuit_breaker_threshold INTEGER NOT NULL DEFAULT 5,
  circuit_breaker_window_seconds INTEGER NOT NULL DEFAULT 60,
  circuit_breaker_half_open_timeout_seconds INTEGER NOT NULL DEFAULT 30,

  -- Metadata
  paper_size VARCHAR(50) DEFAULT 'A4',
  color_capable BOOLEAN NOT NULL DEFAULT true,
  duplex_capable BOOLEAN NOT NULL DEFAULT false,

  -- Status
  status VARCHAR(50) NOT NULL DEFAULT 'UNKNOWN',
  -- Values: UNKNOWN, ONLINE, OFFLINE, ERROR, MAINTENANCE, DISABLED

  last_health_check_at TIMESTAMP WITH TIME ZONE,
  last_health_check_success BOOLEAN,
  last_status_change_at TIMESTAMP WITH TIME ZONE,

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP WITH TIME ZONE,

  CONSTRAINT printer_valid_port CHECK (port BETWEEN 1 AND 65535),
  CONSTRAINT printer_positive_max_concurrent CHECK (max_concurrent_jobs > 0),
  CONSTRAINT printer_positive_timeout CHECK (job_timeout_seconds > 0)
);

CREATE INDEX idx_printers_ip_address ON printers(ip_address);
CREATE INDEX idx_printers_status ON printers(status);
CREATE INDEX idx_printers_enabled ON printers(enabled);
CREATE INDEX idx_printers_created_at ON printers(created_at);
```

### 2. print_jobs (Job Records)

```sql
CREATE TABLE print_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  printer_id UUID NOT NULL,

  -- Idempotency
  idempotency_key VARCHAR(255),

  -- Job Content
  document_name VARCHAR(255) NOT NULL,
  document_size_bytes BIGINT,
  document_hash VARCHAR(64), -- SHA-256 of document content

  -- Job Details
  job_type VARCHAR(50) NOT NULL DEFAULT 'DOCUMENT',
  -- Values: DOCUMENT, TEST_PAGE, SETTINGS, FIRMWARE_UPDATE

  copies INTEGER NOT NULL DEFAULT 1,
  color_mode VARCHAR(50) NOT NULL DEFAULT 'COLOR',
  -- Values: COLOR, GRAYSCALE, MONOCHROME

  paper_size VARCHAR(50) NOT NULL DEFAULT 'A4',
  orientation VARCHAR(20) NOT NULL DEFAULT 'PORTRAIT',
  -- Values: PORTRAIT, LANDSCAPE

  duplex BOOLEAN NOT NULL DEFAULT false,

  -- Status Tracking
  status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
  -- Values: PENDING, QUEUED, PROCESSING, PAUSED, COMPLETED, FAILED, CANCELLED

  priority INTEGER NOT NULL DEFAULT 5 CHECK (priority BETWEEN 1 AND 10),

  -- Retry Information
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_retry_attempts INTEGER NOT NULL DEFAULT 5,
  last_error_message TEXT,
  last_error_code VARCHAR(50),
  last_error_at TIMESTAMP WITH TIME ZONE,

  -- Processing Information
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE,
  estimated_duration_seconds INTEGER,
  actual_duration_seconds INTEGER,

  -- User & Audit
  submitted_by UUID,
  submitted_from_ip INET,
  user_agent TEXT,

  -- Metadata
  metadata JSONB DEFAULT '{}',
  tags TEXT[], -- Array for quick filtering

  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE RESTRICT,
  CONSTRAINT job_valid_copies CHECK (copies > 0),
  CONSTRAINT job_valid_priority CHECK (priority BETWEEN 1 AND 10)
);

CREATE INDEX idx_print_jobs_printer_id ON print_jobs(printer_id);
CREATE INDEX idx_print_jobs_status ON print_jobs(status);
CREATE INDEX idx_print_jobs_priority ON print_jobs(priority DESC);
CREATE INDEX idx_print_jobs_created_at ON print_jobs(created_at DESC);
CREATE INDEX idx_print_jobs_idempotency_key ON print_jobs(idempotency_key);
CREATE INDEX idx_print_jobs_submitted_by ON print_jobs(submitted_by);
CREATE INDEX idx_print_jobs_tags ON print_jobs USING GIN(tags);
CREATE INDEX idx_print_jobs_printer_status ON print_jobs(printer_id, status);
CREATE INDEX idx_print_jobs_completed_at ON print_jobs(completed_at) WHERE completed_at IS NOT NULL;
CREATE UNIQUE INDEX idx_print_jobs_idempotency_unique
  ON print_jobs(printer_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
```

### 3. job_history (Job State Changes)

```sql
CREATE TABLE job_history (
  id BIGSERIAL PRIMARY KEY,
  job_id UUID NOT NULL,
  printer_id UUID NOT NULL,

  old_status VARCHAR(50),
  new_status VARCHAR(50) NOT NULL,

  event_type VARCHAR(100) NOT NULL,
  -- Values: CREATED, QUEUED, PROCESSING, COMPLETED, FAILED, CANCELLED,
  --         PAUSED, RESUMED, RETRY_ATTEMPT

  details JSONB DEFAULT '{}',
  error_message TEXT,

  created_by VARCHAR(255), -- System component or user
  timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (job_id) REFERENCES print_jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE RESTRICT
);

CREATE INDEX idx_job_history_job_id ON job_history(job_id);
CREATE INDEX idx_job_history_printer_id ON job_history(printer_id);
CREATE INDEX idx_job_history_event_type ON job_history(event_type);
CREATE INDEX idx_job_history_timestamp ON job_history(timestamp DESC);
```

### 4. health_checks (Printer Health History)

```sql
CREATE TABLE health_checks (
  id BIGSERIAL PRIMARY KEY,
  printer_id UUID NOT NULL,

  check_type VARCHAR(50) NOT NULL,
  -- Values: PING, STATUS_QUERY, PAPER_LEVEL, INK_LEVEL, ERROR_CODE, RESPONSE_TIME

  status VARCHAR(50) NOT NULL,
  -- Values: HEALTHY, DEGRADED, UNHEALTHY, UNKNOWN

  response_time_ms INTEGER,

  -- Health Indicators
  is_online BOOLEAN,
  paper_level_percent INTEGER CHECK (paper_level_percent BETWEEN 0 AND 100),
  ink_level_percent INTEGER CHECK (ink_level_percent BETWEEN 0 AND 100),
  error_code VARCHAR(50),
  error_description TEXT,

  -- Job Statistics
  current_queue_size INTEGER,
  active_jobs INTEGER,

  raw_response JSONB DEFAULT '{}',

  timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE CASCADE
);

CREATE INDEX idx_health_checks_printer_id ON health_checks(printer_id);
CREATE INDEX idx_health_checks_status ON health_checks(status);
CREATE INDEX idx_health_checks_timestamp ON health_checks(timestamp DESC);
CREATE INDEX idx_health_checks_printer_timestamp ON health_checks(printer_id, timestamp DESC);
```

### 5. failed_jobs (Dead Letter Queue)

```sql
CREATE TABLE failed_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE,
  printer_id UUID NOT NULL,

  failure_reason VARCHAR(500) NOT NULL,
  failure_category VARCHAR(100) NOT NULL,
  -- Values: NETWORK_ERROR, TIMEOUT, AUTH_ERROR, PRINTER_ERROR,
  --         INVALID_CONFIG, UNKNOWN_ERROR, MAX_RETRIES_EXCEEDED

  error_stack_trace TEXT,
  last_error_details JSONB DEFAULT '{}',

  attempt_count INTEGER NOT NULL,
  max_retry_attempts INTEGER NOT NULL,

  -- Manual Intervention
  manual_retry_count INTEGER NOT NULL DEFAULT 0,
  last_manual_retry_at TIMESTAMP WITH TIME ZONE,
  manual_retry_by UUID,

  notes TEXT,
  resolved BOOLEAN NOT NULL DEFAULT false,
  resolved_at TIMESTAMP WITH TIME ZONE,
  resolved_by UUID,

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (job_id) REFERENCES print_jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE RESTRICT
);

CREATE INDEX idx_failed_jobs_printer_id ON failed_jobs(printer_id);
CREATE INDEX idx_failed_jobs_resolved ON failed_jobs(resolved);
CREATE INDEX idx_failed_jobs_created_at ON failed_jobs(created_at DESC);
CREATE INDEX idx_failed_jobs_failure_category ON failed_jobs(failure_category);
```

### 6. circuit_breaker_state (Circuit Breaker Status)

```sql
CREATE TABLE circuit_breaker_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  printer_id UUID NOT NULL UNIQUE,

  state VARCHAR(50) NOT NULL DEFAULT 'CLOSED',
  -- Values: CLOSED (normal), OPEN (failing), HALF_OPEN (testing recovery)

  failure_count INTEGER NOT NULL DEFAULT 0,
  last_failure_at TIMESTAMP WITH TIME ZONE,
  first_failure_in_window TIMESTAMP WITH TIME ZONE,

  last_state_change_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  success_count_in_half_open INTEGER NOT NULL DEFAULT 0,

  config_threshold INTEGER NOT NULL DEFAULT 5,
  config_window_seconds INTEGER NOT NULL DEFAULT 60,
  config_half_open_timeout_seconds INTEGER NOT NULL DEFAULT 30,

  metadata JSONB DEFAULT '{}',

  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE CASCADE
);

CREATE INDEX idx_circuit_breaker_state_printer_id ON circuit_breaker_state(printer_id);
CREATE INDEX idx_circuit_breaker_state_state ON circuit_breaker_state(state);
```

### 7. api_keys (API Authentication)

```sql
CREATE TABLE api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  name VARCHAR(255) NOT NULL,
  key_hash VARCHAR(255) NOT NULL UNIQUE,
  key_prefix VARCHAR(10), -- First 10 chars for display

  user_id UUID,

  scopes TEXT[] NOT NULL DEFAULT '{"api:read"}',
  -- Common scopes: api:read, api:write, jobs:submit, jobs:cancel,
  --                printers:manage, admin, audit:read

  is_active BOOLEAN NOT NULL DEFAULT true,

  last_used_at TIMESTAMP WITH TIME ZONE,
  last_used_from_ip INET,

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITH TIME ZONE,

  CONSTRAINT api_key_has_expiration CHECK (expires_at IS NULL OR expires_at > created_at)
);

CREATE INDEX idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX idx_api_keys_is_active ON api_keys(is_active);
CREATE INDEX idx_api_keys_created_at ON api_keys(created_at DESC);
```

### 8. audit_logs (System Audit Trail)

```sql
CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,

  user_id UUID,
  api_key_id UUID,

  action VARCHAR(100) NOT NULL,
  -- Values: JOB_CREATED, JOB_CANCELLED, PRINTER_REGISTERED,
  --         PRINTER_UPDATED, CONFIG_CHANGED, USER_LOGIN, etc.

  resource_type VARCHAR(50) NOT NULL,
  -- Values: JOB, PRINTER, CONFIGURATION, SYSTEM, USER, API_KEY

  resource_id VARCHAR(255),

  changes JSONB, -- Before/after values for updates

  source_ip INET,
  user_agent TEXT,

  success BOOLEAN NOT NULL DEFAULT true,
  error_message TEXT,

  timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE SET NULL
);

CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_action ON audit_logs(action);
CREATE INDEX idx_audit_logs_resource_type ON audit_logs(resource_type);
CREATE INDEX idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX idx_audit_logs_user_timestamp ON audit_logs(user_id, timestamp DESC);
```

### 9. users (User Management)

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  email VARCHAR(255) NOT NULL UNIQUE,
  username VARCHAR(128) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,

  full_name VARCHAR(255),
  avatar_url VARCHAR(255),

  role VARCHAR(50) NOT NULL DEFAULT 'USER',
  -- Values: ADMIN, OPERATOR, USER, VIEWER

  is_active BOOLEAN NOT NULL DEFAULT true,
  email_verified BOOLEAN NOT NULL DEFAULT false,

  last_login_at TIMESTAMP WITH TIME ZONE,
  last_login_ip INET,

  mfa_enabled BOOLEAN NOT NULL DEFAULT false,
  mfa_verified BOOLEAN NOT NULL DEFAULT false,

  preferences JSONB DEFAULT '{"theme":"light","notifications":true}',

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_is_active ON users(is_active);
CREATE INDEX idx_users_role ON users(role);
```

### 10. system_config (Configuration Storage)

```sql
CREATE TABLE system_config (
  id SERIAL PRIMARY KEY,

  key VARCHAR(255) NOT NULL UNIQUE,
  value TEXT NOT NULL,
  value_type VARCHAR(50) NOT NULL,
  -- Values: STRING, INTEGER, BOOLEAN, JSON

  description TEXT,
  is_secret BOOLEAN NOT NULL DEFAULT false,

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX idx_system_config_key ON system_config(key);
```

### 11. metrics (Performance Metrics)

```sql
CREATE TABLE metrics (
  id BIGSERIAL PRIMARY KEY,

  metric_type VARCHAR(100) NOT NULL,
  -- Values: JOB_PROCESSING_TIME, PRINTER_RESPONSE_TIME, QUEUE_SIZE,
  --         CIRCUIT_BREAKER_TRIPS, ERROR_RATE, API_RESPONSE_TIME

  printer_id UUID,

  value NUMERIC(10, 2) NOT NULL,
  unit VARCHAR(50),

  tags JSONB DEFAULT '{}',

  timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE SET NULL
);

CREATE INDEX idx_metrics_metric_type ON metrics(metric_type);
CREATE INDEX idx_metrics_printer_id ON metrics(printer_id);
CREATE INDEX idx_metrics_timestamp ON metrics(timestamp DESC);
CREATE INDEX idx_metrics_type_timestamp ON metrics(metric_type, timestamp DESC);
```

### 12. idempotency_cache (Idempotency Key Cache)

```sql
CREATE TABLE idempotency_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  idempotency_key VARCHAR(255) NOT NULL UNIQUE,
  printer_id UUID NOT NULL,

  request_hash VARCHAR(64), -- Hash of request body
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,

  FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE CASCADE,
  CONSTRAINT idempotency_cache_expires_after_created
    CHECK (expires_at > created_at)
);

CREATE INDEX idx_idempotency_cache_idempotency_key ON idempotency_cache(idempotency_key);
CREATE INDEX idx_idempotency_cache_printer_id ON idempotency_cache(printer_id);
CREATE INDEX idx_idempotency_cache_expires_at ON idempotency_cache(expires_at);
```

---

## Materialized Views for Performance

### 1. Printer Status Summary View

```sql
CREATE MATERIALIZED VIEW printer_status_summary AS
SELECT
  p.id,
  p.name,
  p.status,
  COUNT(pj.id) FILTER (WHERE pj.status = 'PROCESSING') as active_jobs,
  COUNT(pj.id) FILTER (WHERE pj.status = 'PENDING' OR pj.status = 'QUEUED') as queued_jobs,
  COUNT(pj.id) FILTER (WHERE pj.status = 'COMPLETED') as completed_jobs_today,
  COUNT(pj.id) FILTER (WHERE pj.status = 'FAILED') as failed_jobs_today,
  ROUND((COUNT(pj.id) FILTER (WHERE pj.status = 'COMPLETED'))::NUMERIC /
        NULLIF(COUNT(pj.id), 0) * 100, 2) as success_rate,
  AVG(EXTRACT(EPOCH FROM (pj.completed_at - pj.started_at)))
    FILTER (WHERE pj.completed_at IS NOT NULL) as avg_processing_seconds,
  p.last_health_check_at,
  p.last_health_check_success
FROM printers p
LEFT JOIN print_jobs pj ON p.id = pj.printer_id
  AND pj.created_at >= CURRENT_DATE
GROUP BY p.id, p.name, p.status, p.last_health_check_at, p.last_health_check_success;

CREATE INDEX idx_printer_status_summary_status
  ON printer_status_summary(status);
```

### 2. Job Queue Metrics View

```sql
CREATE MATERIALIZED VIEW job_queue_metrics AS
SELECT
  p.id as printer_id,
  p.name as printer_name,
  COUNT(pj.id) FILTER (WHERE pj.status IN ('PENDING', 'QUEUED')) as pending_count,
  COUNT(pj.id) FILTER (WHERE pj.status = 'PROCESSING') as processing_count,
  COUNT(pj.id) FILTER (WHERE pj.status = 'FAILED') as failed_count,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY (pj.completed_at - pj.started_at))
    FILTER (WHERE pj.completed_at IS NOT NULL) as median_processing_time,
  MAX(pj.created_at) as last_job_time
FROM printers p
LEFT JOIN print_jobs pj ON p.id = pj.printer_id
GROUP BY p.id, p.name;

CREATE INDEX idx_job_queue_metrics_printer_id
  ON job_queue_metrics(printer_id);
```

---

## Migration Scripts

### Initial Setup

```sql
-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Set up JSON schema validation (optional, for stricter validation)
CREATE SCHEMA IF NOT EXISTS data_validation;
```

### Refresh Materialized Views

```sql
REFRESH MATERIALIZED VIEW CONCURRENTLY printer_status_summary;
REFRESH MATERIALIZED VIEW CONCURRENTLY job_queue_metrics;
```

---

## Partitioning Strategy (for Production at Scale)

### Partition print_jobs by date

```sql
-- Create partitioned table (PostgreSQL 10+)
CREATE TABLE print_jobs_partitioned (
  -- Same schema as print_jobs
) PARTITION BY RANGE (created_at);

-- Create monthly partitions
CREATE TABLE print_jobs_2024_01 PARTITION OF print_jobs_partitioned
  FOR VALUES FROM ('2024-01-01') TO ('2024-02-01');

-- Drop old table and rename
-- ALTER TABLE print_jobs RENAME TO print_jobs_legacy;
-- ALTER TABLE print_jobs_partitioned RENAME TO print_jobs;
```

### Partition health_checks by date

```sql
CREATE TABLE health_checks_partitioned (
  -- Same schema as health_checks
) PARTITION BY RANGE (timestamp);

-- Create weekly partitions for more granular management
```

---

## Backup & Recovery Strategy

```sql
-- Point-in-time recovery backup command (pg_dump)
-- pg_dump -Fc --verbose --file="/backups/selfhealing_print_$(date +%Y%m%d_%H%M%S).dump" selfhealing_print

-- Restore from backup
-- pg_restore --verbose --clean --if-exists --create --dbname=postgres "/backups/selfhealing_print_20240101_000000.dump"

-- Enable continuous archiving in postgresql.conf
-- wal_level = replica
-- archive_mode = on
-- archive_command = 'cp %p /path/to/wal_archive/%f'
-- archive_timeout = 300
```

---

## Performance Optimization Notes

1. **Regular VACUUM & ANALYZE**: Run maintenance weekly
   ```sql
   VACUUM ANALYZE;
   ```

2. **Index Monitoring**: Monitor unused indexes
   ```sql
   SELECT * FROM pg_stat_user_indexes WHERE idx_scan = 0;
   ```

3. **Query Performance**: Use EXPLAIN ANALYZE for slow queries
   ```sql
   EXPLAIN ANALYZE SELECT ...;
   ```

4. **Connection Pooling**: Use PgBouncer for connection management
   - Default: 100 connections per database
   - Reserve 5% for superuser

5. **Statistics**: Keep table statistics up to date
   ```sql
   ANALYZE printers;
   ANALYZE print_jobs;
   ```

---

## Security Considerations

1. **Row Level Security**: Implement for multi-tenant scenarios
   ```sql
   ALTER TABLE print_jobs ENABLE ROW LEVEL SECURITY;
   CREATE POLICY user_access_jobs ON print_jobs
     USING (submitted_by = current_user_id());
   ```

2. **Encrypted Columns**: Use pgcrypto for sensitive data
   ```sql
   -- Passwords stored as: pgp_sym_encrypt(password, 'secret_key')
   ```

3. **Audit Triggers**: Automatically log all changes
   ```sql
   CREATE TRIGGER audit_printers_changes
     AFTER INSERT OR UPDATE OR DELETE ON printers
     FOR EACH ROW EXECUTE FUNCTION log_audit();
   ```

4. **Column Encryption**: Encrypt API keys and passwords at rest

---

## Data Retention Policy

- Print jobs: Keep for 90 days (archive after)
- Job history: Keep for 180 days
- Health checks: Keep for 7 days (aggregate to metrics)
- Audit logs: Keep for 1 year
- Failed jobs: Keep for 30 days after resolution
- API keys: Until revoked or expired

---

## Related Documents

- ARCHITECTURE.md - System architecture overview
- API.md - API endpoint specifications
- EVENTS.md - Kafka events and topic design
- FRONTEND.md - Frontend architecture
- DEPLOYMENT.md - Deployment guide
