//
//  KeychainManager.swift
//  UpvaasApp
//

import Foundation
import Security

/// Thread-safe Keychain manager for secure storage of access and refresh tokens.
public final class KeychainManager: @unchecked Sendable {
    public static let shared = KeychainManager()

    private let service: String
    private let accessKey = "com.upvaas.app.access_token"
    private let refreshKey = "com.upvaas.app.refresh_token"

    public init(service: String = "com.upvaas.app") {
        self.service = service
    }

    // MARK: - Access Token
    public var accessToken: String? {
        get { get(key: accessKey) }
        set {
            if let value = newValue {
                _ = save(key: accessKey, value: value)
            } else {
                _ = delete(key: accessKey)
            }
        }
    }

    // MARK: - Refresh Token
    public var refreshToken: String? {
        get { get(key: refreshKey) }
        set {
            if let value = newValue {
                _ = save(key: refreshKey, value: value)
            } else {
                _ = delete(key: refreshKey)
            }
        }
    }

    // MARK: - Helper Token Management
    public func saveTokenPair(accessToken: String, refreshToken: String) {
        self.accessToken = accessToken
        self.refreshToken = refreshToken
    }

    public func clearTokens() {
        _ = delete(key: accessKey)
        _ = delete(key: refreshKey)
    }

    // MARK: - Generic Keychain Operations
    public func save(key: String, value: String) -> Bool {
        guard let data = value.data(using: .utf8) else { return false }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: data
        ]

        SecItemDelete(query as CFDictionary)
        let status = SecItemAdd(query as CFDictionary, nil)
        return status == errSecSuccess
    }

    public func get(key: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)

        guard status == errSecSuccess, let data = item as? Data else {
            return nil
        }

        return String(data: data, encoding: .utf8)
    }

    public func delete(key: String) -> Bool {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]

        let status = SecItemDelete(query as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }
}
