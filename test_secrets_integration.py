import os
import json
import unittest
import io
import logging

from secrets_integration import load_configuration, CloudSecretsManager, setup_logger

class TestSecretsIntegration(unittest.TestCase):
    def test_conf_json_has_no_secrets(self):
        config = load_configuration()
        self.assertNotIn("DbPassword", config)
        self.assertIn("SecretVaultRef", config)

    def test_reconstruct_db_connection(self):
        config = load_configuration()
        secrets_manager = CloudSecretsManager(fallback_mode=True)
        secrets = secrets_manager.fetch_secrets(config.get("SecretVaultRef"))
        
        db_conn = f"Server={config.get('DbServer')};Database={config.get('DbName')};User={config.get('DbUser')};Password={secrets['DbPassword']};"
        self.assertIn("Password=local_fallback_password", db_conn)

    def test_log_redaction(self):
        secrets_manager = CloudSecretsManager(fallback_mode=True)
        secrets = secrets_manager.fetch_secrets("ref")
        
        logger = logging.getLogger("TestAppLogger")
        logger.setLevel(logging.INFO)
        log_capture_string = io.StringIO()
        ch = logging.StreamHandler(log_capture_string)
        
        from secrets_integration import RedactingFormatter
        formatter = RedactingFormatter(list(secrets.values()), '%(message)s')
        ch.setFormatter(formatter)
        logger.addHandler(ch)
        
        logger.info(f"Connecting with db password: {secrets['DbPassword']}")
        logger.info(f"Connecting with API key: {secrets['ApiKey']}")
        
        log_contents = log_capture_string.getvalue()
        self.assertNotIn(secrets['DbPassword'], log_contents)
        self.assertNotIn(secrets['ApiKey'], log_contents)
        self.assertIn("[REDACTED]", log_contents)

if __name__ == "__main__":
    unittest.main()
