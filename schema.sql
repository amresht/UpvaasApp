-- =========================================================
-- BodyFast-style Mobile App Database Schema (MySQL 8.0+ / MariaDB 11+)
-- Covers: Users/Auth, MFA, Devices, Sessions, Fasting Timer & History, Weight Tracking,
--         Water Logging, Fasting Plans/Programs, Subscriptions & Payments
-- =========================================================

CREATE DATABASE IF NOT EXISTS bodyfast_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE bodyfast_db;

SET FOREIGN_KEY_CHECKS = 0;

-- =========================================================
-- 1. USERS & AUTHENTICATION
-- =========================================================

CREATE TABLE IF NOT EXISTS users (
    id                 BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid               VARCHAR(36) NOT NULL DEFAULT (UUID()),
    email              VARCHAR(255) NOT NULL UNIQUE,
    phone              VARCHAR(20)  NULL UNIQUE,
    password_hash      VARCHAR(255) NULL,         -- NULL if social-login only
    auth_provider       ENUM('local','google','apple','facebook') NOT NULL DEFAULT 'local',
    provider_user_id    VARCHAR(255) NULL,         -- ID from social provider
    full_name           VARCHAR(150) NULL,
    gender              ENUM('male','female','other','prefer_not_to_say') DEFAULT 'prefer_not_to_say',
    date_of_birth       DATE NULL,
    height_cm           DECIMAL(5,2) NULL,
    activity_level      ENUM('sedentary','light','moderate','active','very_active') DEFAULT 'moderate',
    timezone            VARCHAR(64) DEFAULT 'UTC',
    unit_preference      ENUM('metric','imperial') DEFAULT 'metric',
    profile_image_url   VARCHAR(500) NULL,
    is_active           BOOLEAN DEFAULT TRUE,
    is_email_verified    BOOLEAN DEFAULT FALSE,
    is_locked           BOOLEAN DEFAULT FALSE,
    locked_until        DATETIME NULL,
    failed_login_count  INT UNSIGNED DEFAULT 0,
    mfa_enabled         BOOLEAN DEFAULT FALSE,
    last_login_at        DATETIME NULL,
    deleted_at          DATETIME NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_email (email),
    INDEX idx_users_uuid (uuid),
    INDEX idx_users_provider (auth_provider, provider_user_id)
) ENGINE=InnoDB;

-- Active user login sessions / refresh tokens
CREATE TABLE IF NOT EXISTS sessions (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    device_id           VARCHAR(255) NULL,
    refresh_token_hash  VARCHAR(255) NOT NULL UNIQUE,
    mfa_verified        BOOLEAN DEFAULT FALSE,
    mfa_method_id       BIGINT UNSIGNED NULL,
    is_active           BOOLEAN DEFAULT TRUE,
    expires_at          DATETIME NOT NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_sessions_user (user_id),
    INDEX idx_sessions_refresh (refresh_token_hash)
) ENGINE=InnoDB;

-- Multi-Factor Authentication methods (TOTP, SMS, Email, etc.)
CREATE TABLE IF NOT EXISTS mfa_methods (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    method_type         ENUM('totp', 'sms', 'email', 'backup_code') NOT NULL,
    totp_secret         TEXT NULL,
    is_primary          BOOLEAN DEFAULT FALSE,
    is_verified         BOOLEAN DEFAULT FALSE,
    friendly_name       VARCHAR(100) NULL,
    last_used_at        DATETIME NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_user_method (user_id, method_type)
) ENGINE=InnoDB;

-- OTP challenges for SMS / Email verification
CREATE TABLE IF NOT EXISTS otp_challenges (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    otp_hash            VARCHAR(255) NOT NULL,
    purpose             VARCHAR(50) NOT NULL,
    destination         VARCHAR(255) NULL,
    expires_at          DATETIME NOT NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_otp_user_purpose (user_id, purpose)
) ENGINE=InnoDB;

-- Emergency single-use MFA backup codes
CREATE TABLE IF NOT EXISTS mfa_backup_codes (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    code_hash           VARCHAR(255) NOT NULL,
    used_at             DATETIME NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_backup_user (user_id)
) ENGINE=InnoDB;

-- Password reset tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    token_hash          VARCHAR(255) NOT NULL UNIQUE,
    is_used             BOOLEAN DEFAULT FALSE,
    expires_at          DATETIME NOT NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_reset_token (token_hash)
) ENGINE=InnoDB;

-- Registered user devices
CREATE TABLE IF NOT EXISTS user_devices (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    device_id           VARCHAR(255) NOT NULL,
    device_name         VARCHAR(100) NULL,
    model               VARCHAR(100) NULL,
    os_version          VARCHAR(50) NULL,
    app_version         VARCHAR(50) NULL,
    is_trusted          BOOLEAN DEFAULT FALSE,
    trusted_at          DATETIME NULL,
    last_seen_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_user_device (user_id, device_id)
) ENGINE=InnoDB;

