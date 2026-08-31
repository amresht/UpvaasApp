const AWS = require('aws-sdk');
const bcrypt = require('bcrypt');
const fs = require('fs');

// Requirement 1: Utility for hashing and verifying passwords using the bcrypt algorithm
class CryptoUtil {
  static async hashPassword(password) {
    if (!password) throw new Error("Password is required");
    try {
      const saltRounds = 10; // cost factor
      const hash = await bcrypt.hash(password, saltRounds);
      return hash;
    } catch (error) {
      console.error("Error hashing password"); // preventing logging raw password
      throw new Error("Hashing failed");
    }
  }

  static async verifyPassword(password, hash) {
    if (!password || !hash) throw new Error("Password and hash are required");
    try {
      const match = await bcrypt.compare(password, hash);
      return match;
    } catch (error) {
      console.error("Error verifying password");
      throw new Error("Verification failed");
    }
  }
}

// Requirement 2 & 4: Retrieve database connection details from AWS Secrets Manager
class SecretsManagerUtil {
  constructor(region = 'us-east-1') {
    this.client = new AWS.SecretsManager({ region });
  }

  async getSecret(secretName) {
    try {
      const data = await this.client.getSecretValue({ SecretId: secretName }).promise();
      if ('SecretString' in data) {
        return JSON.parse(data.SecretString);
      } else {
        const buff = Buffer.from(data.SecretBinary, 'base64');
        return JSON.parse(buff.toString('ascii'));
      }
    } catch (error) {
      // Requirement 4: Error handling must prevent the logging of raw secret values
      console.error(`Failed to retrieve secret ${secretName}: ${error.code}`);
      throw new Error("Secret retrieval failed");
    }
  }
}

// Requirement 3: Configuration logic fallback/override prioritizing cloud-managed secrets
class ConfigLoader {
  constructor(secretRegion = 'us-east-1') {
    this.secretsManager = new SecretsManagerUtil(secretRegion);
  }

  async loadConfig(localConfigPath, secretName = null) {
    let config = {};
    
    // Load local config
    if (fs.existsSync(localConfigPath)) {
      try {
        const localData = fs.readFileSync(localConfigPath, 'utf8');
        config = JSON.parse(localData);
      } catch (err) {
        console.error("Failed to load local config");
      }
    }

    // Override with cloud-managed secrets
    if (secretName) {
      try {
        const cloudSecrets = await this.secretsManager.getSecret(secretName);
        if (cloudSecrets) {
          // Merge logic prioritizing cloud secrets
          config.database = {
            ...config.database,
            ...cloudSecrets
          };
        }
      } catch (err) {
        console.error("Could not load cloud secrets, falling back to local configuration where available");
      }
    }

    return config;
  }
}

module.exports = {
  CryptoUtil,
  SecretsManagerUtil,
  ConfigLoader
};
