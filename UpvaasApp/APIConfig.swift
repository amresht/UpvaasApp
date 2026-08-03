//
//  APIConfig.swift
//  UpvaasApp
//
//  Created by Jules on 03/08/26.
//

import Foundation

struct APIConfig {
    // Standardized base URL for the unified Fastify authentication service
    static let baseURL = URL(string: "http://localhost:3000")!
    
    // Auth Endpoints
    static let register = baseURL.appendingPathComponent("auth/register")
    static let login = baseURL.appendingPathComponent("auth/login")
    static let refresh = baseURL.appendingPathComponent("auth/refresh")
    static let logout = baseURL.appendingPathComponent("auth/logout")
    static let me = baseURL.appendingPathComponent("auth/me")
    static let passwordChange = baseURL.appendingPathComponent("auth/password/change")
    static let passwordResetRequest = baseURL.appendingPathComponent("auth/password/reset-request")
    static let passwordReset = baseURL.appendingPathComponent("auth/password/reset")
    
    // MFA Endpoints
    static let mfaVerify = baseURL.appendingPathComponent("mfa/verify")
    static let mfaStatus = baseURL.appendingPathComponent("mfa/status")
    static let totpEnroll = baseURL.appendingPathComponent("mfa/totp/enroll")
    static let totpConfirm = baseURL.appendingPathComponent("mfa/totp/confirm")
    static let otpRequest = baseURL.appendingPathComponent("mfa/otp/request")
    static let backupCodesGenerate = baseURL.appendingPathComponent("mfa/backup-codes/generate")
    
    // Devices Endpoints
    static let devices = baseURL.appendingPathComponent("devices")
}
