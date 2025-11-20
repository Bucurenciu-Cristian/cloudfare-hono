# 🔐 Cloudflare Edge Auth MVP

A full-stack authentication boilerplate using **Cloudflare Workers**, **Hono**, **D1**, and **Expo (React Native)**. Features JWT authentication, Role-Based Access Control (RBAC), and secure token storage.

## 🏗️ Tech Stack

### Backend
- **Cloudflare Workers** - Serverless edge compute
- **Hono** - Fast web framework for edge runtimes
- **D1** - Serverless SQLite database
- **Drizzle ORM** - TypeScript ORM for D1
- **JWT** - JSON Web Tokens for authentication

### Frontend
- **Expo** - React Native framework
- **TypeScript** - Type safety
- **SecureStore** - Encrypted token storage

## 📁 Project Structure

```
.
├── backend/           # Cloudflare Workers + Hono API
│   ├── index.ts       # Main application with auth logic
│   ├── src/db/        # Database schema
│   ├── drizzle/       # Database migrations
│   ├── wrangler.toml  # Cloudflare configuration
│   └── .dev.vars      # Local environment variables
│
└── frontend/          # Expo React Native app
    ├── App.tsx        # Main application UI
    ├── src/services/  # API service layer
    └── .env           # Environment configuration
```

## 🚀 Quick Start

### Prerequisites
- **Bun** installed (`curl -fsSL https://bun.sh/install | bash`)
- **Cloudflare account** (free tier works)
- **Node.js 18+** (for Expo)

### Backend Setup

1. **Navigate to backend directory:**
```bash
cd backend
```

2. **Install dependencies:**
```bash
bun install
```

3. **Database is already created and configured!**
   - D1 database: `edge-app-db`
   - Migrations applied locally
   - Seed data loaded (admin and user accounts)

4. **Fix Yarn PnP conflict (IMPORTANT):**
```bash
# Temporarily move or remove the global Yarn PnP file
mv ~/.pnp.cjs ~/.pnp.cjs.backup
```

5. **Start development server:**
```bash
bun run dev
```

The backend will be available at `http://localhost:8787`

### Frontend Setup

1. **Navigate to frontend directory:**
```bash
cd frontend
```

2. **Install dependencies:**
```bash
bun install
```

3. **Start Expo:**
```bash
bun run start
```

4. **Run on device/simulator:**
   - Press `i` for iOS simulator
   - Press `a` for Android emulator
   - Scan QR code with Expo Go app for physical device

## 🔑 Test Credentials

### Admin Account
- **Email:** `admin@example.com`
- **Password:** `admin123`
- **Role:** admin (access to all endpoints)

### User Account
- **Email:** `user@example.com`
- **Password:** `user123`
- **Role:** user (limited access)

## 🛣️ API Endpoints

### Public Endpoints
- `GET /ping` - Health check
- `POST /auth/login` - User authentication

### Protected Endpoints (Require JWT)
- `GET /api/profile` - User profile (any authenticated user)
- `GET /api/admin/dashboard` - Admin dashboard (admin only)
- `GET /api/admin/users` - List all users (admin only)

## 🔧 Configuration

### Backend Environment Variables
Create `backend/.dev.vars`:
```env
JWT_SECRET=your_secret_key_here
```

### Frontend Environment Variables
Edit `frontend/.env`:
```env
# For local development
EXPO_PUBLIC_API_URL=http://localhost:8787

# For Android Emulator
# EXPO_PUBLIC_API_URL=http://10.0.2.2:8787

# For physical device (replace with your IP)
# EXPO_PUBLIC_API_URL=http://192.168.1.50:8787
```

## 🗄️ Database

### Schema
```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  name TEXT,
  created_at INTEGER
);
```

### Migrations
```bash
# Generate new migration
cd backend
bun drizzle-kit generate

# Apply to local database
bun wrangler d1 migrations apply edge-app-db --local

# Apply to production
bun wrangler d1 migrations apply edge-app-db --remote
```

## 🚢 Deployment

### Backend (Cloudflare Workers)
```bash
cd backend

# Set production JWT secret
bun wrangler secret put JWT_SECRET

# Deploy to Cloudflare
bun run deploy
```

### Frontend (Expo/EAS)
```bash
cd frontend

# Build for production
eas build --platform all

# Or publish update
eas update --branch production
```

## 🔒 Security Notes

⚠️ **IMPORTANT:** This is an MVP boilerplate for development. Before production:

1. **Hash passwords** - Replace plain text with `bcrypt` or `argon2`
2. **Secure JWT_SECRET** - Use strong, randomly generated secret
3. **HTTPS only** - Never send tokens over HTTP
4. **Token expiration** - Currently set to 1 hour
5. **Rate limiting** - Add rate limiting to login endpoint
6. **Input validation** - Add comprehensive validation with Zod
7. **CORS configuration** - Restrict to specific origins in production

## 📱 Mobile Development Tips

### Testing on Physical Device
1. Ensure device and computer are on same network
2. Update `EXPO_PUBLIC_API_URL` to your computer's local IP
3. Backend must be accessible from network (not just localhost)

### Android Emulator
- Use `10.0.2.2` instead of `localhost` to reach host machine

### iOS Simulator
- Can use `localhost` directly

## 🐛 Troubleshooting

### Backend won't start (Yarn PnP error)
```bash
# Remove global Yarn PnP configuration
rm ~/.pnp.cjs
# or move it temporarily
mv ~/.pnp.cjs ~/.pnp.cjs.backup
```

### Frontend can't connect to backend
1. Check `EXPO_PUBLIC_API_URL` in `.env`
2. Verify backend is running on correct port
3. For physical devices, use IP address not localhost
4. Check firewall settings

### Database migration errors
```bash
# Reset local database
rm -rf backend/.wrangler
bun wrangler d1 migrations apply edge-app-db --local
```

## 📚 Key Features

✅ JWT-based authentication
✅ Role-Based Access Control (RBAC)
✅ Secure token storage (iOS Keychain / Android Keystore)
✅ Edge-native serverless backend
✅ Type-safe database with Drizzle ORM
✅ Zero cold starts with Cloudflare Workers
✅ Cross-platform mobile app (iOS + Android)
✅ Real-time API response logging

## 🎯 Next Steps

- [ ] Implement password hashing (bcrypt/argon2)
- [ ] Add registration endpoint
- [ ] Implement password reset flow
- [ ] Add refresh tokens
- [ ] Set up production deployment pipeline
- [ ] Add comprehensive error handling
- [ ] Implement rate limiting
- [ ] Add API input validation with Zod
- [ ] Set up monitoring and logging
- [ ] Add unit and integration tests

## 📄 License

MIT

## 🤝 Contributing

This is a boilerplate/starter template. Feel free to fork and customize for your needs!

---

**Built with ❤️ using Cloudflare Workers, Hono, D1, and Expo**
