// ABOUTME: Drizzle Kit configuration for D1 database migrations
// ABOUTME: Defines schema location and output directory for SQL migrations

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle/migrations',
  dialect: 'sqlite',
  driver: 'd1-http',
});
