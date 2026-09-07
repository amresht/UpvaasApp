//
//  HealthModels.swift
//  UpvaasApp
//

import Foundation

public struct HealthResponse: Decodable {
    public let status: String
    public let mariadb: String
    public let redis: String
    public let timestamp: String
}
