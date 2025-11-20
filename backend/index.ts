// ABOUTME: Main Hono application with JWT authentication and RBAC
// ABOUTME: Implements login, protected routes, and admin-only endpoints with bcrypt password hashing

import { Hono } from "hono";
import { cors } from "hono/cors";
import { sign, verify } from "hono/jwt";
import { jwt } from "hono/jwt";
import { drizzle } from "drizzle-orm/d1";
import { users } from "./src/db/schema";
import { eq } from "drizzle-orm";
import { hashSync, compareSync } from "bcrypt-edge";

// Define the Environment bindings
type Bindings = {
  DB: D1Database;
  JWT_SECRET: string;
};

// Define the shape of the JWT Payload
type JwtPayload = {
  sub: string;
  role: "admin" | "user";
  exp: number;
};

// Inject variables into Hono Context
type Variables = {
  jwtPayload: JwtPayload;
};

// Initialize App with generic types
const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// CORS middleware - allow all origins for MVP
app.use(
  "/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  }),
);

// Health check endpoint
app.get("/ping", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Login endpoint - issues JWT tokens
app.post("/auth/login", async (c) => {
  try {
    const body = await c.req.json();
    const db = drizzle(c.env.DB);

    // Query the database
    const result = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email))
      .get();

    // Validate user exists
    if (!result) {
      return c.json({ error: "Invalid credentials" }, 401);
    }

    // Verify password using bcrypt
    const isValidPassword = compareSync(body.password, result.password);
    if (!isValidPassword) {
      return c.json({ error: "Invalid credentials" }, 401);
    }

    // Construct JWT Payload
    const payload: JwtPayload = {
      sub: String(result.id),
      role: result.role as "admin" | "user",
      exp: Math.floor(Date.now() / 1000) + 60 * 60, // 1 hour expiration
    };

    // Sign the token
    const token = await sign(payload, c.env.JWT_SECRET);

    return c.json({
      token,
      role: result.role,
      user: {
        id: result.id,
        email: result.email,
        name: result.name,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// Middleware to verify Admin status
const adminGate = async (c: any, next: any) => {
  const payload = c.get("jwtPayload") as JwtPayload;
  if (payload.role !== "admin") {
    return c.json({ error: "Forbidden: Insufficient Permissions" }, 403);
  }
  await next();
};

// Apply JWT verification middleware to all /api routes
app.use("/api/*", async (c, next) => {
  const jwtMiddleware = jwt({ secret: c.env.JWT_SECRET });
  return jwtMiddleware(c, next);
});

// Protected Route: User Level
app.get("/api/profile", (c) => {
  const payload = c.get("jwtPayload") as JwtPayload;
  return c.json({
    message: `Welcome User ${payload.sub}`,
    role: payload.role,
    userId: payload.sub,
  });
});

// Device Registration Endpoint
app.post('/api/device/register', async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;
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

// Protected Route: Admin Level
app.get("/api/admin/dashboard", adminGate, async (c) => {
  const db = drizzle(c.env.DB);
  const allUsers = await db.select().from(users).all();

  return c.json({
    status: "Admin Access Verified",
    userCount: allUsers.length,
    roster: allUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      createdAt: u.createdAt,
    })),
  });
});

// List all users (admin only)
app.get("/api/admin/users", adminGate, async (c) => {
  const db = drizzle(c.env.DB);
  const allUsers = await db.select().from(users).all();

  return c.json({
    users: allUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      createdAt: u.createdAt,
    })),
  });
});

// Session Management Endpoints (Admin Only)

// Create a new session
app.post('/api/sessions/create', adminGate, async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;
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

// Start a session
app.post('/api/sessions/:id/start', adminGate, async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;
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

  const batch = clients.results.map((client: any) =>
    c.env.DB.prepare(`
      INSERT INTO check_ins (session_id, client_user_id, interval_number, deadline_at, status)
      VALUES (?, ?, 1, ?, 'pending')
    `).bind(sessionId, client.id, firstDeadline)
  );

  await c.env.DB.batch(batch);

  return c.json({ success: true, startedAt: now });
});

// Stop a session
app.post('/api/sessions/:id/stop', adminGate, async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;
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

// Get current active session with client status
app.get('/api/sessions/current', adminGate, async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;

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

// Client Check-In Endpoints

// Get current check-in status for client
app.get('/api/checkins/current', async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;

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

// Complete a check-in
app.post('/api/checkins/:id/complete', async (c) => {
  const payload = c.get('jwtPayload') as JwtPayload;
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

// Test endpoint for manual cron trigger
app.post('/test/cron', async (c) => {
  await handleMissedCheckIns(c.env);
  return c.json({ success: true, message: 'Cron handler executed' });
});

// Cron Job Helper Functions

async function handleMissedCheckIns(env: Bindings) {
  const now = new Date();
  const oneMinuteAgo = new Date(now.getTime() - 60 * 1000).toISOString(); // 1-minute grace period

  // Find all pending check-ins with deadline passed
  const missedCheckIns = await env.DB.prepare(`
    SELECT 
      c.*,
      u.name as client_name,
      s.admin_user_id,
      s.id as session_id,
      s.interval_minutes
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
  const updateBatch = missedCheckIns.results.map((checkIn: any) =>
    env.DB.prepare(`
      UPDATE check_ins SET status = 'missed' WHERE id = ?
    `).bind(checkIn.id)
  );

  await env.DB.batch(updateBatch);

  // Send push notifications to admins and create next interval check-ins
  for (const checkIn of missedCheckIns.results) {
    await sendMissedCheckInNotification(env, checkIn);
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
  const intervalMs = missedCheckIn.interval_minutes * 60 * 1000;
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

  const batch = expiredSessions.results.map((session: any) =>
    env.DB.prepare(`
      UPDATE sessions SET status = 'ended', ended_at = ? WHERE id = ?
    `).bind(new Date().toISOString(), session.id)
  );

  await env.DB.batch(batch);

  console.log(`Ended ${expiredSessions.results.length} expired sessions`);
}

// Export Worker with Cron Handler
export default {
  fetch: app.fetch,
  
  // Cron job handler
  async scheduled(event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    ctx.waitUntil(handleMissedCheckIns(env));
  },
};
