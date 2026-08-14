-- =========================================================
-- BodyFast-style Mobile App Database Schema (MySQL 8.0+)
-- Covers: Users/Auth, Fasting Timer & History, Weight Tracking,
--         Water Logging, Fasting Plans/Programs, Subscriptions & Payments
-- =========================================================

CREATE DATABASE IF NOT EXISTS bodyfast_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE bodyfast_db;

SET FOREIGN_KEY_CHECKS = 0;

-- =========================================================
-- 1. USERS & AUTHENTICATION
-- =========================================================

CREATE TABLE users (
    user_id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email               VARCHAR(255) NOT NULL UNIQUE,
    phone_number        VARCHAR(20)  NULL UNIQUE,
    password_hash       VARCHAR(255) NULL,         -- NULL if social-login only
    auth_provider        ENUM('local','google','apple','facebook') NOT NULL DEFAULT 'local',
    provider_user_id     VARCHAR(255) NULL,         -- ID from social provider
    full_name            VARCHAR(150) NULL,
    gender               ENUM('male','female','other','prefer_not_to_say') DEFAULT 'prefer_not_to_say',
    date_of_birth        DATE NULL,
    height_cm            DECIMAL(5,2) NULL,
    activity_level       ENUM('sedentary','light','moderate','active','very_active') DEFAULT 'moderate',
    timezone             VARCHAR(64) DEFAULT 'UTC',
    unit_preference       ENUM('metric','imperial') DEFAULT 'metric',
    profile_image_url    VARCHAR(500) NULL,
    is_active            BOOLEAN DEFAULT TRUE,
    is_email_verified     BOOLEAN DEFAULT FALSE,
    last_login_at         DATETIME NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_email (email),
    INDEX idx_users_provider (auth_provider, provider_user_id)
) ENGINE=InnoDB;

-- Refresh / session tokens for mobile auth
CREATE TABLE user_sessions (
    session_id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             BIGINT UNSIGNED NOT NULL,
    refresh_token        VARCHAR(512) NOT NULL UNIQUE,
    device_id            VARCHAR(255) NULL,
    device_type          ENUM('ios','android','web') NULL,
    push_token            VARCHAR(255) NULL,         -- for push notifications
    ip_address            VARCHAR(45) NULL,
    expires_at            DATETIME NOT NULL,
    created_at            DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_sessions_user (user_id)
) ENGINE=InnoDB;

-- User personal goals (weight goal, fasting goal hours, water goal ml, etc.)
CREATE TABLE user_goals (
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
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_goals_user (user_id)
) ENGINE=InnoDB;

-- =========================================================
-- 2. FASTING PLANS / PROGRAMS (catalog of methods like 16:8, 18:6, 5:2, OMAD)
-- =========================================================

CREATE TABLE fasting_plans (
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
CREATE TABLE fasting_programs (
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
CREATE TABLE program_days (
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
CREATE TABLE user_program_enrollments (
    enrollment_id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                  BIGINT UNSIGNED NOT NULL,
    program_id               BIGINT UNSIGNED NOT NULL,
    start_date                DATE NOT NULL,
    current_day               INT DEFAULT 1,
    status                    ENUM('active','completed','abandoned') DEFAULT 'active',
    created_at                DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (program_id) REFERENCES fasting_programs(program_id),
    INDEX idx_enrollment_user (user_id)
) ENGINE=InnoDB;

-- User's default/preferred plan (for quick-start timer)
CREATE TABLE user_plan_preferences (
    user_id                  BIGINT UNSIGNED PRIMARY KEY,
    preferred_plan_id         BIGINT UNSIGNED NULL,
    updated_at                 DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (preferred_plan_id) REFERENCES fasting_plans(plan_id)
) ENGINE=InnoDB;

-- =========================================================
-- 3. FASTING TIMER / SESSIONS (the core feature)
-- =========================================================

CREATE TABLE fasting_sessions (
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
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES fasting_plans(plan_id),
    INDEX idx_sessions_user_start (user_id, start_time),
    INDEX idx_sessions_status (status)
) ENGINE=InnoDB;

-- =========================================================
-- TRIGGERS FOR FASTING SESSIONS
-- =========================================================

DELIMITER //

CREATE TRIGGER before_fasting_sessions_insert
BEFORE INSERT ON fasting_sessions
FOR EACH ROW
BEGIN
    IF NEW.status = 'running' AND EXISTS (
        SELECT 1 
        FROM fasting_sessions 
        WHERE user_id = NEW.user_id AND status = 'running'
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'User already has an active fasting session';
    END IF;
END //

CREATE TRIGGER before_fasting_sessions_update
BEFORE UPDATE ON fasting_sessions
FOR EACH ROW
BEGIN
    IF NEW.status = 'running' AND EXISTS (
        SELECT 1 
        FROM fasting_sessions 
        WHERE user_id = NEW.user_id AND status = 'running' AND session_id <> NEW.session_id
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'User already has an active fasting session';
    END IF;
END //

DELIMITER ;

-- Optional: stages metadata (fat burning, ketosis, autophagy) tied to elapsed hours,
-- used to show progress visuals during a running fast
CREATE TABLE fasting_stages (
    stage_id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    stage_name               VARCHAR(100) NOT NULL,        -- e.g. "Fat Burning"
    starts_at_hour             DECIMAL(4,1) NOT NULL,        -- hours since fast start
    description               TEXT NULL,
    icon_url                  VARCHAR(500) NULL
) ENGINE=InnoDB;

-- =========================================================
-- 4. WEIGHT / BODY TRACKING
-- =========================================================

CREATE TABLE weight_logs (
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
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY uq_user_log_date (user_id, logged_at),  -- one canonical entry per day
    INDEX idx_weight_user_date (user_id, logged_at)
) ENGINE=InnoDB;

-- =========================================================
-- 5. WATER LOGGING
-- =========================================================

CREATE TABLE water_logs (
    water_log_id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                    BIGINT UNSIGNED NOT NULL,
    amount_ml                   INT NOT NULL,
    logged_at                   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    drink_type                  ENUM('water','tea','coffee_black','sparkling_water','other') DEFAULT 'water',
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_water_user_date (user_id, logged_at)
) ENGINE=InnoDB;

-- =========================================================
-- 6. SUBSCRIPTIONS & PAYMENTS
-- =========================================================

CREATE TABLE subscription_plans (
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

CREATE TABLE user_subscriptions (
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
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (sub_plan_id) REFERENCES subscription_plans(sub_plan_id),
    INDEX idx_user_sub_user (user_id),
    INDEX idx_user_sub_status (status)
) ENGINE=InnoDB;

CREATE TABLE payment_transactions (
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
