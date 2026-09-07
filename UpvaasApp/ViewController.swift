//
//  ViewController.swift
//  UpvaasApp
//

import UIKit

class ViewController: UIViewController {

    private let authService = AuthService.shared
    private let keychain = KeychainManager.shared

    override func viewDidLoad() {
        super.viewDidLoad()
        setupUI()
        performAuthFlowDemo()
    }

    private func setupUI() {
        view.backgroundColor = .systemBackground
        let label = UILabel()
        label.text = "Upvaas Auth Module Demo"
        label.textAlignment = .center
        label.font = .boldSystemFont(ofSize: 20)
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)

        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])
    }

    private func performAuthFlowDemo() {
        Task {
            do {
                // 1. Health check
                let health = try await authService.checkHealth()
                print("[Upvaas Demo] Server Health Status: \(health.status)")

                // 2. Perform Register & Login Demo
                let demoEmail = "demo_\(Int(Date().timeIntervalSince1970))@example.com"
                let demoPassword = "Password123!"

                print("[Upvaas Demo] Registering user: \(demoEmail)")
                _ = try await authService.register(
                    email: demoEmail,
                    password: demoPassword,
                    fullName: "Demo iOS User"
                )

                print("[Upvaas Demo] Logging in user...")
                let loginResult = try await authService.login(
                    email: demoEmail,
                    password: demoPassword,
                    deviceId: "ios-device-uuid-123"
                )

                switch loginResult {
                case .success(let response):
                    print("[Upvaas Demo] Login successful! Tokens stored in Keychain.")
                    print("[Upvaas Demo] Access Token in Keychain: \(keychain.accessToken != nil)")
                    print("[Upvaas Demo] Refresh Token in Keychain: \(keychain.refreshToken != nil)")

                    // 3. Fetch authenticated user profile
                    let profile = try await authService.fetchProfile()
                    print("[Upvaas Demo] Fetched user profile: \(profile.email)")

                    // 4. Register current device
                    _ = try await authService.registerDevice(
                        deviceId: "ios-device-uuid-123",
                        deviceName: "iPhone 15 Pro",
                        model: "iPhone16,1",
                        osVersion: "17.4",
                        appVersion: "1.0.0"
                    )
                    print("[Upvaas Demo] Device registered successfully.")

                    // 5. Logout & wipe tokens
                    try await authService.logout()
                    print("[Upvaas Demo] Logged out. Tokens cleared from Keychain: \(keychain.accessToken == nil)")

                case .mfaRequired(let challengeId):
                    print("[Upvaas Demo] MFA required for challenge: \(challengeId)")
                }

            } catch {
                print("[Upvaas Demo] Auth flow completed or API not reachable: \(error)")
            }
        }
    }
}
