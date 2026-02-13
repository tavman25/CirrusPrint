# Self-Healing Print Spooler - Setup & Deployment Guide

## Quick Start with Docker Compose

### Prerequisites
- Docker and Docker Compose installed
- Node.js 18+ (for development)
- Git

### Development Quickstart (5 minutes)

```bash
# 1. Clone and navigate
cd c:/Users/Bill/Documents/Development/SelfHealingPrint

# 2. Start all services
docker-compose up -d

# 3. Wait for PostgreSQL to be healthy (check logs)
docker-compose logs postgres

# 4. Run database migrations in another terminal
npm run db:migrate

# 5. Seed the database with sample data
npm run db:seed

# 6. Start the application
npm run dev
```

The application will be running at `http://localhost:3000`

### API Endpoints

All protected endpoints require a JWT token in the `Authorization: Bearer <token>` header.

#### Public Endpoints
- `GET /health` - Health check
- `GET /` - API info

#### Authentication (if implemented)
- `POST /api/auth/login` - Login with username/password
- `POST /api/auth/refresh` - Refresh JWT token

#### Print Jobs (requires auth)
- `POST /api/jobs` - Submit a new print job (idempotent)
- `GET /api/jobs` - List print jobs (with filtering)
- `GET /api/jobs/:jobId` - Get job details
- `POST /api/jobs/:jobId/cancel` - Cancel a job
- `POST /api/jobs/:jobId/retry` - Retry a failed job

#### Printers (requires auth)
- `POST /api/printers` - Register a new printer (admin only)
- `GET /api/printers` - List all printers
- `GET /api/printers/:printerId` - Get printer details
- `GET /api/printers/:printerId/circuit-breaker` - Check circuit breaker state
- `POST /api/printers/:printerId/circuit-breaker/reset` - Reset circuit breaker (admin only)

### Docker Compose Services

```yaml
- PostgreSQL 15: Database for persistent storage
- Redis 7: In-memory queue and caching
- Zookeeper: Kafka coordination
- Kafka: Event streaming and audit trail
- Kafka UI: Web interface for Kafka (port 8080)
- Fastify App: Main API server (port 3000)
```

### Sample Credentials (from seed script)

Admin User:
- Username: `admin`
- Password: `admin123456`
- Role: admin

Operator User:
- Username: `operator`
- Password: `operator123`
- Role: operator

Viewer User:
- Username: `viewer`
- Password: `viewer123`
- Role: viewer

### Testing the API

#### 1. Register a Printer
```bash
curl -X POST http://localhost:3000/api/printers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "name": "Test Printer",
    "model": "Epson ET-2803",
    "ipAddress": "192.168.20.232",
    "location": "Test Lab"
  }'
```

#### 2. Submit a Print Job
```bash
curl -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "printerId": "PRINTER_UUID",
    "documentId": "doc-123",
    "filename": "document.pdf",
    "priority": 5,
    "idempotencyKey": "unique-request-id-123"
  }'
```

#### 3. List Print Jobs
```bash
curl http://localhost:3000/api/jobs \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

#### 4. Check Printer Status
```bash
curl http://localhost:3000/api/printers/PRINTER_UUID \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### Environment Variables

Create a `.env` file in the project root (see `.env.example`):

```env
# Application
NODE_ENV=development
APP_NAME=self-healing-print-spooler
APP_PORT=3000
APP_HOST=0.0.0.0

# Database
DATABASE_URL=postgresql://print_user:print_password@localhost:5432/print_spooler
DB_HOST=localhost
DB_PORT=5432
DB_NAME=print_spooler
DB_USER=print_user
DB_PASSWORD=print_password

# Redis
REDIS_URL=redis://localhost:6379
REDIS_HOST=localhost
REDIS_PORT=6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_GROUP_ID=print-spooler

# JWT
JWT_SECRET=your-super-secret-key-change-in-production

# Logging
LOG_LEVEL=debug

# Printer Configuration
PRINTER_HEALTH_CHECK_INTERVAL=30000
PRINTER_HEALTH_CHECK_TIMEOUT=5000
CIRCUIT_BREAKER_FAILURE_THRESHOLD=5
CIRCUIT_BREAKER_RESET_TIMEOUT=60000
JOB_RETRY_ATTEMPTS=5
JOB_RETRY_DELAY=2000

# CORS
CORS_ORIGIN=http://localhost:3001
```

