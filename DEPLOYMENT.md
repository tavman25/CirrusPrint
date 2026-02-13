# Deployment Guide & Infrastructure Configuration

## Overview

This guide provides comprehensive deployment strategies for the self-healing print queue system across different environments (development, staging, production).

---

## Environment Setup

### Development Environment

#### Local Setup with Docker Compose

```yaml
# docker-compose.yml
version: '3.9'

services:
  postgres:
    image: postgres:15-alpine
    container_name: selfprint-db
    environment:
      POSTGRES_DB: selfhealing_print
      POSTGRES_USER: dev_user
      POSTGRES_PASSWORD: dev_password
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./init-db.sql:/docker-entrypoint-initdb.d/init.sql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U dev_user -d selfhealing_print"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: selfprint-redis
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  kafka:
    image: confluentinc/cp-kafka:7.5.0
    container_name: selfprint-kafka
    depends_on:
      - zookeeper
    environment:
      KAFKA_BROKER_ID: 1
      KAFKA_ZOOKEEPER_CONNECT: zookeeper:2181
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:29092,PLAINTEXT_HOST://localhost:9092
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT
      KAFKA_INTER_BROKER_LISTENER_NAME: PLAINTEXT
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_AUTO_CREATE_TOPICS_ENABLE: 'false'
    ports:
      - "9092:9092"
    volumes:
      - kafka_data:/var/lib/kafka/data
    healthcheck:
      test: ["CMD", "kafka-broker-api-versions.sh", "--bootstrap-server=localhost:9092"]
      interval: 10s
      timeout: 5s
      retries: 5

  zookeeper:
    image: confluentinc/cp-zookeeper:7.5.0
    container_name: selfprint-zookeeper
    environment:
      ZOOKEEPER_CLIENT_PORT: 2181
      ZOOKEEPER_TICK_TIME: 2000
    ports:
      - "2181:2181"
    volumes:
      - zookeeper_data:/var/lib/zookeeper/data

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile.dev
    container_name: selfprint-api
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
      kafka:
        condition: service_healthy
    environment:
      NODE_ENV: development
      DATABASE_URL: postgresql://dev_user:dev_password@postgres:5432/selfhealing_print
      REDIS_URL: redis://redis:6379
      KAFKA_BROKERS: kafka:29092
      JWT_SECRET: dev_secret_change_in_production
      LOG_LEVEL: debug
    ports:
      - "3000:3000"
    volumes:
      - ./backend:/app
      - /app/node_modules
    command: npm run dev
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 10s
      timeout: 5s
      retries: 5

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile.dev
    container_name: selfprint-dashboard
    depends_on:
      - backend
    environment:
      NEXT_PUBLIC_API_URL: http://localhost:3000/api
    ports:
      - "3001:3000"
    volumes:
      - ./frontend:/app
      - /app/node_modules
    command: npm run dev

  # Optional: Kafka UI for development
  kafka-ui:
    image: provectuslabs/kafka-ui:latest
    container_name: selfprint-kafka-ui
    depends_on:
      - kafka
    ports:
      - "8080:8080"
    environment:
      KAFKA_CLUSTERS_0_NAME: local
      KAFKA_CLUSTERS_0_BOOTSTRAPSERVERS: kafka:29092

volumes:
  postgres_data:
  redis_data:
  kafka_data:
  zookeeper_data:
```

#### Initial Database Setup

```sql
-- init-db.sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Run all migration files in order
-- Schema will be created by application on startup or via Flyway/Liquibase
```

#### Running Development Environment

```bash
# Clone repository
git clone <repo-url>
cd SelfHealingPrint

# Install dependencies
npm install

# Start all services
docker-compose up -d

# Check logs
docker-compose logs -f backend

# Stop services
docker-compose down

# Clean up volumes
docker-compose down -v
```

---

### Staging Environment

#### Infrastructure Setup (AWS)

