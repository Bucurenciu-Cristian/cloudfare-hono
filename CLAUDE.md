# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a full-stack authentication boilerplate using **Cloudflare Workers** edge runtime with **Hono** framework, **D1** serverless database, and **Expo** React Native mobile app. The architecture features JWT authentication, Role-Based Access Control (RBAC), and bcrypt password hashing.

## Technology Stack

- **Backend**: Cloudflare Workers (V8 isolate runtime), Hono web framework, D1 (SQLite), Drizzle ORM
- **Frontend**: Expo (React Native), TypeScript, expo-secure-store for encrypted token storage
- **Package Manager**: **Bun** (always use `bun` commands, not npm/yarn)

## Project Structure

```
.
├── backend/              # Cloudflare Workers + Hono API
│   ├── index.ts          # Main application with auth routes and middleware
│   ├── src/db/schema.ts  # Drizzle ORM schema definitions
│   ├── drizzle/          # Database migrations (generated)
│   ├── wrangler.toml     # Cloudflare Worker configuration
│   └── .dev.vars         # Local environment variables (not committed)
│
└── frontend/             # Expo React Native app
    ├── App.tsx           # Main UI with login and protected route examples
    ├── src/services/api.ts  # API service layer with authenticated fetch wrapper
    ├── .env              # Environment variables (local dev)
    └── eas.json          # Expo Application Services configuration
```

## Common Commands

### Backend Development

```bash
cd backend

# Start local development server (with D1 local database)
bun run dev

# Deploy to Cloudflare Workers (production)
bun run deploy

# Run tests
bun test

# Generate new migration from schema changes
bun drizzle-kit generate

# Apply migrations to local D1 database
bun wrangler d1 migrations apply edge-app-db --local

# Apply migrations to production D1 database
bun wrangler d1 migrations apply edge-app-db --remote

# Execute SQL file on local database (for seeding)
bun wrangler d1 execute edge-app-db --local --file=./seed.sql

# Set production secret (JWT_SECRET)
bun wrangler secret put JWT_SECRET

# Generate TypeScript types for Cloudflare bindings
bun run cf-typegen
```

### Frontend Development

```bash
cd frontend

# Start Expo development server
bun start

# Start with Android emulator
bun run android

# Start with iOS simulator
bun run ios

# Start web version
bun run web
```

## Architecture Patterns

### Backend: Edge-Native Serverless

The backend runs on Cloudflare's global edge network using V8 isolates (not containers), providing near-zero cold starts. Key architectural patterns:

1. **Typed Hono Context**: Custom `Bindings` and `Variables` types ensure type safety for D1 database and JWT payloads throughout the application
2. **Middleware Chaining**: JWT verification middleware (`jwt()`) runs on `/api/*` routes, followed by role-specific gates (e.g., `adminGate`)
3. **Internal D1 Binding**: Database communication happens within Cloudflare's network (no external TCP connections), eliminating connection latency
4. **Defense-in-Depth Security**: Token signature verification + role claim validation at the edge

### Frontend: Secure Token Storage

The Expo app uses platform-native secure storage:

1. **SecureStore Integration**: Tokens stored in iOS Keychain / Android Keystore (hardware-backed encryption)
2. **API Service Singleton**: `src/services/api.ts` wraps fetch calls, automatically injecting `Authorization` headers
3. **Environment-Based Configuration**: API URLs configured via `.env` for local/production environments

### Authentication Flow

1. User submits credentials to `POST /auth/login`
2. Backend verifies email/password using bcrypt (`compareSync`)
3. Backend generates JWT with payload: `{ sub: userId, role: "admin"|"user", exp: timestamp }`
4. Frontend stores token in SecureStore
5. Subsequent requests include `Authorization: Bearer <token>` header
6. Backend middleware verifies token signature and injects payload into context
7. Role-specific middleware (e.g., `adminGate`) checks payload claims

## Database Management

