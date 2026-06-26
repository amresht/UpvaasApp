# iOS Auth API — Fastify + MariaDB + Redis

Production-grade authentication API for iOS apps with full MFA support.

---

## Stack

| Layer    | Technology                              |
|----------|-----------------------------------------|
| Runtime  | Node.js 22, Fastify 4                   |
| Database | MariaDB 11 (connection pool via mysql2) |
| Cache    | Redis 7 (ioredis)                       |
| Auth     | JWT (access 15 min) + Refresh (30 days) |
| Hashing  | Argon2id (passwords), bcrypt (OTPs)     |
| TOTP     | otplib (RFC 6238, compatible with Authy / Google Authenticator) |
| Encryption | AES-256-GCM (TOTP secrets at rest)    |

---

## Quick Start

```bash
# 1. Clone & install
npm install

# 2. Configure
cp .env.example .env
# Edit .env with your secrets

# 3. Start infrastructure
docker compose up mariadb redis -d

# 4. Run dev server
npm run dev
```

Or run everything in Docker:
```bash
docker compose up --build
```

---

## API Reference

### Auth  (`/auth`)

| Method | Path                      | Auth | Description                              |
|--------|---------------------------|------|------------------------------------------|
| POST   | `/auth/register`          | —    | Create account                           |
| POST   | `/auth/login`             | —    | Login (returns tokens or MFA challenge)  |
| POST   | `/auth/refresh`           | —    | Rotate refresh token                     |
| POST   | `/auth/logout`            | JWT  | Revoke session                           |
| GET    | `/auth/me`                | JWT  | Get current user profile                 |
| POST   | `/auth/password/change`   | JWT  | Change password (requires current)       |
| POST   | `/auth/password/reset-request` | — | Request password reset email        |
| POST   | `/auth/password/reset`    | —    | Complete password reset with token       |

### MFA  (`/mfa`)

| Method | Path                         | Auth | Description                          |
|--------|------------------------------|------|--------------------------------------|
| POST   | `/mfa/verify`                | —    | Complete MFA challenge after login   |
| POST   | `/mfa/totp/enroll`           | JWT  | Begin TOTP enrollment → returns QR   |
| POST   | `/mfa/totp/confirm`          | JWT  | Confirm TOTP with first token        |
| DELETE | `/mfa/totp`                  | JWT  | Remove TOTP                          |
| POST   | `/mfa/otp/request`           | JWT  | Send SMS/email OTP                   |
| POST   | `/mfa/backup-codes/generate` | JWT  | Regenerate backup codes (10 codes)   |
| GET    | `/mfa/status`                | JWT  | List enrolled MFA methods            |

### Devices  (`/devices`)

| Method | Path                        | Auth | Description               |
|--------|-----------------------------|------|---------------------------|
| GET    | `/devices`                  | JWT  | List registered devices   |
| POST   | `/devices/register`         | JWT  | Register / update device  |
| POST   | `/devices/:deviceId/trust`  | JWT  | Mark device as trusted    |
| DELETE | `/devices/:deviceId`        | JWT  | Remove device             |

### Health

```
GET /health
→ { status: "ok", mariadb: "ok", redis: "ok" }
```

---

## Login Flow

### Without MFA
```
POST /auth/login  →  { access_token, refresh_token }
```

### With MFA enabled
```
POST /auth/login
  →  { mfa_required: true, challenge_id: "uuid" }

  [user enters TOTP / OTP / backup code]

POST /mfa/verify  { challenge_id, code, method_type: "totp" }
  →  { access_token, refresh_token }
```

---

## Security Notes

- TOTP secrets are **AES-256-GCM encrypted** before DB storage.
- Passwords use **Argon2id** (memory-hard, resistant to GPU attacks).
- Refresh tokens are stored only as **SHA-256 hashes** (never plaintext).
- OTP codes are stored only as **Argon2 hashes** in Redis with TTL.
- Failed logins trigger **progressive lockout** (configurable via `.env`).
- Revoked JWTs are tracked in Redis until their natural expiry.
- All auth events are written to `auth_audit_log`.

---

## Redis Key Namespace

| Pattern                      | Purpose                         | TTL        |
|------------------------------|---------------------------------|------------|
| `otp:attempts:{uid}:{purpose}` | OTP rate-limit counter        | 10 min     |
| `otp:value:{uid}:{purpose}`  | Hashed OTP value                | 10 min     |
| `auth:fails:{uid}`           | Failed login counter            | 30 min     |
| `jwt:bl:{jti}`               | Blacklisted access token        | ~1 h       |
| `rt:{hash}`                  | Refresh token cache             | 30 days    |
| `mfa:pending:{challengeId}`  | Pending MFA challenge           | 5 min      |
| `dev:trusted:{uid}:{devId}`  | Trusted device cache            | 30 days    |
