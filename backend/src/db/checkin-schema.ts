// ABOUTME: Database schema for check-in monitoring system with sessions and push notifications
// ABOUTME: Defines user devices, sessions, and check-ins tables for periodic monitoring

import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { users } from './schema';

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

export type UserDevice = typeof userDevices.$inferSelect;
export type NewUserDevice = typeof userDevices.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type CheckIn = typeof checkIns.$inferSelect;
export type NewCheckIn = typeof checkIns.$inferInsert;
