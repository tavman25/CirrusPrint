# Next.js Frontend Architecture - Self-Healing Print Queue System

## Overview

The Next.js frontend provides a comprehensive dashboard for managing print jobs, monitoring printer status, and system administration. Built with React 18, TypeScript, Tailwind CSS, and modern state management.

---

## Technology Stack

- **Framework**: Next.js 14+ (App Router)
- **Language**: TypeScript
- **UI Components**: React 18+, Material-UI v5 / Tailwind CSS
- **State Management**: Redux Toolkit / Zustand
- **Real-time Updates**: Socket.io, TanStack Query (React Query)
- **Forms**: React Hook Form + Zod validation
- **Charts**: Recharts / Chart.js
- **Testing**: Jest, React Testing Library
- **Styling**: Tailwind CSS
- **Authentication**: JWT with secure HTTP-only cookies

---

## Project Structure

```
frontend/
├── app/                          # Next.js app router
│   ├── layout.tsx               # Root layout with providers
│   ├── page.tsx                 # Home/dashboard page
│   ├── (auth)/                  # Authentication routes
│   │   ├── login/page.tsx
│   │   ├── logout/page.tsx
│   │   └── register/page.tsx
│   ├── jobs/                    # Job management
│   │   ├── page.tsx             # Jobs list
│   │   ├── [id]/page.tsx        # Job details
│   │   └── submit/page.tsx      # Submit new job
│   ├── printers/                # Printer management
│   │   ├── page.tsx             # Printers list
│   │   ├── [id]/page.tsx        # Printer details/config
│   │   └── register/page.tsx    # Register new printer
│   ├── circuit-breaker/         # Circuit breaker management
│   │   └── page.tsx
│   ├── dlq/                     # Dead letter queue
│   │   └── page.tsx
│   ├── audit-logs/              # Audit trail
│   │   └── page.tsx
│   ├── analytics/               # Analytics & reports
│   │   └── page.tsx
│   ├── settings/                # System settings
│   │   └── page.tsx
│   └── error.tsx, loading.tsx   # App-level error/loading
│
├── components/                   # Reusable React components
│   ├── layout/
│   │   ├── Header.tsx
│   │   ├── Sidebar.tsx
│   │   ├── Navigation.tsx
│   │   └── Footer.tsx
│   ├── jobs/
│   │   ├── JobCard.tsx
│   │   ├── JobForm.tsx
│   │   ├── JobStatusBadge.tsx
│   │   ├── JobList.tsx
│   │   ├── JobDetails.tsx
│   │   └── JobTimeline.tsx
│   ├── printers/
│   │   ├── PrinterCard.tsx
│   │   ├── PrinterForm.tsx
│   │   ├── PrinterStatusBadge.tsx
│   │   ├── PrinterList.tsx
│   │   ├── PrinterDetails.tsx
│   │   ├── HealthHistory.tsx
│   │   └── PrinterMetrics.tsx
│   ├── common/
│   │   ├── Button.tsx
│   │   ├── Modal.tsx
│   │   ├── Table.tsx
│   │   ├── Pagination.tsx
│   │   ├── DataGrid.tsx
│   │   ├── LoadingSpinner.tsx
│   │   ├── ErrorAlert.tsx
│   │   └── ConfirmDialog.tsx
│   ├── dashboard/
│   │   ├── Dashboard.tsx
│   │   ├── StatsCard.tsx
│   │   ├── RecentJobs.tsx
│   │   ├── PrinterStatus.tsx
│   │   ├── SystemHealth.tsx
│   │   ├── JobTrends.tsx
│   │   └── AlertPanel.tsx
│   └── forms/
│       ├── JobSubmitForm.tsx
│       ├── PrinterRegistrationForm.tsx
│       └── ConfigurationForm.tsx
│
├── lib/                         # Utilities and helpers
│   ├── api/
│   │   ├── client.ts           # API client setup
│   │   ├── jobs.ts             # Job API calls
│   │   ├── printers.ts         # Printer API calls
│   │   ├── auth.ts             # Auth API calls
│   │   └── system.ts           # System API calls
│   ├── hooks/
│   │   ├── useJobs.ts          # Jobs query hook
│   │   ├── usePrinters.ts      # Printers query hook
│   │   ├── useAuth.ts          # Auth hook
│   │   ├── useWebSocket.ts     # WebSocket hook
│   │   ├── useNotification.ts  # Notifications hook
│   │   └── useTheme.ts         # Theme hook
│   ├── types/
│   │   ├── index.ts            # All TypeScript types
│   │   ├── api.ts              # API response types
│   │   ├── domain.ts           # Domain models
│   │   └── forms.ts            # Form types
│   ├── utils/
│   │   ├── date.ts             # Date formatting
│   │   ├── validation.ts       # Form validation schemas
│   │   ├── formatters.ts       # Data formatters
│   │   └── constants.ts        # App constants
│   └── auth/
│       ├── session.ts          # Session management
│       ├── jwt.ts              # JWT handling
│       └── middleware.ts       # Auth middleware
│
├── store/                       # Redux store (if using Redux)
│   ├── slices/
│   │   ├── authSlice.ts
│   │   ├── jobsSlice.ts
│   │   ├── printersSlice.ts
│   │   ├── uiSlice.ts
│   │   └── notificationsSlice.ts
│   ├── thunks/
│   │   ├── jobsThunks.ts
│   │   └── printersThunks.ts
│   └── index.ts
│
├── styles/
│   ├── globals.css
│   ├── variables.css
│   └── animations.css
│
├── public/
│   ├── images/
│   ├── icons/
│   └── favicon.ico
│
├── __tests__/                   # Test files
│   ├── components/
│   ├── pages/
│   └── lib/
│
├── next.config.js
├── tsconfig.json
├── tailwind.config.js
├── package.json
└── .env.local
```