```yaml
# terraform/staging/main.tf
terraform {
  required_version = ">= 1.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  backend "s3" {
    bucket         = "selfprint-terraform-state"
    key            = "staging/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "terraform-locks"
  }
}

provider "aws" {
  region = var.aws_region
}

# VPC Configuration
resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = "selfprint-staging-vpc"
  }
}

# Public Subnets
resource "aws_subnet" "public" {
  count             = 2
  vpc_id            = aws_vpc.main.id
  cidr_block        = var.public_subnets[count.index]
  availability_zone = data.aws_availability_zones.available.names[count.index]

  tags = {
    Name = "selfprint-public-${count.index + 1}"
  }
}

# Private Subnets
resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.main.id
  cidr_block        = var.private_subnets[count.index]
  availability_zone = data.aws_availability_zones.available.names[count.index]

  tags = {
    Name = "selfprint-private-${count.index + 1}"
  }
}

# RDS PostgreSQL Instance
resource "aws_db_instance" "main" {
  allocated_storage      = 100
  storage_type           = "gp3"
  engine                 = "postgres"
  engine_version         = "15.3"
  instance_class         = "db.t4g.medium"
  db_name                = "selfhealing_print"
  username               = var.db_username
  password               = var.db_password
  vpc_security_group_ids = [aws_security_group.rds.id]
  db_subnet_group_name   = aws_db_subnet_group.main.name

  # High Availability
  multi_az               = true
  publicly_accessible    = false
  skip_final_snapshot    = false
  final_snapshot_identifier = "selfprint-staging-final-snapshot-${formatdate("YYYY-MM-DD", timestamp())}"

  # Backup & Recovery
  backup_retention_period = 30
  backup_window           = "03:00-04:00"
  maintenance_window      = "mon:04:00-mon:05:00"

  # Enhanced Monitoring
  enabled_cloudwatch_logs_exports = ["postgresql"]
  monitoring_interval             = 60
  monitoring_role_arn             = aws_iam_role.rds_monitoring.arn

  # Encryption
  storage_encrypted = true
  kms_key_id        = aws_kms_key.rds.arn

  tags = {
    Name = "selfprint-staging-db"
  }
}

# ElastiCache Redis Cluster
resource "aws_elasticache_cluster" "redis" {
  cluster_id           = "selfprint-staging-redis"
  engine               = "redis"
  node_type            = "cache.t4g.medium"
  num_cache_nodes      = 1
  parameter_group_name = aws_elasticache_parameter_group.redis.name
  engine_version       = "7.0"
  port                 = 6379
  subnet_group_name    = aws_elasticache_subnet_group.main.name
  security_group_ids   = [aws_security_group.redis.id]

  # High Availability with Multi-AZ
  automatic_failover_enabled = true

  # Encryption
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = random_password.redis_auth_token.result

  tags = {
    Name = "selfprint-staging-redis"
  }
}

# MSK Kafka Cluster
resource "aws_msk_cluster" "main" {
  cluster_name           = "selfprint-staging"
  kafka_version          = "3.5.1"
  number_of_broker_nodes = 3

  broker_node_group_info {
    instance_type   = "kafka.t3.small"
    ebs_volume_size = 100
    security_groups = [aws_security_group.kafka.id]
    subnet_ids      = aws_subnet.private[*].id
  }

  encryption_info {
    encryption_in_transit {
      client_broker = "TLS"
      in_cluster    = true
    }
    encryption_at_rest {
      data_volume_kms_key_id = aws_kms_key.kafka.arn
    }
  }

  logging_info {
    broker_logs {
      cloudwatch_logs {
        enabled   = true
        log_group = aws_cloudwatch_log_group.kafka.name
      }
    }
  }

  tags = {
    Name = "selfprint-staging-kafka"
  }
}

# ECS Cluster
resource "aws_ecs_cluster" "main" {
  name = "selfprint-staging"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = {
    Name = "selfprint-staging-cluster"
  }
}

# Load Balancer
resource "aws_lb" "main" {
  name               = "selfprint-staging-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.public[*].id

  enable_deletion_protection = false

  tags = {
    Name = "selfprint-staging-alb"
  }
}

# Target Group
resource "aws_lb_target_group" "main" {
  name        = "selfprint-staging-tg"
  port        = 3000
  protocol    = "HTTP"
  vpc_id      = aws_vpc.main.id
  target_type = "ip"

  health_check {
    healthy_threshold   = 2
    unhealthy_threshold = 2
    timeout             = 3
    interval            = 30
    path                = "/health"
    matcher             = "200"
  }

  tags = {
    Name = "selfprint-staging-tg"
  }
}

# listener
resource "aws_lb_listener" "main" {
  load_balancer_arn = aws_lb.main.arn
  port              = "80"
  protocol          = "HTTP"

  # Redirect HTTP to HTTPS in production
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.main.arn
  }
}
```