### Schema Changes Workflow

When modifying the database schema:

1. Edit `backend/src/db/schema.ts`
2. Generate migration: `bun drizzle-kit generate`
3. Review generated SQL in `drizzle/migrations/`
4. Apply to local: `bun wrangler d1 migrations apply edge-app-db --local`
5. Test changes locally
6. Apply to production: `bun wrangler d1 migrations apply edge-app-db --remote`

### Current Schema

The `users` table implements RBAC:

- `id`: Auto-increment primary key
- `email`: Unique identifier for authentication
- `password`: Bcrypt-hashed password (using `bcrypt-edge`)
- `role`: Enum `'admin' | 'user'` for access control
- `name`: Optional display name
- `createdAt`: Timestamp

### Seeding Data

Test accounts are seeded via `seed.sql`:

- **Admin**: `admin@example.com` / `admin123` (full access)
- **User**: `user@example.com` / `user123` (limited access)

**Important**: Passwords are hashed using bcrypt before insertion. Use `rehash-passwords.ts` script if re-seeding with plain text.

## API Endpoints

### Public Endpoints

- `GET /ping` - Health check (returns status and timestamp)
- `POST /auth/login` - Authentication (body: `{ email, password }`, returns `{ token, role }`)

### Protected Endpoints (Require JWT)

- `GET /api/profile` - User profile (any authenticated user)
- `GET /api/admin/dashboard` - Admin dashboard with user statistics (admin only)
- `GET /api/admin/users` - List all users (admin only)

### Adding New Protected Routes

```typescript
// Any authenticated user
app.get('/api/resource', (c) => {
  const payload = c.get('jwtPayload');  // Type: JwtPayload
  // ...
});

// Admin-only route
app.get('/api/admin/resource', adminGate, async (c) => {
  // Only reachable if payload.role === 'admin'
});
```

## Environment Configuration

### Backend Environment Variables

**Local Development** (`backend/.dev.vars`):
```env
JWT_SECRET=your_local_secret_here
```

**Production** (Cloudflare Secret):
```bash
bun wrangler secret put JWT_SECRET
# Enter secret when prompted
```

### Frontend Environment Variables

**Local Development** (`frontend/.env`):
```env
# For local backend (iOS Simulator)
EXPO_PUBLIC_API_URL=http://localhost:8787

# For Android Emulator (use special IP)
# EXPO_PUBLIC_API_URL=http://10.0.2.2:8787

# For physical device (replace with your machine's IP)
# EXPO_PUBLIC_API_URL=http://192.168.1.50:8787
```

**Production** (`frontend/eas.json`):
API URL already configured for deployed worker: `https://hono-edge-backend.bucurenciu-cristian.workers.dev`

## Deployment

### Backend (Cloudflare Workers)

```bash
cd backend

# Set production JWT secret (first time only)
bun wrangler secret put JWT_SECRET

# Apply migrations to production database
bun wrangler d1 migrations apply edge-app-db --remote

# Seed production data (if needed)
bun wrangler d1 execute edge-app-db --remote --file=./seed.sql

# Deploy to Cloudflare edge
bun run deploy
```

Deployment URL: `https://hono-edge-backend.<your-subdomain>.workers.dev`

### Frontend (Expo/EAS)

```bash
cd frontend

# Build for production (iOS + Android)
eas build --platform all

# Or publish update to existing build
eas update --branch production
```

## Development Troubleshooting

### Backend Issues

**Yarn PnP Conflict**: If you encounter Yarn Plug'n'Play errors when running `wrangler dev`:
```bash
# Temporarily move global Yarn PnP file
mv ~/.pnp.cjs ~/.pnp.cjs.backup
```

**Database Not Found**: Ensure database is created and `database_id` in `wrangler.toml` matches:
```bash
bun wrangler d1 list  # Check existing databases
```

**Migration Errors**: Reset local database if migrations are corrupted:
```bash
rm -rf backend/.wrangler
bun wrangler d1 migrations apply edge-app-db --local
```