---

## Key Pages & Features

### 1. Dashboard (Home Page)
**Route**: `/`
**Components**: Dashboard, StatsCard, RecentJobs, PrinterStatus, SystemHealth

**Features**:
- Quick stats (jobs today, success rate, printers online)
- Recent jobs overview
- Printer status grid
- System health indicators
- Alert panel with active issues
- Job trends chart (last 7 days)
- Quick actions (submit job, manage printers)

**Data Updated**:
- Real-time via WebSocket
- Polling every 30 seconds (fallback)
- Click to refresh

---

### 2. Jobs Management

#### 2.1 Jobs List Page
**Route**: `/jobs`

**Features**:
- Sortable/filterable table of all jobs
- Status filters: PENDING, PROCESSING, COMPLETED, FAILED, CANCELLED
- Search by document name
- Date range filter
- Priority filter (1-10)
- Per-printer filter
- Pagination (20, 50, 100 items per page)
- Bulk actions (cancel, retry missing)
- Export to CSV

**Columns**:
- Document Name
- Printer
- Status (badge)
- Priority
- Created
- Completed
- Duration
- Actions (view, cancel, retry)

---

#### 2.2 Job Submission Form
**Route**: `/jobs/submit`

**Form Fields**:
```
- Printer Selection (dropdown, required)
- Document File Upload (drag-drop, max 100MB)
  * Show preview for PDFs
  * File validation
- Document Name (auto-fill from file)
- Number of Copies (1-999, default 1)
- Color Mode (Color, Grayscale, B&W)
- Paper Size (A4, Letter, A3, etc.)
- Orientation (Portrait, Landscape)
- Duplex (Yes/No checkbox)
- Priority (slider 1-10, default 5)
- Tags (multi-select with autocomplete)
- Metadata (key-value pairs)
- Advanced Options (collapsible)
  * Job Timeout
  * Max Retries
  * Custom Headers
```

**Features**:
- Real-time form validation
- Document preview
- Printer compatibility check
- Idempotency key generation
- Cost estimation
- Scheduled printing (optional)
- Job template save/load
- Accessibility: ARIA labels, keyboard navigation

**Submit Actions**:
- Submit & View Job
- Submit & Submit Another
- Save as Draft
- Cancel

---

#### 2.3 Job Details Page
**Route**: `/jobs/[id]`

**Sections**:
1. **Basic Information**
   - Job ID, Status, Priority
   - Document details (name, size, type)
   - Created/Completed timestamps
   - Printer information

2. **Status Timeline**
   - Event history with timestamps
   - Status transitions
   - Retry attempts with backoff times
   - Duration per stage

3. **Printer Information**
   - Printer name, model, location
   - Current status
   - Resource levels (paper, ink)
   - Active queue size

4. **Actions Panel**
   - Cancel Job (if not completed)
   - Pause/Resume (if applicable)
   - Manual Retry (if failed)
   - Download Report
   - Copy Job ID

