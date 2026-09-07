//
//  AuthModels.swift
//  UpvaasApp
//

import Foundation

// MARK: - Register
public struct RegisterRequest: Encodable {
    public let email: String
    public let password: String
    public let full_name: String?
    public let phone: String?

    public init(email: String, password: String, full_name: String? = nil, phone: String? = nil) {
        self.email = email
        self.password = password
        self.full_name = full_name
        self.phone = phone
    }
}

public struct RegisterResponse: Decodable {
    public let user_id: Int
    public let email: String
    public let message: String?
}

// MARK: - Login
public struct LoginRequest: Encodable {
    public let email: String
    public let password: String
    public let device_id: String?
    public let device_name: String?
    public let model: String?
    public let os_version: String?
    public let app_version: String?

    public init(
        email: String,
        password: String,
        device_id: String? = nil,
        device_name: String? = nil,
        model: String? = nil,
        os_version: String? = nil,
        app_version: String? = nil
    ) {
        self.email = email
        self.password = password
        self.device_id = device_id
        self.device_name = device_name
        self.model = model
        self.os_version = os_version
        self.app_version = app_version
    }
}

public struct AuthResponse: Decodable {
    public let access_token: String?
    public let refresh_token: String?
    public let mfa_required: Bool?
    public let challenge_id: String?
}

// MARK: - Refresh
public struct RefreshRequest: Encodable {
    public let refresh_token: String

    public init(refresh_token: String) {
        self.refresh_token = refresh_token
    }
}

public struct RefreshResponse: Decodable {
    public let access_token: String
    public let refresh_token: String
}

// MARK: - User Profile
public struct UserProfile: Decodable {
    public let user_id: Int
    public let email: String
    public let full_name: String?
    public let phone_number: String?
    public let is_email_verified: Bool
    public let created_at: String?
}

// MARK: - Password Management
public struct PasswordChangeRequest: Encodable {
    public let current_password: String
    public let new_password: String

    public init(current_password: String, new_password: String) {
        self.current_password = current_password
        self.new_password = new_password
    }
}

public struct PasswordResetRequest: Encodable {
    public let email: String

    public init(email: String) {
        self.email = email
    }
}

public struct PasswordResetConfirmRequest: Encodable {
    public let reset_token: String
    public let new_password: String

    public init(reset_token: String, new_password: String) {
        self.reset_token = reset_token
        self.new_password = new_password
    }
}

public struct MessageResponse: Decodable {
    public let message: String?
}
