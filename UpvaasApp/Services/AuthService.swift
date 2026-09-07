//
//  AuthService.swift
//  UpvaasApp
//

import Foundation

public enum LoginResult {
    case success(AuthResponse)
    case mfaRequired(challengeId: String)
}

public class AuthService: @unchecked Sendable {
    public static let shared = AuthService()

    private let apiClient: APIClient
    private let keychain: KeychainManager
    private let jsonEncoder = JSONEncoder()

    public init(apiClient: APIClient = .shared, keychain: KeychainManager = .shared) {
        self.apiClient = apiClient
        self.keychain = keychain
    }

    public var isAuthenticated: Bool {
        return keychain.accessToken != nil
    }

    // MARK: - Registration & Login
    public func register(
        email: String,
        password: String,
        fullName: String? = nil,
        phone: String? = nil
    ) async throws -> RegisterResponse {
        let dto = RegisterRequest(email: email, password: password, full_name: fullName, phone: phone)
        let body = try jsonEncoder.encode(dto)
        let endpoint = Endpoint(
            path: "/auth/register",
            method: .post,
            body: body,
            requiresAuth: false
        )
        return try await apiClient.request(endpoint)
    }

    public func login(
        email: String,
        password: String,
        deviceId: String? = nil
    ) async throws -> LoginResult {
        let dto = LoginRequest(
            email: email,
            password: password,
            device_id: deviceId,
            device_name: "iPhone",
            model: "iPhone",
            os_version: "17.0",
            app_version: "1.0.0"
        )
        let body = try jsonEncoder.encode(dto)
        let endpoint = Endpoint(
            path: "/auth/login",
            method: .post,
            body: body,
            requiresAuth: false
        )

        let response: AuthResponse = try await apiClient.request(endpoint)

        if response.mfa_required == true, let challengeId = response.challenge_id {
            return .mfaRequired(challengeId: challengeId)
        }

        if let accessToken = response.access_token, let refreshToken = response.refresh_token {
            keychain.saveTokenPair(accessToken: accessToken, refreshToken: refreshToken)
        }

        return .success(response)
    }

    public func verifyMfa(
        challengeId: String,
        code: String,
        methodType: String = "totp"
    ) async throws -> AuthResponse {
        let dto = MfaVerifyRequest(challenge_id: challengeId, code: code, method_type: methodType)
        let body = try jsonEncoder.encode(dto)
        let endpoint = Endpoint(
            path: "/mfa/verify",
            method: .post,
            body: body,
            requiresAuth: false
        )

        let response: AuthResponse = try await apiClient.request(endpoint)
        if let accessToken = response.access_token, let refreshToken = response.refresh_token {
            keychain.saveTokenPair(accessToken: accessToken, refreshToken: refreshToken)
        }
        return response
    }

    public func logout() async throws {
        let currentRefreshToken = keychain.refreshToken
        let dto = RefreshRequest(refresh_token: currentRefreshToken ?? "")
        let body = try? jsonEncoder.encode(dto)

        let endpoint = Endpoint(
            path: "/auth/logout",
            method: .post,
            body: body,
            requiresAuth: true
        )

        do {
            let _: MessageResponse = try await apiClient.request(endpoint)
        } catch {
            // Ignore server logout errors, proceed to wipe local credentials
        }

        keychain.clearTokens()
    }

    public func fetchProfile() async throws -> UserProfile {
        let endpoint = Endpoint(
            path: "/auth/me",
            method: .get,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    // MARK: - MFA Methods
    public func getMfaStatus() async throws -> MfaStatusResponse {
        let endpoint = Endpoint(
            path: "/mfa/status",
            method: .get,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    public func enrollTotp(friendlyName: String? = nil) async throws -> TotpEnrollResponse {
        let dto = TotpEnrollRequest(friendly_name: friendlyName)
        let body = try jsonEncoder.encode(dto)
        let endpoint = Endpoint(
            path: "/mfa/totp/enroll",
            method: .post,
            body: body,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    public func confirmTotp(token: String) async throws -> TotpConfirmResponse {
        let dto = TotpConfirmRequest(token: token)
        let body = try jsonEncoder.encode(dto)
        let endpoint = Endpoint(
            path: "/mfa/totp/confirm",
            method: .post,
            body: body,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    public func deleteTotp() async throws -> MessageResponse {
        let endpoint = Endpoint(
            path: "/mfa/totp",
            method: .delete,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    // MARK: - Devices
    public func registerDevice(
        deviceId: String,
        deviceName: String? = nil,
        model: String? = nil,
        osVersion: String? = nil,
        appVersion: String? = nil
    ) async throws -> DeviceModel {
        let dto = DeviceRegisterRequest(
            device_id: deviceId,
            device_name: deviceName,
            model: model,
            os_version: osVersion,
            app_version: appVersion
        )
        let body = try jsonEncoder.encode(dto)
        let endpoint = Endpoint(
            path: "/devices/register",
            method: .post,
            body: body,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    public func listDevices() async throws -> [DeviceModel] {
        let endpoint = Endpoint(
            path: "/devices",
            method: .get,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    public func trustDevice(deviceId: String) async throws -> DeviceTrustResponse {
        let endpoint = Endpoint(
            path: "/devices/\(deviceId)/trust",
            method: .post,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    public func removeDevice(deviceId: String) async throws -> DeviceRemoveResponse {
        let endpoint = Endpoint(
            path: "/devices/\(deviceId)",
            method: .delete,
            requiresAuth: true
        )
        return try await apiClient.request(endpoint)
    }

    // MARK: - Health
    public func checkHealth() async throws -> HealthResponse {
        let endpoint = Endpoint(
            path: "/health",
            method: .get,
            requiresAuth: false
        )
        return try await apiClient.request(endpoint)
    }
}
