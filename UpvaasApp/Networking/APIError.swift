//
//  APIError.swift
//  UpvaasApp
//

import Foundation

public enum APIError: Error, LocalizedError, CustomStringConvertible {
    case invalidURL
    case encodingFailed
    case decodingFailed(Error)
    case serverError(statusCode: Int, message: String)
    case unauthorized
    case networkError(Error)
    case noData
    case tokenRefreshFailed

    public var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid URL requested."
        case .encodingFailed:
            return "Failed to encode request payload."
        case .decodingFailed(let error):
            return "Failed to parse server response: \(error.localizedDescription)"
        case .serverError(let statusCode, let message):
            return "Server error (\(statusCode)): \(message)"
        case .unauthorized:
            return "Authentication required. Please log in again."
        case .networkError(let error):
            return "Network connection error: \(error.localizedDescription)"
        case .noData:
            return "No data received from server."
        case .tokenRefreshFailed:
            return "Session expired. Unable to refresh tokens."
        }
    }

    public var description: String {
        return errorDescription ?? "Unknown API Error"
    }
}

public struct ErrorResponse: Codable {
    public let error: String?
    public let message: String?
    public let details: [ValidationErrorDetail]?
}

public struct ValidationErrorDetail: Codable {
    public let instancePath: String?
    public let schemaPath: String?
    public let keyword: String?
    public let message: String?
}
