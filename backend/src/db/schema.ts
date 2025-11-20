// ABOUTME: Database schema definition for users table with RBAC support
// ABOUTME: Uses Drizzle ORM with SQLite for Cloudflare D1 integration

import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  // Security Note: In production, passwords MUST be hashed using bcrypt-ts or argon2
  // For this MVP prototype, we store plain text (DO NOT use in production!)
  password: text('password').notNull(),
  role: text('role', { enum: ['admin', 'user'] }).default('user').notNull(),
  name: text('name'),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

// Re-export check-in monitoring tables
export { userDevices, sessions, checkIns } from './checkin-schema';
export type { UserDevice, NewUserDevice, Session, NewSession, CheckIn, NewCheckIn } from './checkin-schema';
