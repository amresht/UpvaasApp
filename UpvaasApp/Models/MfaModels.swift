//
//  MfaModels.swift
//  UpvaasApp
//

import Foundation

public struct MfaVerifyRequest: Encodable {
    public let challenge_id: String
    public let code: String
    public let method_type: String

    public init(challenge_id: String, code: String, method_type: String) {
        self.challenge_id = challenge_id
        self.code = code
        self.method_type = method_type
    }
}

public struct TotpEnrollRequest: Encodable {
    public let friendly_name: String?

    public init(friendly_name: String? = nil) {
        self.friendly_name = friendly_name
    }
}

public struct TotpEnrollResponse: Decodable {
    public let secret: String
    public let qrDataUrl: String
}

public struct TotpConfirmRequest: Encodable {
    public let token: String

    public init(token: String) {
        self.token = token
    }
}

public struct TotpConfirmResponse: Decodable {
    public let message: String?
    public let verified: Bool?
}

public struct OtpRequest: Encodable {
    public let purpose: String?

    public init(purpose: String? = "login_mfa") {
        self.purpose = purpose
    }
}

public struct BackupCodesResponse: Decodable {
    public let backup_codes: [String]
}

public struct MfaStatusResponse: Decodable {
    public let mfa_enabled: Bool
    public let methods: [MfaMethod]?
}

public struct MfaMethod: Decodable {
    public let id: Int
    public let method_type: String
    public let is_verified: Bool
    public let friendly_name: String?
}