#### Kubernetes Deployment (Staging)

```yaml
# k8s/staging/namespace.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: selfprint-staging

---
# k8s/staging/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
  namespace: selfprint-staging
data:
  NODE_ENV: "staging"
  LOG_LEVEL: "info"
  NEXT_PUBLIC_API_URL: "https://staging-api.printqueue.example.com/api"

---
# k8s/staging/secret.yaml
apiVersion: v1
kind: Secret
metadata:
  name: app-secrets
  namespace: selfprint-staging
type: Opaque
stringData:
  DATABASE_URL: "postgresql://user:password@postgres-service:5432/selfhealing_print"
  REDIS_URL: "redis://redis-service:6379"
  KAFKA_BROKERS: "kafka-service:9092"
  JWT_SECRET: "your-secret-key-here"

---
# k8s/staging/backend-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: selfprint-backend
  namespace: selfprint-staging
spec:
  replicas: 2
  selector:
    matchLabels:
      app: selfprint-backend
  template:
    metadata:
      labels:
        app: selfprint-backend
    spec:
      containers:
      - name: backend
        image: selfprint-backend:1.0.0
        ports:
        - containerPort: 3000
        envFrom:
        - configMapRef:
            name: app-config
        - secretRef:
            name: app-secrets
        resources:
          requests:
            memory: "512Mi"
            cpu: "500m"
          limits:
            memory: "1Gi"
            cpu: "1000m"
        livenessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5

---
# k8s/staging/backend-service.yaml
apiVersion: v1
kind: Service
metadata:
  name: selfprint-backend-service
  namespace: selfprint-staging
spec:
  type: ClusterIP
  ports:
  - port: 3000
    targetPort: 3000
  selector:
    app: selfprint-backend

---
# k8s/staging/frontend-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: selfprint-frontend
  namespace: selfprint-staging
spec:
  replicas: 2
  selector:
    matchLabels:
      app: selfprint-frontend
  template:
    metadata:
      labels:
        app: selfprint-frontend
    spec:
      containers:
      - name: frontend
        image: selfprint-frontend:1.0.0
        ports:
        - containerPort: 3000
        envFrom:
        - configMapRef:
            name: app-config
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5

---
# k8s/staging/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: selfprint-ingress
  namespace: selfprint-staging
  annotations:
    cert-manager.io/cluster-issuer: "letsencrypt-staging"
    nginx.ingress.kubernetes.io/rate-limit: "100"
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - staging-api.printqueue.example.com
    - staging.printqueue.example.com
    secretName: selfprint-tls-cert
  rules:
  - host: staging-api.printqueue.example.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: selfprint-backend-service
            port:
              number: 3000
  - host: staging.printqueue.example.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: selfprint-frontend-service
            port:
              number: 3000
```

---

### Production Environment

#### Production Database Configuration

```sql
-- Primary Database (us-east-1)
-- Configuration for high availability, backup, and disaster recovery

-- Enable WAL archiving for point-in-time recovery
ALTER SYSTEM SET wal_level = replica;
ALTER SYSTEM SET max_wal_senders = 5;
ALTER SYSTEM SET wal_keep_size = '1GB';
ALTER SYSTEM SET archive_mode = on;
ALTER SYSTEM SET archive_command = 'aws s3 cp %p s3://selfprint-backups/wal/%f';
ALTER SYSTEM SET archive_timeout = 300;

-- Performance tuning
ALTER SYSTEM SET shared_buffers = '256GB';  -- 25% of total RAM (1TB server)
ALTER SYSTEM SET effective_cache_size = '768GB';  -- 75% of total RAM
ALTER SYSTEM SET maintenance_work_mem = '64GB';
ALTER SYSTEM SET work_mem = '8GB';
ALTER SYSTEM SET max_worker_processes = 32;
ALTER SYSTEM SET max_parallel_workers_per_gather = 16;
ALTER SYSTEM SET max_parallel_workers = 32;
ALTER SYSTEM SET max_parallel_maintenance_workers = 16;

-- Replication (for read replicas)
ALTER SYSTEM SET max_replication_slots = 10;

-- Restart PostgreSQL after config changes
SELECT pg_reload_conf();
```

#### Production Docker Images

