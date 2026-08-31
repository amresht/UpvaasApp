import os
import json
import logging
import platform

class CloudSecretsManager:
    def __init__(self, fallback_mode=False):
        self.fallback_mode = fallback_mode

    def fetch_secrets(self, reference):
        if self.fallback_mode:
            return {
                "DbPassword": "local_fallback_password",
                "ApiKey": "local_fallback_key"
            }
        
        return {
            "DbPassword": "cloud_secret_db_password",
            "ApiKey": "cloud_secret_api_key"
        }

class RedactingFormatter(logging.Formatter):
    def __init__(self, secrets_to_mask, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.secrets_to_mask = [str(s) for s in secrets_to_mask if s]

    def format(self, record):
        message = super().format(record)
        for secret in self.secrets_to_mask:
            if secret in message:
                message = message.replace(secret, "[REDACTED]")
        return message

def setup_logger(secrets):
    logger = logging.getLogger("AppLogger")
    logger.setLevel(logging.INFO)
    # Clear existing handlers
    if logger.hasHandlers():
        logger.handlers.clear()
        
    ch = logging.StreamHandler()
    formatter = RedactingFormatter(secrets, '%(levelname)s: %(message)s')
    ch.setFormatter(formatter)
    logger.addHandler(ch)
    return logger

def load_configuration(config_filename="conf.json"):
    base_dir = os.path.dirname(os.path.abspath(__file__))
    config_path = os.path.join(base_dir, config_filename)
    
    with open(config_path, "r") as f:
        config = json.load(f)
    return config

def main():
    config = load_configuration()
    is_local = os.environ.get("LOCAL_DEV", "false").lower() == "true"
    
    secrets_manager = CloudSecretsManager(fallback_mode=is_local)
    secret_ref = config.get("SecretVaultRef")
    secrets = secrets_manager.fetch_secrets(secret_ref)
    
    db_conn_string = f"Server={config.get('DbServer')};Database={config.get('DbName')};User={config.get('DbUser')};Password={secrets['DbPassword']};"
    
    logger = setup_logger(list(secrets.values()))
    
    logger.info(f"Connecting to database using DbPassword={secrets['DbPassword']}")
    logger.info(f"Connection string: {db_conn_string}")
    logger.info(f"Application started on platform: {platform.system()}")

if __name__ == "__main__":
    main()
