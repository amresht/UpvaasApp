//
//  DeviceModels.swift
//  UpvaasApp
//

import Foundation

public struct DeviceRegisterRequest: Encodable {
    public let device_id: String
    public let device_name: String?
    public let model: String?
    public let os_version: String?
    public let app_version: String?

    public init(
        device_id: String,
        device_name: String? = nil,
        model: String? = nil,
        os_version: String? = nil,
        app_version: String? = nil
    ) {
        self.device_id = device_id
        self.device_name = device_name
        self.model = model
        self.os_version = os_version
        self.app_version = app_version
    }
}

public struct DeviceModel: Decodable {
    public let device_id: String
    public let device_name: String?
    public let model: String?
    public let os_version: String?
    public let app_version: String?
    public let is_trusted: Bool?
    public let last_seen_at: String?
}

public struct DeviceTrustResponse: Decodable {
    public let message: String?
    public let device_id: String
    public let is_trusted: Bool
}

public struct DeviceRemoveResponse: Decodable {
    public let message: String?
    public let device_id: String
}