```dockerfile
# Dockerfile.prod (Backend)
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install dependencies
RUN npm ci

# Build TypeScript
COPY src ./src
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --production && npm cache clean --force

# Copy built application from builder
COPY --from=builder /app/dist ./dist

# Create non-root user
RUN addgroup -g 1000 app && \
    adduser -D -G app -u 1000 app && \
    chown -R app:app /app

USER app

EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/server.js"]
```

#### Production Deployment Pipeline

```yaml
# .github/workflows/deploy-production.yml
name: Deploy to Production

on:
  push:
    tags:
      - 'v*'
  workflow_dispatch:
    inputs:
      version:
        description: 'Version tag to deploy'
        required: true

env:
  AWS_REGION: us-east-1
  ECR_REGISTRY: ${{ secrets.AWS_ACCOUNT_ID }}.dkr.ecr.${{ env.AWS_REGION }}.amazonaws.com
  ECR_REPOSITORY_BACKEND: selfprint-backend
  ECR_REPOSITORY_FRONTEND: selfprint-frontend

jobs:
  build-and-push:
    runs-on: ubuntu-latest
    outputs:
      backend-image: ${{ steps.image-backend.outputs.image }}
      frontend-image: ${{ steps.image-frontend.outputs.image }}
    steps:
    - uses: actions/checkout@v4
      with:
        fetch-depth: 0

    - name: Configure AWS credentials
      uses: aws-actions/configure-aws-credentials@v4
      with:
        aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
        aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
        aws-region: ${{ env.AWS_REGION }}

    - name: Login to Amazon ECR
      id: login-ecr
      uses: aws-actions/amazon-ecr-login@v2

    - name: Build Backend Image
      run: |
        docker build -f backend/Dockerfile.prod -t ${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY_BACKEND }}:${{ github.ref_name }} ./backend
        docker push ${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY_BACKEND }}:${{ github.ref_name }}

    - name: Build Frontend Image
      run: |
        docker build -f frontend/Dockerfile.prod -t ${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY_FRONTEND }}:${{ github.ref_name }} ./frontend
        docker push ${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY_FRONTEND }}:${{ github.ref_name }}

    - name: Output Image URIs
      id: image-backend
      run: echo "image=${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY_BACKEND }}:${{ github.ref_name }}" >> $GITHUB_OUTPUT
    - id: image-frontend
      run: echo "image=${{ env.ECR_REGISTRY }}/${{ env.ECR_REPOSITORY_FRONTEND }}:${{ github.ref_name }}" >> $GITHUB_OUTPUT

  deploy-to-kubernetes:
    needs: build-and-push
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4

    - name: Configure AWS credentials
      uses: aws-actions/configure-aws-credentials@v4
      with:
        aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
        aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
        aws-region: ${{ env.AWS_REGION }}

    - name: Update kubeconfig
      run: |
        aws eks update-kubeconfig --region ${{ env.AWS_REGION }} --name selfprint-prod

    - name: Deploy Backend
      run: |
        kubectl set image deployment/selfprint-backend \
          backend=${{ needs.build-and-push.outputs.backend-image }} \
          -n selfprint-prod
        kubectl rollout status deployment/selfprint-backend -n selfprint-prod

    - name: Deploy Frontend
      run: |
        kubectl set image deployment/selfprint-frontend \
          frontend=${{ needs.build-and-push.outputs.frontend-image }} \
          -n selfprint-prod
        kubectl rollout status deployment/selfprint-frontend -n selfprint-prod

    - name: Verify Deployment
      run: |
        kubectl get pods -n selfprint-prod
        kubectl get services -n selfprint-prod

  run-smoke-tests:
    needs: deploy-to-kubernetes
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v4

    - name: Run Smoke Tests
      run: |
        npm install -g newman
        newman run tests/postman_collection.json \
          --environment tests/prod_environment.json \
          --globals tests/globals.json

    - name: Notify Slack on Failure
      if: failure()
      uses: slackapi/slack-github-action@v1
      with:
        payload: |
          {
            "text": "Production deployment failed",
            "blocks": [
              {
                "type": "section",
                "text": {
                  "type": "mrkdwn",
                  "text": "Deployment failed for version ${{ github.ref_name }}"
                }
              }
            ]
          }
      env:
        SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK }}

  notify-success:
    needs: run-smoke-tests
    runs-on: ubuntu-latest
    steps:
    - name: Notify Slack on Success
      uses: slackapi/slack-github-action@v1
      with:
        payload: |
          {
            "text": "Production deployment succeeded",
            "blocks": [
              {
                "type": "section",
                "text": {
                  "type": "mrkdwn",
                  "text": "Version ${{ github.ref_name }} deployed to production successfully"
                }
              }
            ]
          }
      env:
        SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK }}
```

