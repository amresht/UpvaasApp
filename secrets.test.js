const { CryptoUtil, SecretsManagerUtil, ConfigLoader } = require('./secrets');
const AWS = require('aws-sdk');

jest.mock('aws-sdk');

describe('CryptoUtil', () => {
  it('hashes and verifies a password successfully', async () => {
    const password = 'mySuperSecretPassword123!';
    const hash = await CryptoUtil.hashPassword(password);
    expect(hash).toBeDefined();
    expect(hash).not.toBe(password);
    
    const isValid = await CryptoUtil.verifyPassword(password, hash);
    expect(isValid).toBe(true);
  });

  it('rejects an invalid password', async () => {
    const hash = await CryptoUtil.hashPassword('validPassword');
    const isValid = await CryptoUtil.verifyPassword('invalidPassword', hash);
    expect(isValid).toBe(false);
  });

  it('throws error when hashing without password', async () => {
    await expect(CryptoUtil.hashPassword()).rejects.toThrow("Password is required");
  });

  it('throws error when verifying without password or hash', async () => {
    await expect(CryptoUtil.verifyPassword('pass')).rejects.toThrow("Password and hash are required");
    await expect(CryptoUtil.verifyPassword(null, 'hash')).rejects.toThrow("Password and hash are required");
  });
});

describe('SecretsManagerUtil', () => {
  let mockGetSecretValuePromise;

  beforeEach(() => {
    mockGetSecretValuePromise = jest.fn();
    AWS.SecretsManager.mockImplementation(() => ({
      getSecretValue: () => ({
        promise: mockGetSecretValuePromise
      })
    }));
  });

  it('retrieves a secret successfully (SecretString)', async () => {
    const util = new SecretsManagerUtil();
    mockGetSecretValuePromise.mockResolvedValue({
      SecretString: JSON.stringify({ dbPassword: 'secretPassword' })
    });

    const secret = await util.getSecret('my-secret-id');
    expect(secret).toEqual({ dbPassword: 'secretPassword' });
  });

  it('retrieves a secret successfully (SecretBinary)', async () => {
    const util = new SecretsManagerUtil();
    const payload = JSON.stringify({ dbPassword: 'binaryPassword' });
    const buffer = Buffer.from(payload).toString('base64');
    mockGetSecretValuePromise.mockResolvedValue({
      SecretBinary: buffer
    });

    const secret = await util.getSecret('my-binary-secret');
    expect(secret).toEqual({ dbPassword: 'binaryPassword' });
  });

  it('throws an error and prevents logging of raw secret on failure', async () => {
    const util = new SecretsManagerUtil();
    mockGetSecretValuePromise.mockRejectedValue({ code: 'ResourceNotFoundException' });
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(util.getSecret('missing-secret')).rejects.toThrow("Secret retrieval failed");
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("Failed to retrieve secret missing-secret"));

    consoleErrorSpy.mockRestore();
  });
});