### Frontend Issues

**Cannot Connect to Backend**:

1. Check `EXPO_PUBLIC_API_URL` in `.env`
2. For Android Emulator, use `10.0.2.2` instead of `localhost`
3. For physical devices, ensure device and computer are on same network
4. Backend must be accessible from network (run `bun run dev` with `--host 0.0.0.0` if needed)

**Network Request Freezing**: May be due to keep-alive issues. Check that backend CORS is configured correctly and allowing `Authorization` header.

**Token Not Persisting**: Verify `expo-secure-store` is installed and imported correctly. On iOS, Keychain access is automatic; on Android, ensure app has proper permissions.

## Security Considerations

### Current Implementation

- ✅ **Password Hashing**: Uses `bcrypt-edge` for production-ready password hashing
- ✅ **Secure Token Storage**: Expo SecureStore (iOS Keychain / Android Keystore)
- ✅ **JWT Expiration**: Tokens expire after 1 hour
- ✅ **CORS Configuration**: Configured for cross-origin requests
- ✅ **Role-Based Access**: Admin routes protected by `adminGate` middleware

### Production Hardening Checklist

Before deploying to production with real users:

- [ ] Use strong, randomly generated `JWT_SECRET` (32+ characters)
- [ ] Restrict CORS origins to specific domains (not `*`)
- [ ] Implement refresh tokens for extended sessions
- [ ] Add rate limiting to `/auth/login` endpoint
- [ ] Add input validation with Zod schemas
- [ ] Implement password reset flow
- [ ] Add comprehensive error logging and monitoring
- [ ] Set up alerting for authentication failures
- [ ] Review and test all error paths

## Testing

The project uses **Vitest** with Cloudflare's Workers test pool for backend testing:

```bash
cd backend
bun test
```

Test configuration: `vitest.config.mts` (uses `@cloudflare/vitest-pool-workers`)

### Writing Tests

Tests run in the same V8 isolate environment as production Workers, ensuring high fidelity. Access D1 database and environment bindings directly in tests.

## Key Technical Constraints

1. **No Node.js APIs**: Workers run in a V8 isolate (not full Node.js). Use Web Standard APIs only. `nodejs_compat` flag enables some compatibility, but avoid `fs`, `net`, `process.exit`, etc.

2. **D1 Internal Binding**: Database accessed via `c.env.DB` binding (not TCP connection). No connection pooling needed.

3. **Cold Start Optimization**: V8 isolates provide near-zero cold starts, but avoid large dependencies or synchronous blocking operations.

4. **SecureStore Platform Differences**: iOS uses Keychain, Android uses Keystore. Both provide encryption, but Android may require unlock PIN on some devices.

5. **Environment Variable Prefix**: Expo requires `EXPO_PUBLIC_` prefix for client-accessible variables. Never store server secrets with this prefix.

## Architecture Decision Records

### Why Cloudflare D1 over Neon/Turso?

D1 provides internal bindings (zero latency to Worker), native migration support via Wrangler, and zero egress fees within Cloudflare network. Sufficient for CRUD workloads without complex PostgreSQL features.

### Why Hono over Express?

Hono is designed for edge runtimes, uses Web Standard Request/Response (not proprietary wrappers), has minimal bundle size (<14kB), and provides excellent TypeScript inference. Express requires heavy polyfills for Workers environment.

### Why bcrypt-edge over bcrypt/argon2?

Standard `bcrypt` requires native bindings (incompatible with Workers). `bcrypt-edge` is a pure JavaScript/WASM implementation optimized for edge runtimes while maintaining bcrypt compatibility.

### Why Expo SecureStore over AsyncStorage?

AsyncStorage stores data unencrypted. SecureStore uses platform-native secure enclaves (iOS Keychain, Android Keystore) with hardware-backed encryption, essential for storing authentication tokens.