5. **Detailed Metrics**
   - Queue wait time
   - Processing duration
   - Total duration
   - Estimated vs actual
   - Error details (if failed)

---

### 3. Printer Management

#### 3.1 Printers List Page
**Route**: `/printers`

**Grid/List View**:
- Card-based display (default)
- List view toggle
- Status on each card
- Quick actions
- Sorting by: Name, Status, Created
- Filtering by: Status, Location, Model
- Search by name

**Card Elements** (for each printer):
- Printer name & model
- Status badge (color-coded)
- Location
- IP address (click to copy)
- Active jobs count
- Queue size
- Success rate (%)
- Last check timestamp
- Quick actions menu:
  * View Details
  * Test Page
  * Health Check
  * Disable/Enable
  * Configuration
  * Delete

---

#### 3.2 Printer Details Page
**Route**: `/printers/[id]`

**Tabs**:

**1. Overview Tab**
- Basic info (name, model, location, IP)
- Status and uptime
- Current metrics
- Configuration summary
- Quick actions buttons

**2. Health Tab**
- Health check history (chart)
- Current health status
- Response time trend
- Paper/Ink level indicators
- Error codes history
- Filter by check type
- Refresh health check

**3. Metrics Tab**
- Job processing time (chart)
- Success rate (gauge)
- Jobs per hour (trend)
- Average processing time
- Peak hours analysis
- Comparison with other printers
- Date range selector

**4. Configuration Tab**
- Edit printer settings
- Authentication credentials (masked)
- Timeout & retry settings
- Circuit breaker config
- Concurrent jobs limit
- Health check frequency
- Save/Cancel buttons

**5. Jobs Tab**
- Jobs processed on this printer
- Filtering & sorting
- Status breakdown
- Recent jobs list

**6. Activity Tab**
- Printer state changes
- Status transitions
- Configuration changes
- Health events
- Timeline with timestamps

---

#### 3.3 Register Printer Page
**Route**: `/printers/register`

**Multi-step Form**:

**Step 1: Basic Information**
- Printer Name
- Model (dropdown with presets)
- Manufacturer (auto-fill)
- Location (text input with suggestions)

**Step 2: Network Configuration**
- IP Address (with validation)
- Port (default 631)
- Hostname (optional)
- Connection test button

**Step 3: Authentication**
- Username (optional)
- Password (optional)
- API Key (optional)
- Authentication test

**Step 4: Capabilities**
- Checkboxes: Color capable, Duplex capable
- Default paper size (dropdown)
- Default orientation
- Maximum concurrent jobs

**Step 5: Advanced Settings**
- Health check interval (seconds)
- Job timeout (seconds)
- Max retry attempts
- Circuit breaker threshold
- Metadata (key-value pairs)

**Features**:
- Auto-detect printer if on same network
- Port scanner
- Connection test at each step
- Progress indicator
- Review & confirm page
- Save as template

---

### 4. Circuit Breaker Management

**Route**: `/circuit-breaker`

**Display**:
- List of all printers with circuit breaker status
- Status indicators:
  * CLOSED (green) - normal operation
  * OPEN (red) - broken, no new jobs
  * HALF_OPEN (yellow) - testing recovery
- Details for each:
  * Current state
  * Failure count
  * Last failure timestamp
  * Time in current state
  * Configuration

**Actions**:
- Manual reset to CLOSED
- Update configuration
- View full history
- Test recovery
- Alert history

**History Timeline**:
- State transitions with timestamps
- Failure events
- Recovery events
- Configuration changes

---

### 5. Dead Letter Queue (DLQ)

**Route**: `/dlq`

**Features**:
- Table of failed jobs
- Filter by: Status (resolved/unresolved), Category, Date
- Search by job/document name
- Sort by: Created, Failure reason, Category

**For Each Failed Job**:
- Job ID, Document name
- Failure reason & category
- Number of attempts
- Created date
- Last retry date
- Current status
- Action buttons:
  * View full details
  * View error details
  * Retry manually
  * View in job details
  * Resolve/Mark as handled

**Modal: Failed Job Details**:
- Full error stack trace
- Original job information
- All retry attempts with timestamps
- Printer status at time of failure
- Manual retry options

---

### 6. Audit Logs

**Route**: `/audit-logs`

**Display**:
- Table of audit events
- Columns: Timestamp, User, Action, Resource, Changes, Status
- Filtering by: Action type, User, Resource type, Date range
- Search by: Resource ID, username
- Real-time updates with websocket

