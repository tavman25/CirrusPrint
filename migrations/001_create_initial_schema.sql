-- Migration: 001_create_initial_schema
-- Created: 2026-02-13
-- Description: Create initial database schema for print spooler system

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(255) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL CHECK (role IN ('admin', 'operator', 'viewer')),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Printers table
CREATE TABLE IF NOT EXISTS printers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  model VARCHAR(255) NOT NULL,
  ip_address INET UNIQUE NOT NULL,
  location VARCHAR(255),
  status VARCHAR(50) DEFAULT 'OFFLINE' CHECK (status IN ('ONLINE', 'OFFLINE', 'ERROR', 'OUT_OF_SERVICE')),
  circuit_breaker_state VARCHAR(50) DEFAULT 'CLOSED' CHECK (circuit_breaker_state IN ('CLOSED', 'OPEN', 'HALF_OPEN')),
  success_count INTEGER DEFAULT 0,
  failure_count INTEGER DEFAULT 0,
  last_health_check TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Print jobs table
CREATE TABLE IF NOT EXISTS print_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  printer_id UUID NOT NULL REFERENCES printers(id) ON DELETE RESTRICT,
  document_id VARCHAR(255) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  status VARCHAR(50) DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'RETRYING')),
  priority INTEGER DEFAULT 5 CHECK (priority >= 1 AND priority <= 10),
  attempt_count INTEGER DEFAULT 0,
  failure_reason TEXT,
  idempotency_key VARCHAR(255) UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  started_at TIMESTAMP,
  completed_at TIMESTAMP
);

-- Job history table (audit trail)
CREATE TABLE IF NOT EXISTS job_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES print_jobs(id) ON DELETE CASCADE,
  printer_id UUID REFERENCES printers(id) ON DELETE SET NULL,
  old_status VARCHAR(50),
  new_status VARCHAR(50) NOT NULL,
  details JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Health checks table
CREATE TABLE IF NOT EXISTS health_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  printer_id UUID NOT NULL REFERENCES printers(id) ON DELETE CASCADE,
  status VARCHAR(50) NOT NULL,
  is_alive BOOLEAN NOT NULL,
  is_ready BOOLEAN NOT NULL,
  response_time_ms INTEGER,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Failed jobs (Dead Letter Queue)
CREATE TABLE IF NOT EXISTS failed_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES print_jobs(id) ON DELETE CASCADE,
  printer_id UUID REFERENCES printers(id) ON DELETE SET NULL,
  failure_reason TEXT NOT NULL,
  failure_details JSONB,
  resolved_at TIMESTAMP,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Circuit breaker state table
CREATE TABLE IF NOT EXISTS circuit_breaker_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  printer_id UUID NOT NULL UNIQUE REFERENCES printers(id) ON DELETE CASCADE,
  state VARCHAR(50) NOT NULL CHECK (state IN ('CLOSED', 'OPEN', 'HALF_OPEN')),
  failure_count INTEGER DEFAULT 0,
  success_count INTEGER DEFAULT 0,
  last_failure_time TIMESTAMP,
  state_changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- API keys table
CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255),
  is_active BOOLEAN DEFAULT true,
  last_used_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP
);

-- Audit logs table
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(255) NOT NULL,
  resource_type VARCHAR(100) NOT NULL,
  resource_id VARCHAR(255),
  changes JSONB,
  ip_address INET,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- System configuration table
CREATE TABLE IF NOT EXISTS system_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(255) UNIQUE NOT NULL,
  value TEXT NOT NULL,
  description TEXT,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Metrics table
CREATE TABLE IF NOT EXISTS metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_type VARCHAR(100) NOT NULL,
  printer_id UUID REFERENCES printers(id) ON DELETE CASCADE,
  value NUMERIC NOT NULL,
  unit VARCHAR(50),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Idempotency cache table
CREATE TABLE IF NOT EXISTS idempotency_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key VARCHAR(255) UNIQUE NOT NULL,
  response_code INTEGER,
  response_body JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP
);

-- Indexes for performance
CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_printers_ip_address ON printers(ip_address);
CREATE INDEX idx_printers_status ON printers(status);
CREATE INDEX idx_printers_circuit_breaker_state ON printers(circuit_breaker_state);
CREATE INDEX idx_print_jobs_user_id ON print_jobs(user_id);
CREATE INDEX idx_print_jobs_printer_id ON print_jobs(printer_id);
CREATE INDEX idx_print_jobs_status ON print_jobs(status);
CREATE INDEX idx_print_jobs_created_at ON print_jobs(created_at);
CREATE INDEX idx_print_jobs_idempotency_key ON print_jobs(idempotency_key);
CREATE INDEX idx_job_history_job_id ON job_history(job_id);
CREATE INDEX idx_job_history_created_at ON job_history(created_at);
CREATE INDEX idx_health_checks_printer_id ON health_checks(printer_id);
CREATE INDEX idx_health_checks_created_at ON health_checks(created_at);
CREATE INDEX idx_failed_jobs_job_id ON failed_jobs(job_id);
CREATE INDEX idx_failed_jobs_resolved_at ON failed_jobs(resolved_at);
CREATE INDEX idx_circuit_breaker_state_printer_id ON circuit_breaker_state(printer_id);
CREATE INDEX idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX idx_api_keys_active ON api_keys(is_active);
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX idx_system_config_key ON system_config(key);
CREATE INDEX idx_metrics_printer_id ON metrics(printer_id);
CREATE INDEX idx_metrics_type ON metrics(metric_type);
CREATE INDEX idx_metrics_created_at ON metrics(created_at);
CREATE INDEX idx_idempotency_cache_key ON idempotency_cache(idempotency_key);

-- Materialized view for job statistics
CREATE MATERIALIZED VIEW job_stats AS
SELECT
  p.id as printer_id,
  p.name as printer_name,
  COUNT(*) as total_jobs,
  COUNT(CASE WHEN pj.status = 'COMPLETED' THEN 1 END) as completed_jobs,
  COUNT(CASE WHEN pj.status = 'FAILED' THEN 1 END) as failed_jobs,
  COUNT(CASE WHEN pj.status = 'QUEUED' THEN 1 END) as queued_jobs,
  AVG(EXTRACT(EPOCH FROM (pj.completed_at - pj.started_at))) as avg_job_time_seconds
FROM printers p
LEFT JOIN print_jobs pj ON p.id = pj.printer_id
GROUP BY p.id, p.name;

CREATE INDEX idx_job_stats_printer_id ON job_stats(printer_id);

-- Materialized view for printer health
CREATE MATERIALIZED VIEW printer_health AS
SELECT
  p.id as printer_id,
  p.name as printer_name,
  p.status,
  p.circuit_breaker_state,
  COUNT(CASE WHEN hc.is_alive THEN 1 END)::FLOAT / NULLIF(COUNT(*), 0) * 100 as uptime_percentage,
  MAX(hc.created_at) as last_health_check,
  AVG(hc.response_time_ms) as avg_response_time_ms
FROM printers p
LEFT JOIN health_checks hc ON p.id = hc.printer_id
  AND hc.created_at > NOW() - INTERVAL '24 hours'
GROUP BY p.id, p.name, p.status, p.circuit_breaker_state;

CREATE INDEX idx_printer_health_printer_id ON printer_health(printer_id);
