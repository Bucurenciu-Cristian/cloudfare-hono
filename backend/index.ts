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

export default app;