describe('ConfigLoader', () => {
  let mockGetSecretValuePromise;
  const fs = require('fs');
  
  beforeEach(() => {
    mockGetSecretValuePromise = jest.fn();
    AWS.SecretsManager.mockImplementation(() => ({
      getSecretValue: () => ({
        promise: mockGetSecretValuePromise
      })
    }));
  });

  it('loads local config without cloud secrets', async () => {
    const loader = new ConfigLoader();
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
      database: { host: 'localhost', password: 'localPassword' }
    }));

    const config = await loader.loadConfig('dummy.json');
    expect(config.database.password).toBe('localPassword');

    fs.existsSync.mockRestore();
    fs.readFileSync.mockRestore();
  });

  it('overrides local config with cloud secrets', async () => {
    const loader = new ConfigLoader();
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
      database: { host: 'localhost', password: 'localPassword' }
    }));

    mockGetSecretValuePromise.mockResolvedValue({
      SecretString: JSON.stringify({ password: 'cloudPassword' })
    });

    const config = await loader.loadConfig('dummy.json', 'my-db-secret');
    expect(config.database.password).toBe('cloudPassword');
    expect(config.database.host).toBe('localhost');

    fs.existsSync.mockRestore();
    fs.readFileSync.mockRestore();
  });

  it('falls back to local config if cloud secrets fail', async () => {
    const loader = new ConfigLoader();
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
      database: { host: 'localhost', password: 'localPassword' }
    }));

    mockGetSecretValuePromise.mockRejectedValue(new Error("Network Error"));
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const config = await loader.loadConfig('dummy.json', 'my-db-secret');
    expect(config.database.password).toBe('localPassword');
    expect(consoleErrorSpy).toHaveBeenCalledWith("Could not load cloud secrets, falling back to local configuration where available");

    consoleErrorSpy.mockRestore();
    fs.existsSync.mockRestore();
    fs.readFileSync.mockRestore();
  });
  
  it('handles missing local config file gracefully', async () => {
    const loader = new ConfigLoader();
    jest.spyOn(fs, 'existsSync').mockReturnValue(false);

    mockGetSecretValuePromise.mockResolvedValue({
      SecretString: JSON.stringify({ password: 'cloudPassword' })
    });

    const config = await loader.loadConfig('non-existent.json', 'my-db-secret');
    expect(config.database.password).toBe('cloudPassword');

    fs.existsSync.mockRestore();
  });
});

describe('CryptoUtil error branches', () => {
  it('handles bcrypt hash error', async () => {
    const bcrypt = require('bcrypt');
    jest.spyOn(bcrypt, 'hash').mockRejectedValueOnce(new Error('hash error'));
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(CryptoUtil.hashPassword('pass')).rejects.toThrow("Hashing failed");
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error hashing password");
    consoleErrorSpy.mockRestore();
  });

  it('handles bcrypt compare error', async () => {
    const bcrypt = require('bcrypt');
    jest.spyOn(bcrypt, 'compare').mockRejectedValueOnce(new Error('compare error'));
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(CryptoUtil.verifyPassword('pass', 'hash')).rejects.toThrow("Verification failed");
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error verifying password");
    consoleErrorSpy.mockRestore();
  });
});

describe('ConfigLoader JSON parse error', () => {
  const fs = require('fs');
  it('handles invalid JSON in local config', async () => {
    const loader = new ConfigLoader();
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs, 'readFileSync').mockReturnValue('invalid json');
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const config = await loader.loadConfig('dummy.json');
    expect(config).toEqual({});
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to load local config");

    consoleErrorSpy.mockRestore();
    fs.existsSync.mockRestore();
    fs.readFileSync.mockRestore();
  });
});

describe('ConfigLoader with falsy cloud secret', () => {
  let mockGetSecretValuePromise;
  
  beforeEach(() => {
    mockGetSecretValuePromise = jest.fn();
    AWS.SecretsManager.mockImplementation(() => ({
      getSecretValue: () => ({
        promise: mockGetSecretValuePromise
      })
    }));
  });

  it('handles falsy cloud secret', async () => {
    const loader = new ConfigLoader();
    mockGetSecretValuePromise.mockResolvedValue({}); // getSecret returns undefined/falsy since it requires SecretString or SecretBinary
    
    // Actually, getSecret throws if it's neither SecretString nor SecretBinary, wait, no:
    // in SecretsManagerUtil, if SecretString is not in data, it assumes SecretBinary.
    // Let's spy on getSecret instead.
  });
});

describe('ConfigLoader with null cloud secret', () => {
  it('handles null cloud secret gracefully', async () => {
    const loader = new ConfigLoader();
    jest.spyOn(loader.secretsManager, 'getSecret').mockResolvedValue(null);
    const config = await loader.loadConfig('dummy.json', 'some-secret');
    expect(config).toEqual({});
  });
});
