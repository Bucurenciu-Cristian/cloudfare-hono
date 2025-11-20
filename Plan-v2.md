# Periodic Check-In Monitor - Implementation Plan
## Cloudflare Workers + Hono + D1 + Expo Stack

---

## 1. Overview

This plan adds periodic check-in monitoring to your existing auth boilerplate. Admins can start sessions with configurable intervals (1, 15, 30, 60, 120, 240 minutes), and clients must check in during a 5-minute window before each deadline. Missed check-ins trigger push notifications to the admin.

**Key Architecture Decisions:**
- **No Real-Time Sync**: Clients poll/refresh manually, push notifications wake users
- **Separate Tables**: New tables for sessions/check-ins, existing `users` table unchanged
- **Cron-Based Detection**: Cloudflare Workers Cron runs every 5 minutes to detect missed check-ins
- **Push via Expo**: Uses Expo Push Notification service via Cloudflare Workers
- **8-Hour Session Limit**: Sessions auto-expire after 8 hours

---

## 2. Database Schema (Drizzle + D1)

### New Tables to Add

Create a new file: `backend/src/db/checkin-schema.ts`

```typescript
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// User device tracking for push notifications
export const userDevices = sqliteTable('user_devices', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deviceId: text('device_id').notNull().unique(), // UUID from device
  expoPushToken: text('expo_push_token'), // Nullable, set after permission granted
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Session management
export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  adminUserId: integer('admin_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  intervalMinutes: integer('interval_minutes').notNull(), // 1, 15, 30, 60, 120, 240
  status: text('status', { enum: ['waiting', 'active', 'ended'] }).notNull().default('waiting'),
  startedAt: text('started_at'), // ISO timestamp
  endedAt: text('ended_at'), // ISO timestamp
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Check-in tracking
export const checkIns = sqliteTable('check_ins', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionId: integer('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  clientUserId: integer('client_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  intervalNumber: integer('interval_number').notNull(), // 1st, 2nd, 3rd interval
  deadlineAt: text('deadline_at').notNull(), // ISO timestamp - when check-in must happen by
  checkedInAt: text('checked_in_at'), // ISO timestamp - when user actually checked in
  status: text('status', { enum: ['pending', 'completed', 'missed'] }).notNull().default('pending'),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
});
```

**Update `backend/src/db/schema.ts` to export these:**

```typescript
// Add to existing schema.ts
export { users } from './schema'; // existing
export { userDevices, sessions, checkIns } from './checkin-schema';
```

### Indexes for Performance

Add to migration file after table creation:

```sql
-- Indexes for sessions
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_sessions_admin ON sessions(admin_user_id);

-- Indexes for check_ins
CREATE INDEX idx_checkins_session ON check_ins(session_id);
CREATE INDEX idx_checkins_client ON check_ins(client_user_id);
CREATE INDEX idx_checkins_status ON check_ins(status);
CREATE INDEX idx_checkins_deadline ON check_ins(deadline_at);

-- Index for device lookup
CREATE INDEX idx_devices_user ON user_devices(user_id);
```

---

## 3. Migration Workflow

### Step 1: Generate Migration

```bash
cd backend
bun drizzle-kit generate
```

This creates a new migration file in `drizzle/migrations/`.

### Step 2: Apply to Local Database

```bash
bun wrangler d1 migrations apply edge-app-db --local
```

### Step 3: Verify Schema

```bash
bun wrangler d1 execute edge-app-db --local --command="SELECT name FROM sqlite_master WHERE type='table'"
```

You should see: `users`, `user_devices`, `sessions`, `check_ins`

### Step 4: Apply to Production (When Ready)

```bash
bun wrangler d1 migrations apply edge-app-db --remote
```

---

## 4. API Endpoints (Hono Routes)

Add these to `backend/index.ts` or create `backend/src/routes/checkin.ts`

### 4.1 Device Registration

**POST `/api/device/register`** (Protected)

Register a device and store Expo push token.

