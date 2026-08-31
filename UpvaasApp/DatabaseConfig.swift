import Foundation

public enum SSLMode: String {
    case disable = "disable"
    case allow = "allow"
    case prefer = "prefer"
    case require = "require"
    case verifyCA = "verify-ca"
    case verifyFull = "verify-full"
}

public struct DatabaseConfig {
    public var host: String
    public var port: Int
    public var username: String
    public var password: String
    public var database: String
    
    // Custom Certificate Authority Support
    public var sslMode: SSLMode
    public var rootCAPath: String?
    
    public init(host: String = "localhost", port: Int = 3306, username: String, password: String, database: String, sslMode: SSLMode = .disable, rootCAPath: String? = nil) throws {
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.database = database
        self.sslMode = sslMode
        self.rootCAPath = rootCAPath
        
        try validate()
    }
    
    public func validate() throws {
        if let rootCAPath = rootCAPath {
            let fileManager = FileManager.default
            let path = resolvePath(rootCAPath)
            if !fileManager.fileExists(atPath: path) {
                throw DatabaseError.invalidCertificatePath("Root CA file not found at path: \(path)")
            }
        }
    }
    
    public func resolvePath(_ path: String) -> String {
        // Resolve certificate file paths reliably across different deployment environments
        let standardPath = (path as NSString).expandingTildeInPath
        if standardPath.hasPrefix("/") {
            return standardPath
        } else {
            // Assume relative to bundle resource path if not absolute
            if let bundlePath = Bundle.main.resourcePath {
                return (bundlePath as NSString).appendingPathComponent(standardPath)
            }
            return standardPath
        }
    }
}

public enum DatabaseError: Error {
    case invalidCertificatePath(String)
    case connectionFailed(String)
}