**Features**:
- Export to CSV
- Detailed view modal
- User action timeline
- Activity trends
- Suspicious activity alerts

---

### 7. Analytics & Reports

**Route**: `/analytics`

**Sections**:

**1. Overview Dashboard**
- KPIs: Jobs/hour, Success rate, Avg processing time
- 7-day trend charts
- Printer distribution
- Job distribution by status
- Peak hours heatmap

**2. Job Analytics**
- Total jobs, completed, failed, cancelled
- Success rate by printer
- Processing time distribution
- Job priority correlation with speed
- Error category breakdown

**3. Printer Analytics**
- Printer utilization percentage
- Success rate per printer
- Response time trends
- Uptime percentage
- Printer comparison

**4. Custom Reports**
- Date range selector
- Printer filter
- Report type selection
- Export options (PDF, CSV, Excel)
- Schedule email reports

---

### 8. Settings Page

**Route**: `/settings`

**Sections**:

**1. General Settings**
- System name
- Logo upload
- Theme selection (light/dark/auto)
- Timezone
- Language

**2. Job Settings**
- Default max file size
- Default job timeout
- Default max retries
- Default copy limit
- Supported file types

**3. Printer Settings**
- Default health check interval
- Default concurrent jobs limit
- Default retry attempts
- Circuit breaker defaults

**4. Notification Settings**
- Email notifications toggle
- Slack integration
- PagerDuty integration
- Notification preferences per event type

**5. API Keys**
- List all API keys
- Create new key
- Rotate keys
- Revoke keys
- Scope configuration

**6. User Management** (Admin only)
- List users
- Add user
- Edit role/permissions
- Deactivate user
- Reset password

**7. Backup & Recovery**
- Manual backup button
- Auto-backup schedule
- Restore from backup
- Export configuration

---

## Components Deep Dive

### JobCard Component
```typescript
interface JobCardProps {
  job: Job;
  onClick?: (jobId: string) => void;
  showActions?: boolean;
  compact?: boolean;
}

Features:
- Displays job status with color-coded badge
- Shows estimated vs actual duration
- Click to view details
- Action menu (cancel, retry, view)
- Hover effect showing more details
- Responsive design
```

### PrinterStatusBadge Component
```typescript
interface PrinterStatusBadgeProps {
  status: PrinterStatus;
  variant?: 'default' | 'compact' | 'detailed';
  showLastCheck?: boolean;
}

Features:
- Color-coded status indicator
- Status text
- Optional: Last health check time
- Animated pulse for anomalies
- Tooltip with full status details
```

### RecentJobs Component
```typescript
Features:
- Auto-refresh every 10 seconds
- Shows 5-10 most recent jobs
- Quick status check
- Links to job details
- Success/failure indicators
```

---

## State Management Strategy

### Redux Store Structure (if using Redux)

```typescript
interface AppState {
  auth: {
    user: User | null;
    token: string | null;
    loading: boolean;
    error: string | null;
  };

  jobs: {
    items: Job[];
    selectedJob: Job | null;
    filters: JobFilters;
    pagination: Pagination;
    loading: boolean;
    error: string | null;
  };

  printers: {
    items: Printer[];
    selectedPrinter: Printer | null;
    filters: PrinterFilters;
    loading: boolean;
    error: string | null;
  };

  circuitBreakers: {
    status: { [printerId: string]: CircuitBreakerState };
    loading: boolean;
  };

  ui: {
    theme: 'light' | 'dark';
    sidebarOpen: boolean;
    notifications: Notification[];
  };
}
```

### Alternative: Zustand

```typescript
// More lightweight, file-based state management
const useAppStore = create((set) => ({
  // Auth state
  user: null,
  setUser: (user) => set({ user }),

  // UI state
  theme: 'light',
  toggleTheme: () => set((state) => ({
    theme: state.theme === 'light' ? 'dark' : 'light'
  })),

  // Notifications
  notifications: [],
  addNotification: (notification) => set((state) => ({
    notifications: [...state.notifications, notification]
  })),
}));
```

---

## API Integration

### API Client Setup

```typescript
// lib/api/client.ts
import axios from 'axios';

const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptors
apiClient.interceptors.request.use((config) => {
  const token = getToken(); // from secure storage
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Handle unauthorized - refresh token or redirect to login
    }
    return Promise.reject(error);
  }
);

export default apiClient;
```

### React Query/TanStack Query Hooks