```typescript
app.post('/api/device/register', async (c) => {
  const payload = c.get('jwtPayload');
  const { deviceId, expoPushToken } = await c.req.json();

  // Upsert device record
  await c.env.DB.prepare(`
    INSERT INTO user_devices (user_id, device_id, expo_push_token)
    VALUES (?, ?, ?)
    ON CONFLICT(device_id) DO UPDATE SET
      expo_push_token = excluded.expo_push_token,
      user_id = excluded.user_id
  `).bind(payload.sub, deviceId, expoPushToken).run();

  return c.json({ success: true });
});
```

### 4.2 Session Management (Admin Only)

**POST `/api/sessions/create`** (Admin Only)

Create a new session with interval configuration.

```typescript
app.post('/api/sessions/create', adminGate, async (c) => {
  const payload = c.get('jwtPayload');
  const { intervalMinutes } = await c.req.json();

  // Validate interval
  const validIntervals = [1, 15, 30, 60, 120, 240];
  if (!validIntervals.includes(intervalMinutes)) {
    return c.json({ error: 'Invalid interval' }, 400);
  }

  // Check for existing active session by this admin
  const existing = await c.env.DB.prepare(`
    SELECT id FROM sessions 
    WHERE admin_user_id = ? AND status IN ('waiting', 'active')
  `).bind(payload.sub).first();

  if (existing) {
    return c.json({ error: 'You already have an active session' }, 400);
  }

  // Create session
  const result = await c.env.DB.prepare(`
    INSERT INTO sessions (admin_user_id, interval_minutes, status)
    VALUES (?, ?, 'waiting')
  `).bind(payload.sub, intervalMinutes).run();

  return c.json({ sessionId: result.meta.last_row_id, status: 'waiting' });
});
```

**POST `/api/sessions/:id/start`** (Admin Only)

Start the session and create initial check-in records for all clients.

```typescript
app.post('/api/sessions/:id/start', adminGate, async (c) => {
  const payload = c.get('jwtPayload');
  const sessionId = parseInt(c.req.param('id'));

  // Verify session ownership
  const session = await c.env.DB.prepare(`
    SELECT * FROM sessions WHERE id = ? AND admin_user_id = ?
  `).bind(sessionId, payload.sub).first();

  if (!session) {
    return c.json({ error: 'Session not found' }, 404);
  }

  if (session.status !== 'waiting') {
    return c.json({ error: 'Session already started or ended' }, 400);
  }

  const now = new Date().toISOString();

  // Start session
  await c.env.DB.prepare(`
    UPDATE sessions SET status = 'active', started_at = ? WHERE id = ?
  `).bind(now, sessionId).run();

  // Get all client users (assuming role = 'user' are clients)
  const clients = await c.env.DB.prepare(`
    SELECT id FROM users WHERE role = 'user'
  `).all();

  // Create first check-in record for each client
  const intervalMs = session.interval_minutes * 60 * 1000;
  const firstDeadline = new Date(Date.parse(now) + intervalMs).toISOString();

  const batch = clients.results.map((client) =>
    c.env.DB.prepare(`
      INSERT INTO check_ins (session_id, client_user_id, interval_number, deadline_at, status)
      VALUES (?, ?, 1, ?, 'pending')
    `).bind(sessionId, client.id, firstDeadline)
  );

  await c.env.DB.batch(batch);

  return c.json({ success: true, startedAt: now });
});
```

**POST `/api/sessions/:id/stop`** (Admin Only)

Stop the session manually.

```typescript
app.post('/api/sessions/:id/stop', adminGate, async (c) => {
  const payload = c.get('jwtPayload');
  const sessionId = parseInt(c.req.param('id'));

  const session = await c.env.DB.prepare(`
    SELECT * FROM sessions WHERE id = ? AND admin_user_id = ?
  `).bind(sessionId, payload.sub).first();

  if (!session || session.status !== 'active') {
    return c.json({ error: 'No active session to stop' }, 400);
  }

  const now = new Date().toISOString();

  await c.env.DB.prepare(`
    UPDATE sessions SET status = 'ended', ended_at = ? WHERE id = ?
  `).bind(now, sessionId).run();

  return c.json({ success: true, endedAt: now });
});
```

**GET `/api/sessions/current`** (Admin Only)

Get current active session with client status.