-- Audit logging for security / authentication events
CREATE TABLE IF NOT EXISTS auth_audit_log (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    event_type          VARCHAR(50) NOT NULL,
    metadata            JSON NULL,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_audit_user (user_id),
    INDEX idx_audit_event (event_type)
) ENGINE=InnoDB;

-- User personal goals (weight goal, fasting goal hours, water goal ml, etc.)
CREATE TABLE IF NOT EXISTS user_goals (
    goal_id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    goal_type             ENUM('weight_loss','weight_gain','maintain_weight','muscle_gain','general_health') DEFAULT 'weight_loss',
    starting_weight_kg     DECIMAL(5,2) NULL,
    target_weight_kg       DECIMAL(5,2) NULL,
    target_date           DATE NULL,
    daily_water_goal_ml     INT DEFAULT 2000,
    weekly_fasting_target_hours INT NULL,            -- e.g. total fasting hours/week goal
    created_at            DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_goals_user (user_id)
) ENGINE=InnoDB;

-- =========================================================
-- 2. FASTING PLANS / PROGRAMS (catalog of methods like 16:8, 18:6, 5:2, OMAD)
-- =========================================================

CREATE TABLE IF NOT EXISTS fasting_plans (
    plan_id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    plan_name             VARCHAR(100) NOT NULL,       -- e.g. "16:8", "18:6", "20:4", "5:2", "OMAD"
    description           TEXT NULL,
    fasting_hours          DECIMAL(4,1) NOT NULL,       -- e.g. 16.0
    eating_hours            DECIMAL(4,1) NOT NULL,       -- e.g. 8.0
    difficulty_level        ENUM('beginner','intermediate','advanced') DEFAULT 'beginner',
    is_premium             BOOLEAN DEFAULT FALSE,       -- locked behind subscription
    icon_url               VARCHAR(500) NULL,
    is_active              BOOLEAN DEFAULT TRUE,
    created_at             DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Multi-day structured programs (e.g. "21-Day Beginner Program") that bundle plans + content
CREATE TABLE IF NOT EXISTS fasting_programs (
    program_id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title                  VARCHAR(150) NOT NULL,
    description            TEXT NULL,
    duration_days           INT NOT NULL,
    difficulty_level         ENUM('beginner','intermediate','advanced') DEFAULT 'beginner',
    is_premium              BOOLEAN DEFAULT TRUE,
    cover_image_url          VARCHAR(500) NULL,
    is_active               BOOLEAN DEFAULT TRUE,
    created_at              DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Day-by-day schedule within a program, referencing a fasting_plan for that day
CREATE TABLE IF NOT EXISTS program_days (
    program_day_id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    program_id              BIGINT UNSIGNED NOT NULL,
    day_number               INT NOT NULL,               -- 1, 2, 3...
    plan_id                  BIGINT UNSIGNED NOT NULL,    -- which fasting plan to follow that day
    notes                    TEXT NULL,
    FOREIGN KEY (program_id) REFERENCES fasting_programs(program_id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES fasting_plans(plan_id),
    UNIQUE KEY uq_program_day (program_id, day_number)
) ENGINE=InnoDB;

-- A user enrolling in a program
CREATE TABLE IF NOT EXISTS user_program_enrollments (
    enrollment_id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                  BIGINT UNSIGNED NOT NULL,
    program_id               BIGINT UNSIGNED NOT NULL,
    start_date                DATE NOT NULL,
    current_day               INT DEFAULT 1,
    status                    ENUM('active','completed','abandoned') DEFAULT 'active',
    created_at                DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (program_id) REFERENCES fasting_programs(program_id),
    INDEX idx_enrollment_user (user_id)
) ENGINE=InnoDB;

-- User's default/preferred plan (for quick-start timer)
CREATE TABLE IF NOT EXISTS user_plan_preferences (
    user_id                  BIGINT UNSIGNED PRIMARY KEY,
    preferred_plan_id         BIGINT UNSIGNED NULL,
    updated_at                 DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (preferred_plan_id) REFERENCES fasting_plans(plan_id)
) ENGINE=InnoDB;

-- =========================================================
-- 3. FASTING TIMER / SESSIONS (the core feature)
-- =========================================================

CREATE TABLE IF NOT EXISTS fasting_sessions (
    session_id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                  BIGINT UNSIGNED NOT NULL,
    plan_id                  BIGINT UNSIGNED NULL,        -- chosen plan, NULL if custom
    custom_fasting_hours       DECIMAL(4,1) NULL,           -- if user sets a custom goal duration
    start_time                DATETIME NOT NULL,
    planned_end_time            DATETIME NULL,                -- start_time + goal duration
    end_time                  DATETIME NULL,                -- actual end (NULL while running)
    status                    ENUM('running','completed','broken','cancelled') DEFAULT 'running',
    actual_duration_minutes     INT NULL,                     -- computed when ended
    mood_rating               TINYINT NULL,                 -- 1-5 self-reported mood/energy at end
    notes                     TEXT NULL,
    stage_reached              VARCHAR(100) NULL,            -- e.g. "Fat Burning", "Ketosis", "Autophagy"
    created_at                DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at                DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES fasting_plans(plan_id),
    INDEX idx_sessions_user_start (user_id, start_time),
    INDEX idx_sessions_status (status)
) ENGINE=InnoDB;

-- Stages metadata (fat burning, ketosis, autophagy) tied to elapsed hours
CREATE TABLE IF NOT EXISTS fasting_stages (
    stage_id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    stage_name               VARCHAR(100) NOT NULL,        -- e.g. "Fat Burning"
    starts_at_hour             DECIMAL(4,1) NOT NULL,        -- hours since fast start
    description               TEXT NULL,
    icon_url                  VARCHAR(500) NULL
) ENGINE=InnoDB;

-- =========================================================
-- 4. WEIGHT / BODY TRACKING
-- =========================================================

CREATE TABLE IF NOT EXISTS weight_logs (
    weight_log_id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                  BIGINT UNSIGNED NOT NULL,
    weight_kg                  DECIMAL(5,2) NOT NULL,
    body_fat_percentage        DECIMAL(4,1) NULL,
    muscle_mass_kg             DECIMAL(5,2) NULL,
    bmi                        DECIMAL(4,1) NULL,            -- can be computed/cached
    logged_at                  DATE NOT NULL,
    note                       VARCHAR(255) NULL,
    source                     ENUM('manual','smart_scale','healthkit','google_fit') DEFAULT 'manual',
    created_at                 DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_user_log_date (user_id, logged_at),  -- one canonical entry per day
    INDEX idx_weight_user_date (user_id, logged_at)
) ENGINE=InnoDB;

-- =========================================================
-- 5. WATER LOGGING
-- =========================================================

CREATE TABLE IF NOT EXISTS water_logs (
    water_log_id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                    BIGINT UNSIGNED NOT NULL,
    amount_ml                   INT NOT NULL,
    logged_at                   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    drink_type                  ENUM('water','tea','coffee_black','sparkling_water','other') DEFAULT 'water',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_water_user_date (user_id, logged_at)
) ENGINE=InnoDB;

-- =========================================================
-- 6. SUBSCRIPTIONS & PAYMENTS
-- =========================================================

CREATE TABLE IF NOT EXISTS subscription_plans (
    sub_plan_id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    plan_code                    VARCHAR(50) NOT NULL UNIQUE,   -- e.g. "monthly", "yearly", "lifetime"
    plan_name                    VARCHAR(100) NULL,
    price_amount                 DECIMAL(8,2) NOT NULL,
    currency                     VARCHAR(3) DEFAULT 'USD',
    billing_period                ENUM('monthly','quarterly','yearly','lifetime') NOT NULL,
    trial_period_days              INT DEFAULT 0,
    is_active                    BOOLEAN DEFAULT TRUE,
    created_at                    DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_subscriptions (
    user_subscription_id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                       BIGINT UNSIGNED NOT NULL,
    sub_plan_id                    BIGINT UNSIGNED NOT NULL,
    store                          ENUM('apple_app_store','google_play','stripe','manual') NOT NULL,
    store_transaction_id              VARCHAR(255) NULL,         -- original transaction / purchase token
    status                          ENUM('trialing','active','past_due','cancelled','expired') DEFAULT 'active',
    auto_renew                     BOOLEAN DEFAULT TRUE,
    started_at                      DATETIME NOT NULL,
    current_period_end                DATETIME NOT NULL,
    cancelled_at                    DATETIME NULL,
    created_at                      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at                      DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (sub_plan_id) REFERENCES subscription_plans(sub_plan_id),
    INDEX idx_user_sub_user (user_id),
    INDEX idx_user_sub_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payment_transactions (
    transaction_id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_subscription_id              BIGINT UNSIGNED NOT NULL,
    amount                            DECIMAL(8,2) NOT NULL,
    currency                          VARCHAR(3) DEFAULT 'USD',
    payment_status                    ENUM('succeeded','failed','refunded','pending') DEFAULT 'pending',
    payment_method                    ENUM('apple_iap','google_iap','credit_card','paypal') NOT NULL,
    external_reference_id               VARCHAR(255) NULL,        -- receipt/order ID from store/processor
    paid_at                            DATETIME NULL,
    created_at                          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_subscription_id) REFERENCES user_subscriptions(user_subscription_id) ON DELETE CASCADE,
    INDEX idx_txn_subscription (user_subscription_id)
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;