```typescript
// lib/hooks/useJobs.ts
import { useQuery, useMutation } from '@tanstack/react-query';

export const useJobs = (filters?: JobFilters) => {
  return useQuery({
    queryKey: ['jobs', filters],
    queryFn: () => jobsAPI.getJobs(filters),
    staleTime: 30000, // 30 seconds
    refetchInterval: 60000, // 1 minute
  });
};

export const useSubmitJob = () => {
  return useMutation({
    mutationFn: (jobData: CreateJobRequest) =>
      jobsAPI.submitJob(jobData),
    onSuccess: (data) => {
      // Invalidate queries, show success message
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
};
```

---

## Real-time Updates

### WebSocket Integration

```typescript
// lib/hooks/useWebSocket.ts
import { useEffect } from 'react';
import { io } from 'socket.io-client';

export const useWebSocket = () => {
  const socket = io(process.env.NEXT_PUBLIC_API_URL, {
    auth: {
      token: getToken(),
    },
  });

  useEffect(() => {
    socket.on('job:updated', (job) => {
      // Update job in UI
      queryClient.setQueryData(['jobs', job.id], job);
    });

    socket.on('printer:status-changed', (printer) => {
      // Update printer status
      queryClient.setQueryData(['printers', printer.id], printer);
    });

    return () => socket.off();
  }, []);

  return socket;
};
```

---

## Authentication & Authorization

### Session Management

```typescript
// lib/auth/session.ts
export const getSession = async () => {
  try {
    const response = await apiClient.get('/auth/me');
    return response.data;
  } catch (error) {
    return null;
  }
};

export const login = async (email: string, password: string) => {
  const response = await apiClient.post('/auth/login', { email, password });
  // Store token securely
  setSecureToken(response.data.accessToken);
  return response.data;
};

export const logout = async () => {
  await apiClient.post('/auth/logout');
  clearSecureToken();
};
```

### Protected Routes

```typescript
// app/middleware.ts
import { withAuth } from 'next-auth/middleware';

export const middleware = withAuth({
  callbacks: {
    authorized: ({ token }) => !!token,
  },
});

export const config = {
  matcher: [
    '/jobs/:path*',
    '/printers/:path*',
    '/settings/:path*',
    '/analytics/:path*',
  ],
};
```

---

## Styling & Theme

### Tailwind CSS Configuration

```typescript
// tailwind.config.js
module.exports = {
  theme: {
    extend: {
      colors: {
        success: '#10b981',
        error: '#ef4444',
        warning: '#f59e0b',
        info: '#3b82f6',
      },
      animations: {
        'pulse-gentle': 'pulse 3s ease-in-out infinite',
      },
    },
  },
};
```

### Dark Mode Support

```typescript
// Via Tailwind: dark: prefix
// Via CSS variables for more control

// styles/variables.css
:root {
  --color-success: #10b981;
  --color-error: #ef4444;
  --color-background: #ffffff;
  --color-text: #1f2937;
}

[data-theme='dark'] {
  --color-background: #1f2937;
  --color-text: #f3f4f6;
}
```

---

## Performance Optimization

### Code Splitting
```typescript
// Dynamic imports for heavy components
import dynamic from 'next/dynamic';

const AnalyticsDashboard = dynamic(
  () => import('@/components/dashboard/AnalyticsDashboard'),
  { loading: () => <LoadingSpinner /> }
);
```

### Image Optimization
```typescript
import Image from 'next/image';

<Image
  src="/printers/epson-et2803.png"
  alt="Printer"
  width={400}
  height={300}
  loading="lazy"
/>
```

### Monitoring
```typescript
// Using Next.js Web Vitals
import { useReportWebVitals } from 'next/web-vitals';

export function useWebVitals() {
  useReportWebVitals((metric) => {
    console.log(`${metric.name}: ${metric.value}ms`);
    // Send to analytics
  });
}
```

---

## Accessibility

- ARIA labels on all interactive elements
- Keyboard navigation (Tab, Enter, Escape)
- Color contrast ratios >= 4.5:1
- Focus indicators visible
- Semantic HTML (buttons, links, forms)
- Form validation messages
- Error announcements for screen readers

---

## Related Documents

- ARCHITECTURE.md - System architecture overview
- SCHEMA.md - Database schema
- API.md - Backend API specifications
- EVENTS.md - Kafka events and topics
- DEPLOYMENT.md - Deployment guide