```typescript
app.get('/api/sessions/current', adminGate, async (c) => {
  const payload = c.get('jwtPayload');

  const session = await c.env.DB.prepare(`
    SELECT * FROM sessions 
    WHERE admin_user_id = ? AND status = 'active'
    ORDER BY created_at DESC LIMIT 1
  `).bind(payload.sub).first();

  if (!session) {
    return c.json({ session: null });
  }

  // Get all check-ins for this session
  const checkIns = await c.env.DB.prepare(`
    SELECT 
      c.*,
      u.name as client_name,
      u.email as client_email
    FROM check_ins c
    JOIN users u ON c.client_user_id = u.id
    WHERE c.session_id = ?
    ORDER BY c.interval_number DESC, u.name ASC
  `).bind(session.id).all();

  return c.json({ session, checkIns: checkIns.results });
});
```

### 4.3 Client Check-In

**GET `/api/checkins/current`** (Protected - Client)

Get the current check-in status for this client.

```typescript
app.get('/api/checkins/current', async (c) => {
  const payload = c.get('jwtPayload');

  // Get active session
  const session = await c.env.DB.prepare(`
    SELECT * FROM sessions WHERE status = 'active' LIMIT 1
  `).first();

  if (!session) {
    return c.json({ session: null, checkIn: null });
  }

  // Get latest check-in for this user in this session
  const checkIn = await c.env.DB.prepare(`
    SELECT * FROM check_ins 
    WHERE session_id = ? AND client_user_id = ?
    ORDER BY interval_number DESC LIMIT 1
  `).bind(session.id, payload.sub).first();

  return c.json({ session, checkIn });
});
```

**POST `/api/checkins/:id/complete`** (Protected - Client)

Mark a check-in as completed.

```typescript
app.post('/api/checkins/:id/complete', async (c) => {
  const payload = c.get('jwtPayload');
  const checkInId = parseInt(c.req.param('id'));

  const checkIn = await c.env.DB.prepare(`
    SELECT * FROM check_ins WHERE id = ? AND client_user_id = ?
  `).bind(checkInId, payload.sub).first();

  if (!checkIn) {
    return c.json({ error: 'Check-in not found' }, 404);
  }

  if (checkIn.status !== 'pending') {
    return c.json({ error: 'Check-in already completed or missed' }, 400);
  }

  // Verify we're within the 5-minute window
  const now = Date.now();
  const deadline = Date.parse(checkIn.deadline_at);
  const windowStart = deadline - (5 * 60 * 1000); // 5 minutes before

  if (now < windowStart) {
    return c.json({ error: 'Check-in window not open yet' }, 400);
  }

  if (now > deadline) {
    return c.json({ error: 'Check-in window closed' }, 400);
  }

  const checkedInAt = new Date().toISOString();

  await c.env.DB.prepare(`
    UPDATE check_ins 
    SET status = 'completed', checked_in_at = ?
    WHERE id = ?
  `).bind(checkedInAt, checkInId).run();

  return c.json({ success: true, checkedInAt });
});
```

---

## 5. Cron Job Setup (Missed Check-In Detection)

### 5.1 Configure Cron in `wrangler.toml`

Add this to your `backend/wrangler.toml`:

```toml
[triggers]
crons = ["*/5 * * * *"]  # Every 5 minutes
```

### 5.2 Scheduled Handler in `index.ts`

Add this export to `backend/index.ts`:

```typescript
export default {
  fetch: app.fetch,
  
  // Cron job handler
  async scheduled(event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    ctx.waitUntil(handleMissedCheckIns(env));
  },
};

async function handleMissedCheckIns(env: Bindings) {
  const now = new Date();
  const oneMinuteAgo = new Date(now.getTime() - 60 * 1000).toISOString(); // 1-minute grace period

  // Find all pending check-ins with deadline passed
  const missedCheckIns = await env.DB.prepare(`
    SELECT 
      c.*,
      u.name as client_name,
      s.admin_user_id,
      s.id as session_id
    FROM check_ins c
    JOIN users u ON c.client_user_id = u.id
    JOIN sessions s ON c.session_id = s.id
    WHERE c.status = 'pending' 
    AND c.deadline_at < ?
  `).bind(oneMinuteAgo).all();

  if (missedCheckIns.results.length === 0) {
    console.log('No missed check-ins detected');
    return;
  }

  // Mark as missed
  const updateBatch = missedCheckIns.results.map((checkIn) =>
    env.DB.prepare(`
      UPDATE check_ins SET status = 'missed' WHERE id = ?
    `).bind(checkIn.id)
  );

  await env.DB.batch(updateBatch);

  // Send push notifications to admins
  for (const checkIn of missedCheckIns.results) {
    await sendMissedCheckInNotification(env, checkIn);
    
    // Create next interval check-in record
    await createNextCheckIn(env, checkIn);
  }

  // Check for sessions exceeding 8 hours and end them
  await endExpiredSessions(env);
}

async function sendMissedCheckInNotification(env: Bindings, checkIn: any) {
  // Get admin's push token
  const device = await env.DB.prepare(`
    SELECT expo_push_token FROM user_devices 
    WHERE user_id = ? AND expo_push_token IS NOT NULL
    LIMIT 1
  `).bind(checkIn.admin_user_id).first();

  if (!device?.expo_push_token) {
    console.log(`No push token for admin ${checkIn.admin_user_id}`);
    return;
  }

  const message = {
    to: device.expo_push_token,
    sound: 'default',
    title: 'Missed Check-In',
    body: `${checkIn.client_name} missed check-in at ${new Date(checkIn.deadline_at).toLocaleTimeString()}`,
    data: { checkInId: checkIn.id, sessionId: checkIn.session_id },
  };

  // Send to Expo Push API
  const response = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(message),
  });

  if (!response.ok) {
    console.error('Failed to send notification:', await response.text());
  }
}

async function createNextCheckIn(env: Bindings, missedCheckIn: any) {
  // Get session to calculate next interval
  const session = await env.DB.prepare(`
    SELECT * FROM sessions WHERE id = ?
  `).bind(missedCheckIn.session_id).first();

  if (!session || session.status !== 'active') {
    return; // Session ended, don't create more check-ins
  }

  const nextIntervalNumber = missedCheckIn.interval_number + 1;
  const intervalMs = session.interval_minutes * 60 * 1000;
  const nextDeadline = new Date(Date.parse(missedCheckIn.deadline_at) + intervalMs).toISOString();

  await env.DB.prepare(`
    INSERT INTO check_ins (session_id, client_user_id, interval_number, deadline_at, status)
    VALUES (?, ?, ?, ?, 'pending')
  `).bind(
    missedCheckIn.session_id,
    missedCheckIn.client_user_id,
    nextIntervalNumber,
    nextDeadline
  ).run();
}

async function endExpiredSessions(env: Bindings) {
  const eightHoursAgo = new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString();

  const expiredSessions = await env.DB.prepare(`
    SELECT id FROM sessions 
    WHERE status = 'active' AND started_at < ?
  `).bind(eightHoursAgo).all();

  if (expiredSessions.results.length === 0) return;

  const batch = expiredSessions.results.map((session) =>
    env.DB.prepare(`
      UPDATE sessions SET status = 'ended', ended_at = ? WHERE id = ?
    `).bind(new Date().toISOString(), session.id)
  );

  await env.DB.batch(batch);

  console.log(`Ended ${expiredSessions.results.length} expired sessions`);
}
```

### 5.3 Test Cron Locally

You can't test actual cron triggers locally, but you can trigger the handler manually:

```bash
curl -X POST http://localhost:8787/__scheduled
```

Or add a test endpoint:

```typescript
app.post('/test/cron', async (c) => {
  await handleMissedCheckIns(c.env);
  return c.json({ success: true });
});
```

---

## 6. Frontend Integration (Expo)

### 6.1 Request Push Permissions

Add to `App.tsx` or a setup screen:

```typescript
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

async function registerForPushNotifications() {
  if (!Device.isDevice) {
    alert('Push notifications only work on physical devices');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    alert('Push notification permission denied');
    return null;
  }

  const token = (await Notifications.getExpoPushTokenAsync()).data;
  
  // Set notification handler
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  return token;
}

// After login, register device
async function registerDevice() {
  const token = await registerForPushNotifications();
  const deviceId = await getDeviceId(); // From AsyncStorage or generate UUID
  
  await api.post('/api/device/register', {
    deviceId,
    expoPushToken: token,
  });
}
```

### 6.2 Client Check-In Flow