---

## Monitoring & Observability

### Prometheus Metrics

```yaml
# prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'selfprint-backend'
    kubernetes_sd_configs:
      - role: pod
        namespaces:
          names:
            - selfprint-prod
    relabel_configs:
      - source_labels: [__meta_kubernetes_pod_label_app]
        action: keep
        regex: selfprint-backend

  - job_name: 'postgres'
    static_configs:
      - targets: ['postgres-exporter:9187']

  - job_name: 'redis'
    static_configs:
      - targets: ['redis-exporter:9121']

  - job_name: 'kafka'
    static_configs:
      - targets: ['kafka-exporter:9308']
```

### Key Metrics to Monitor

```
Backend Metrics:
- api_requests_total (counter)
- api_request_duration_seconds (histogram)
- api_errors_total (counter)
- job_processing_duration_seconds (histogram)
- printer_health_check_duration_seconds (histogram)
- circuit_breaker_trips_total (counter)
- queue_size (gauge)
- active_workers (gauge)

Database Metrics:
- db_connection_pool_size (gauge)
- db_query_duration_seconds (histogram)
- db_errors_total (counter)

Cache Metrics:
- redis_memory_used_bytes (gauge)
- redis_operations_total (counter)

Kafka Metrics:
- kafka_consumer_lag_sum (gauge)
- kafka_messages_consumed_total (counter)
- kafka_producer_sent_total (counter)
```

### Alerting Rules

```yaml
# alert-rules.yml
groups:
  - name: selfprint
    interval: 30s
    rules:
      - alert: HighErrorRate
        expr: rate(api_errors_total[5m]) > 0.05
        for: 5m
        annotations:
          summary: "High API error rate (instance {{ $labels.instance }})"
          description: "Error rate is {{ $value | humanizePercentage }}"

      - alert: CircuitBreakerOpen
        expr: circuit_breaker_state == 1
        for: 1m
        annotations:
          summary: "Circuit breaker open for {{ $labels.printer_name }}"

      - alert: QueueBacklog
        expr: queue_size > 100
        for: 10m
        annotations:
          summary: "Large job queue backlog: {{ $value }} jobs"

      - alert: PrinterOffline
        expr: printer_status == 0
        for: 5m
        annotations:
          summary: "Printer offline: {{ $labels.printer_name }}"

      - alert: HighDatabaseLatency
        expr: histogram_quantile(0.95, db_query_duration_seconds) > 1
        for: 5m
        annotations:
          summary: "Database p95 latency is high: {{ $value | humanizeDuration }}"

      - alert: LowRedisMemory
        expr: (redis_memory_used_bytes / redis_memory_max_bytes) > 0.85
        for: 5m
        annotations:
          summary: "Redis memory usage is high: {{ $value | humanizePercentage }}"

      - alert: KafkaConsumerLag
        expr: kafka_consumer_lag_sum > 10000
        for: 10m
        annotations:
          summary: "High Kafka consumer lag: {{ $value }} messages"
```

---

## Backup & Disaster Recovery

### Backup Strategy

```bash
#!/bin/bash
# backup.sh - Daily backup script

BACKUP_DIR="/backups/selfprint"
RETENTION_DAYS=30
BUCKET="s3://selfprint-backups"
DATE=$(date +%Y%m%d_%H%M%S)

# PostgreSQL backup
echo "Starting PostgreSQL backup..."
pg_dump -Fc --verbose \
  --username=$DB_USER \
  --host=$DB_HOST \
  --dbname=$DB_NAME \
  --file="$BACKUP_DIR/database-$DATE.dump"

# Compress
gzip "$BACKUP_DIR/database-$DATE.dump"

# Upload to S3
aws s3 cp "$BACKUP_DIR/database-$DATE.dump.gz" "$BUCKET/database/"

# Clean old backups
find "$BACKUP_DIR" -name "database-*.dump.gz" -mtime +$RETENTION_DAYS -delete

echo "Backup completed successfully"
```

### Disaster Recovery Plan

