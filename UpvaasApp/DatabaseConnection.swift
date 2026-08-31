import Foundation

// Mocking the underlying MariaDB driver
public class MariaDBDriver {
    public static let shared = MariaDBDriver()
    
    public func registerCertificate(caPath: String) {
        print("Registering custom certificate with underlying driver at path: \(caPath)")
    }
    
    public func connect(connectionString: String) throws {
        print("Connecting to MariaDB with connection string: \(connectionString)")
        // Simulating connection logic
        if connectionString.contains("sslMode=verify-full") && !connectionString.contains("sslRootCert=") {
            throw DatabaseError.connectionFailed("SSL Mode verify-full requires a Root CA.")
        }
    }
}

public class DatabaseManager {
    public let config: DatabaseConfig
    
    public init(config: DatabaseConfig) {
        self.config = config
    }
    
    public func generateConnectionString() -> String {
        var baseString = "mariadb://\(config.username):\(config.password)@\(config.host):\(config.port)/\(config.database)"
        
        var queryParams = [String]()
        
        if config.sslMode != .disable {
            queryParams.append("sslMode=\(config.sslMode.rawValue)")
            
            if let caPath = config.rootCAPath {
                let resolvedPath = config.resolvePath(caPath)
                queryParams.append("sslRootCert=\(resolvedPath)")
            }
        }
        
        if !queryParams.isEmpty {
            baseString += "?" + queryParams.joined(separator: "&")
        }
        
        return baseString
    }
    
    public func connect() throws {
        // Requirement 3: The database connection logic must register the custom certificate with the underlying driver before connecting.
        if config.sslMode != .disable, let caPath = config.rootCAPath {
            let resolvedPath = config.resolvePath(caPath)
            MariaDBDriver.shared.registerCertificate(caPath: resolvedPath)
        }
        
        let connectionString = generateConnectionString()
        try MariaDBDriver.shared.connect(connectionString: connectionString)
        print("Successfully established connection to the database.")
    }
}