```typescript
// Polling function (call every 10-15 seconds when session active)
async function pollCheckInStatus() {
  const response = await api.get('/api/checkins/current');
  const { session, checkIn } = response.data;

  if (!session) {
    // No active session
    setSessionState('NO_SESSION');
    return;
  }

  if (!checkIn) {
    // Session exists but no check-in record for this user (shouldn't happen)
    return;
  }

  const now = Date.now();
  const deadline = Date.parse(checkIn.deadline_at);
  const windowStart = deadline - (5 * 60 * 1000);

  if (checkIn.status === 'completed') {
    setSessionState('CHECKED_IN');
  } else if (checkIn.status === 'missed') {
    setSessionState('MISSED');
  } else if (now >= windowStart && now <= deadline) {
    setSessionState('WINDOW_OPEN'); // Enable check-in button
  } else if (now < windowStart) {
    setSessionState('WAITING'); // Show countdown
  } else {
    setSessionState('WINDOW_CLOSED'); // Deadline passed, wait for server to mark as missed
  }
}

// Check-in button handler
async function handleCheckIn(checkInId: number) {
  try {
    await api.post(`/api/checkins/${checkInId}/complete`);
    alert('Checked in successfully!');
    pollCheckInStatus(); // Refresh
  } catch (error) {
    alert('Check-in failed: ' + error.message);
  }
}
```

### 6.3 Admin Dashboard Flow

```typescript
async function startSession(intervalMinutes: number) {
  // Create session
  const createResp = await api.post('/api/sessions/create', { intervalMinutes });
  const { sessionId } = createResp.data;

  // Start session
  await api.post(`/api/sessions/${sessionId}/start`);
  
  alert('Session started!');
  pollSessionStatus();
}

async function stopSession(sessionId: number) {
  await api.post(`/api/sessions/${sessionId}/stop`);
  alert('Session stopped!');
}

async function pollSessionStatus() {
  const response = await api.get('/api/sessions/current');
  const { session, checkIns } = response.data;

  if (!session) {
    setSessionState('NO_SESSION');
    return;
  }

  // Group check-ins by client
  const clientStatus = groupBy(checkIns, 'client_user_id');
  setDashboardData({ session, clientStatus });
}
```

---

## 7. Edge Cases & Solutions

### 7.1 Timing Edge Cases

**Race Condition at Deadline:**
- Cron has 1-minute grace period before marking as missed
- Client has until deadline + 60 seconds to submit

**Session Ends During Window:**
- Client polls session status; if `ended`, immediately hide check-in button
- Server stops creating new check-in records when session status = 'ended'

**Empty Session (No Clients):**
- Admin dashboard shows "Waiting for clients to join..." if no check-ins exist

### 7.2 User & Device Edge Cases

**Notification Denial:**
- After permission denial, show persistent banner: "⚠️ Notifications disabled. Keep app open."
- Store permission status in AsyncStorage

**App Reinstallation:**
- Generate new `deviceId` on reinstall
- User must log in again (existing JWT flow handles this)
- Push token automatically re-registered on login

**App Crash / Force Quit:**
- On app launch, call `/api/checkins/current` to restore state
- Timer recalculated from server's `deadline_at` timestamp

### 7.3 Network Edge Cases

**No Network During Check-In:**
- Show spinner on button press
- If request fails (network error), re-enable button + show toast: "Failed. Check connection and retry."

**Admin Offline (Starting/Stopping):**
- Show loading state on button press
- If request fails, show alert + don't change local state

**Realtime Disconnect (N/A - we poll instead):**
- Polling handles this naturally; no persistent connection

### 7.4 Notification Edge Cases

**Push Delivery Failure:**
- Log errors in cron handler
- Consider retries (send 2x with 1-minute delay)

**Multiple Devices per User:**
- Current schema: one push token per device_id
- Send notification to all devices: modify query to get all tokens for `user_id`

---

## 8. Testing Checklist

### Backend Tests

```bash
cd backend
bun test
```

Test coverage needed:

- [ ] Session creation with valid/invalid intervals
- [ ] Session start creates check-in records for all clients
- [ ] Check-in completion within window succeeds
- [ ] Check-in before window fails
- [ ] Check-in after deadline fails
- [ ] Cron marks missed check-ins correctly
- [ ] Cron creates next interval check-ins
- [ ] Sessions end after 8 hours
- [ ] Admin can stop session manually