### Development Commands

```bash
# Start development server with hot reload
npm run dev

# Build TypeScript to JavaScript
npm run build

# Start production server
npm start

# Run database migrations
npm run db:migrate

# Seed database with sample data
npm run db:seed

# Run tests
npm test

# Lint code
npm run lint
```

### Monitoring & Debugging

#### Kafka UI
Access the Kafka UI to monitor events: `http://localhost:8080`

#### Database Queries
```bash
# Connect to PostgreSQL
docker-compose exec postgres psql -U print_user -d print_spooler

# List all printers
SELECT id, name, model, ip_address, status, circuit_breaker_state FROM printers;

# List all jobs
SELECT id, user_id, printer_id, status, attempt_count FROM print_jobs;

# Check circuit breaker states
SELECT printer_id, state, failure_count, success_count FROM circuit_breaker_state;
```

#### Redis CLI
```bash
# Connect to Redis
docker-compose exec redis redis-cli

# View print queue
LRANGE print-jobs:0:entries 0 -1

# Check Redis keys
KEYS *
```

### Production Deployment

For production deployment, see `DEPLOYMENT.md` for:
- AWS/Kubernetes setup
- Environment-specific configuration
- SSL/TLS configuration
- Database backups and recovery
- Scaling and load balancing
- Monitoring and alerting

### Troubleshooting

#### Database Connection Failed
```bash
# Check PostgreSQL is running
docker-compose logs postgres

# Check database credentials in .env
# Default: user=print_user, password=print_password, database=print_spooler
```

#### Kafka Connection Issues
```bash
# Check Kafka is running
docker-compose logs kafka

# Verify Kafka is listening on port 9092
docker-compose exec kafka nc -zv kafka 9092
```

#### Circuit Breaker Not Resetting
- Check the `CIRCUIT_BREAKER_RESET_TIMEOUT` (default 60 seconds)
- Verify printer IP address is reachable
- Check logs for IPP protocol errors

#### Jobs Not Processing
1. Check worker logs: `docker-compose logs` (grep for "Print job worker")
2. Verify Redis connection: `docker-compose exec redis redis-cli ping`
3. Check database: `SELECT * FROM print_jobs WHERE status='QUEUED' LIMIT 5`

### System Architecture

```
User Request
    ↓
Fastify API (Port 3000)
    ↓
Authentication & Validation
    ↓
Routes (jobs, printers)
    ↓
Services & Database
    ├─ PostgreSQL (Persistence)
    ├─ Redis/Bull (Job Queue)
    ├─ Kafka (Events)
    └─ Printer Registry & Circuit Breaker
    ↓
Print Job Worker
    ↓
IPP Client
    ↓
Physical Printer (192.168.20.232)
```

### Key Features

- **Self-Healing**: Circuit breaker pattern with automatic recovery
- **Health Monitoring**: 30-second periodic health checks
- **Retry Logic**: Exponential backoff for failed jobs
- **Event Streaming**: Kafka audit trail of all events
- **Idempotency**: Prevents duplicate job submissions
- **RBAC**: Role-based access control (admin/operator/viewer)
- **Input Validation**: Zod schemas for all API inputs
- **Error Handling**: Standardized error responses

### Next Steps

1. ✅ Complete system is running locally in Docker Compose
2. Push to GitHub: `git push origin main`
3. Customize for your specific printer models
4. Integrate with your document storage system
5. Deploy to cloud (AWS, Azure, GCP)
6. Set up monitoring and alerting
7. Create frontend dashboard (Next.js specification in FRONTEND.md)

### Support & Documentation

- Architecture details: See `ARCHITECTURE.md`
- Database schema: See `SCHEMA.md`
- API specification: See `API.md`
- Event streaming: See `EVENTS.md`
- Frontend: See `FRONTEND.md`
- Implementation checklist: See `IMPLEMENTATION.md`
