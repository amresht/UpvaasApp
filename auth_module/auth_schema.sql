-- =========================================================
-- iOS Auth API Database Schema (MariaDB / MySQL 8.0+)
-- =========================================================

CREATE DATABASE IF NOT EXISTS ios_auth
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE ios_auth;

SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS users (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid                 VARCHAR(36) NOT NULL UNIQUE,
    email                VARCHAR(255) NOT NULL UNIQUE,
    phone                VARCHAR(20) NULL UNIQUE,
    password_hash        VARCHAR(255) NULL,
    auth_provider        ENUM('local','google','apple','facebook') NOT NULL DEFAULT 'local',
    provider_user_id     VARCHAR(255) NULL,
    full_name            VARCHAR(150) NULL,
    gender               ENUM('male','female','other','prefer_not_to_say') DEFAULT 'prefer_not_to_say',
    date_of_birth        DATE NULL,
    height_cm            DECIMAL(5,2) NULL,
    activity_level       ENUM('sedentary','light','moderate','active','very_active') DEFAULT 'moderate',
    timezone             VARCHAR(64) DEFAULT 'UTC',
    unit_preference      ENUM('metric','imperial') DEFAULT 'metric',
    profile_image_url    VARCHAR(500) NULL,
    is_active            BOOLEAN DEFAULT TRUE,
    is_email_verified    BOOLEAN DEFAULT FALSE,
    is_locked            BOOLEAN DEFAULT FALSE,
    locked_until         DATETIME NULL,
    failed_login_count   INT DEFAULT 0,
    mfa_enabled          BOOLEAN DEFAULT FALSE,
    last_login_at        DATETIME NULL,
    deleted_at           DATETIME NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_email (email),
    INDEX idx_users_provider (auth_provider, provider_user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    device_id            VARCHAR(255) NULL,
    refresh_token_hash   VARCHAR(255) NOT NULL UNIQUE,
    mfa_verified         TINYINT DEFAULT 0,
    mfa_method_id        BIGINT UNSIGNED NULL,
    is_active            TINYINT DEFAULT 1,
    expires_at           DATETIME NOT NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_sessions_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_devices (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    device_id            VARCHAR(255) NOT NULL,
    device_name          VARCHAR(255) NULL,
    model                VARCHAR(255) NULL,
    os_version           VARCHAR(100) NULL,
    app_version          VARCHAR(100) NULL,
    is_trusted           BOOLEAN DEFAULT FALSE,
    last_seen_at         DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_user_device (user_id, device_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_audit_log (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NULL,
    event_type           VARCHAR(100) NOT NULL,
    metadata             JSON NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    token_hash           VARCHAR(255) NOT NULL,
    is_used              BOOLEAN DEFAULT FALSE,
    expires_at           DATETIME NOT NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mfa_methods (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    method_type          ENUM('totp', 'sms', 'email', 'backup_code') NOT NULL,
    totp_secret          VARCHAR(512) NULL,
    friendly_name        VARCHAR(255) NULL,
    is_primary           BOOLEAN DEFAULT FALSE,
    is_verified          BOOLEAN DEFAULT FALSE,
    last_used_at         DATETIME NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_user_method (user_id, method_type)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS otp_challenges (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    otp_hash             VARCHAR(255) NOT NULL,
    purpose              VARCHAR(100) NOT NULL,
    destination          VARCHAR(255) NULL,
    expires_at           DATETIME NOT NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mfa_backup_codes (
    id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id              BIGINT UNSIGNED NOT NULL,
    code_hash            VARCHAR(255) NOT NULL,
    used_at              DATETIME NULL,
    created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;