### Frontend Tests

Manual testing scenarios:

- [ ] Push permission request flow
- [ ] Device registration after login
- [ ] Client sees countdown timer
- [ ] Check-in button enables during 5-minute window
- [ ] Check-in button disabled outside window
- [ ] Client receives push notification when window opens
- [ ] Admin sees real-time client status (via polling)
- [ ] Admin receives push when client misses check-in
- [ ] Session end clears client UI

---

## 9. Deployment Steps

### Step 1: Deploy Database Changes

```bash
cd backend

# Apply migrations to production
bun wrangler d1 migrations apply edge-app-db --remote
```

### Step 2: Deploy Worker with Cron

```bash
# Deploy updated Worker
bun run deploy
```

Cloudflare automatically enables the cron trigger from `wrangler.toml`.

### Step 3: Verify Cron is Active

Check Cloudflare Dashboard → Workers → Your Worker → Triggers → Cron Triggers

You should see: `*/5 * * * *` (every 5 minutes)

### Step 4: Monitor Logs

```bash
bun wrangler tail
```

Watch for cron execution logs every 5 minutes.

### Step 5: Update Frontend Environment

```bash
cd frontend

# Update .env with production API URL if not already set
# EXPO_PUBLIC_API_URL=https://hono-edge-backend.bucurenciu-cristian.workers.dev

# Build and deploy
eas build --platform all
```

---

## 10. Monitoring & Observability

### Key Metrics to Track

1. **Cron Execution Success Rate**
   - Log every cron run: start time, missed check-ins found, notifications sent
   - Alert if cron fails to run for >10 minutes

2. **Push Notification Delivery**
   - Log Expo API response codes
   - Track delivery failures per user

3. **Check-In Completion Rate**
   - Calculate per session: completed / total expected
   - Track per client: missed count over time

4. **Session Duration**
   - Track average session length
   - Alert if sessions frequently hit 8-hour limit (might need adjustment)

### Logging Best Practices

```typescript
// In cron handler
console.log(`[CRON] Started at ${new Date().toISOString()}`);
console.log(`[CRON] Found ${missedCheckIns.results.length} missed check-ins`);
console.log(`[CRON] Sent ${notificationsSent} notifications`);
console.log(`[CRON] Ended ${expiredSessions.results.length} expired sessions`);
```

### Error Tracking

Consider adding:
- Sentry for backend error tracking
- Sentry for frontend error tracking
- Custom logging to Cloudflare Workers Analytics

---

## 11. Future Enhancements (Post-MVP)

- [ ] Historical session data (archive completed sessions)
- [ ] Multi-admin support (multiple simultaneous sessions)
- [ ] Custom notification messages per admin
- [ ] Client check-in history view
- [ ] Admin analytics dashboard (average response time, reliability score)
- [ ] Configurable window duration (currently hardcoded to 5 minutes)
- [ ] Manual check-in reminders (admin can ping specific client)
- [ ] Geolocation check-in verification
- [ ] Voice/video check-in (using WebRTC)

---

## 12. Summary

This implementation plan provides:

✅ **Separate database tables** for session/check-in logic  
✅ **Cloudflare Workers Cron** for missed check-in detection (every 5 minutes)  
✅ **Expo Push Notifications** for client alerts and admin notifications  
✅ **8-hour session limit** with auto-expiration  
✅ **No real-time sync** - polling + push notifications  
✅ **Complete API endpoints** for admin and client flows  
✅ **Edge case handling** for offline, crashes, and permission denials  
✅ **Migration workflow** using Drizzle + Wrangler  
✅ **Testing checklist** for validation  
✅ **Deployment steps** for Cloudflare + Expo  

**Next Steps:**
1. Run migrations locally and test schema
2. Implement API endpoints incrementally (device registration → session management → check-ins)
3. Add cron handler and test with manual trigger
4. Build frontend UI (admin dashboard + client check-in screen)
5. Test end-to-end flow locally
6. Deploy to production and monitor

Good luck, Cristian! Let me know if you need clarification on any section. 🚀
