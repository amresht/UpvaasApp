//
//  APIClient.swift
//  UpvaasApp
//

import Foundation

/// Thread-safe actor to synchronize concurrent token refresh operations.
private actor RefreshActor {
    private var refreshTask: Task<Bool, Error>?

    func performRefresh(using client: APIClient) async throws -> Bool {
        if let existingTask = refreshTask {
            return try await existingTask.value
        }

        let task = Task<Bool, Error> {
            defer { refreshTask = nil }
            return try await client.executeRefreshTokenCall()
        }

        refreshTask = task
        return try await task.value
    }
}

public class APIClient: @unchecked Sendable {
    public static let shared = APIClient()

    public let baseURL: URL
    private let session: URLSession
    private let keychain: KeychainManager
    private let jsonEncoder: JSONEncoder
    private let jsonDecoder: JSONDecoder
    private let refreshActor = RefreshActor()

    public init(
        baseURL: URL = URL(string: "http://localhost:3000")!,
        session: URLSession = .shared,
        keychain: KeychainManager = .shared
    ) {
        self.baseURL = baseURL
        self.session = session
        self.keychain = keychain
        self.jsonEncoder = JSONEncoder()
        self.jsonDecoder = JSONDecoder()
    }

    // MARK: - Generic Request Method
    public func request<T: Decodable>(_ endpoint: APIEndpoint) async throws -> T {
        let urlRequest = try buildURLRequest(for: endpoint)
        let (data, response) = try await session.data(for: urlRequest)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.networkError(NSError(domain: "InvalidHTTPResponse", code: -1))
        }

        // ── 401 Unauthorized Interceptor & Auto-Refresh ──────────────────────
        if httpResponse.statusCode == 401 && endpoint.requiresAuth {
            let refreshed = try await refreshActor.performRefresh(using: self)
            if refreshed {
                // Retry original request with fresh access token
                let retryRequest = try buildURLRequest(for: endpoint)
                let (retryData, retryResponse) = try await session.data(for: retryRequest)
                guard let retryHttpResponse = retryResponse as? HTTPURLResponse else {
                    throw APIError.networkError(NSError(domain: "InvalidHTTPResponse", code: -1))
                }

                if (200...299).contains(retryHttpResponse.statusCode) {
                    return try parseResponse(data: retryData)
                } else {
                    throw parseError(from: retryData, statusCode: retryHttpResponse.statusCode)
                }
            } else {
                keychain.clearTokens()
                throw APIError.unauthorized
            }
        }

        if (200...299).contains(httpResponse.statusCode) {
            return try parseResponse(data: data)
        } else {
            throw parseError(from: data, statusCode: httpResponse.statusCode)
        }
    }

    // MARK: - Internal Token Refresh Execution
    fileprivate func executeRefreshTokenCall() async throws -> Bool {
        guard let currentRefreshToken = keychain.refreshToken else {
            keychain.clearTokens()
            return false
        }

        let refreshEndpoint = Endpoint(
            path: "/auth/refresh",
            method: .post,
            headers: ["Content-Type": "application/json"],
            body: try? jsonEncoder.encode(RefreshRequest(refresh_token: currentRefreshToken)),
            requiresAuth: false
        )

        do {
            let refreshURLRequest = try buildURLRequest(for: refreshEndpoint)
            let (data, response) = try await session.data(for: refreshURLRequest)

            guard let httpResponse = response as? HTTPURLResponse, httpResponse.statusCode == 200 else {
                keychain.clearTokens()
                return false
            }

            let result: RefreshResponse = try parseResponse(data: data)
            keychain.saveTokenPair(accessToken: result.access_token, refreshToken: result.refresh_token)
            return true
        } catch {
            keychain.clearTokens()
            return false
        }
    }

    // MARK: - Helper Methods
    private func buildURLRequest(for endpoint: APIEndpoint) throws -> URLRequest {
        var fullURL = baseURL.appendingPathComponent(endpoint.path)

        if let queryItems = endpoint.queryItems, !queryItems.isEmpty {
            var components = URLComponents(url: fullURL, resolvingAgainstBaseURL: false)
            components?.queryItems = queryItems
            if let url = components?.url {
                fullURL = url
            }
        }

        var urlRequest = URLRequest(url: fullURL)
        urlRequest.httpMethod = endpoint.method.rawValue
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")

        if let headers = endpoint.headers {
            for (key, value) in headers {
                urlRequest.setValue(value, forHTTPHeaderField: key)
            }
        }

        if endpoint.requiresAuth, let accessToken = keychain.accessToken {
            urlRequest.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }

        urlRequest.httpBody = endpoint.body

        return urlRequest
    }

    private func parseResponse<T: Decodable>(data: Data) throws -> T {
        if T.self == MessageResponse.self && data.isEmpty {
            return MessageResponse(message: "Success") as! T
        }
        do {
            return try jsonDecoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingFailed(error)
        }
    }

    private func parseError(from data: Data, statusCode: Int) -> APIError {
        if statusCode == 401 {
            return APIError.unauthorized
        }

        if let decodedError = try? jsonDecoder.decode(ErrorResponse.self, from: data) {
            let msg = decodedError.message ?? decodedError.error ?? "HTTP \(statusCode)"
            return APIError.serverError(statusCode: statusCode, message: msg)
        }

        let rawString = String(data: data, encoding: .utf8) ?? "Unknown server response"
        return APIError.serverError(statusCode: statusCode, message: rawString)
    }
}