```
RTO (Recovery Time Objective): < 1 hour
RPO (Recovery Point Objective): < 15 minutes

Steps:
1. Database Recovery (from WAL archives):
   - Identify last consistent backup
   - Restore base backup from S3
   - Apply WAL archives up to PIT
   - Verify data integrity

2. Application Recovery:
   - Spin up new Kubernetes cluster
   - Restore config and secrets
   - Deploy applications
   - Run health checks

3. Data Verification:
   - Run smoke tests
   - Verify critical data
   - Check audit logs

4. Failover Traffic:
   - Update DNS to new cluster
   - Verify no loss of functionality
   - Monitor for 30 minutes
```

---

## Security Hardening

### Network Security

```yaml
# Security groups / Firewall rules
Backend Security Group:
  - Source: ALB on port 3000
  - Source: ECS Task Security Group on port 3000
  - Postgres: RDS Security Group on port 5432
  - Redis: ElastiCache Security Group on port 6379
  - Kafka: MSK Security Group on port 9092
  - Outbound: All traffic allowed

Database Security Group:
  - Source: Backend Security Group on port 5432
  - Source: RDS Proxy on port 5432 (if using proxy)

Redis Security Group:
  - Source: Backend Security Group on port 6379
  - TLS/SSL encryption enabled
  - AUTH token required

Kafka Security Group:
  - Source: Backend Security Group on port 9092
  - TLS/SSL encryption enabled
  - SASL/SCRAM authentication
```

### Secrets Management

```yaml
# Using AWS Secrets Manager
kind: Secret
metadata:
  name: app-secrets
  namespace: selfprint-prod
type: Opaque
data:
  DATABASE_URL: # Fetched from AWS Secrets Manager
  REDIS_URL: # Fetched from AWS Secrets Manager
  JWT_SECRET: # Fetched from AWS Secrets Manager
  API_KEY_PRIVATE: # Fetched from AWS Secrets Manager

# External Secrets Operator syncs from AWS SM
apiVersion: external-secrets.io/v1beta1
kind: SecretStore
metadata:
  name: aws-secrets
  namespace: selfprint-prod
spec:
  provider:
    aws:
      service: SecretsManager
      region: us-east-1
      auth:
        jwt:
          serviceAccountRef:
            name: external-secrets-sa
---
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: app-secrets
  namespace: selfprint-prod
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: aws-secrets
    kind: SecretStore
  target:
    name: app-secrets
  data:
    - secretKey: DATABASE_URL
      remoteRef:
        key: selfprint/prod/database-url
```

### SSL/TLS Configuration

```nginx
# nginx.conf (Load Balancer)
server {
    listen 443 ssl http2;
    server_name api.printqueue.example.com;

    ssl_certificate /etc/nginx/ssl/cert.pem;
    ssl_certificate_key /etc/nginx/ssl/key.pem;
    ssl_protocols TLSv1.3 TLSv1.2;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_prefer_server_ciphers on;
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:50m;
    ssl_stapling on;
    ssl_stapling_verify on;

    # Security Headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;

    location / {
        proxy_pass http://backend-service;
    }
}

# Redirect HTTP to HTTPS
server {
    listen 80;
    server_name api.printqueue.example.com;
    return 301 https://$server_name$request_uri;
}
```

---

## Cost Optimization

### Resource Right-sizing

```
Backend:
- Development: 0.5 CPU, 512MB RAM
- Staging: 1 CPU, 1GB RAM x 2 instances
- Production: 2 CPU, 2GB RAM x 3 instances

Database:
- Development: Single instance, 10GB storage
- Staging: Multi-AZ, 100GB storage
- Production: Multi-AZ, 500GB storage + Read replicas

Redis:
- Development: Single node
- Staging: Single node
- Production: Cluster with Sentinel

Kafka:
- Development: 1 broker
- Staging: 3 brokers
- Production: 5+ brokers
```

### AWS Cost Optimization

```
1. Reserved Instances for production databases (1-3 year commitments)
2. Savings Plans for compute
3. S3 Lifecycle policies for old backups (move to Glacier)
4. CloudFront CDN for static frontend assets
5. Auto-scaling groups for variable workloads
6. Spot instances for non-critical workloads
```

---

## Related Documents

- ARCHITECTURE.md - System architecture overview
- SCHEMA.md - Database schema
- API.md - API endpoint specifications
- EVENTS.md - Kafka events and topics
- FRONTEND.md - Frontend specifications
- IMPLEMENTATION.md - Implementation checklist
