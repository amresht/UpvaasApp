import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

console.log('🚀 Standardized Local Workspace Setup Starting...');

// 1. Copy .env.example -> .env if .env does not exist
const envFiles = [
  { example: path.join(rootDir, '.env.example'), target: path.join(rootDir, '.env') },
  { example: path.join(rootDir, 'auth_module', '.env.example'), target: path.join(rootDir, 'auth_module', '.env') },
];

for (const { example, target } of envFiles) {
  if (fs.existsSync(example) && !fs.existsSync(target)) {
    fs.copyFileSync(example, target);
    console.log(`✅ Created environment file: ${path.relative(rootDir, target)}`);
  } else if (fs.existsSync(target)) {
    console.log(`ℹ️ Environment file already exists: ${path.relative(rootDir, target)}`);
  }
}

// 2. Install dependencies in auth_module
const authModuleDir = path.join(rootDir, 'auth_module');
if (fs.existsSync(path.join(authModuleDir, 'package.json'))) {
  console.log('📦 Installing auth_module dependencies...');
  try {
    execSync('npm install', { cwd: authModuleDir, stdio: 'inherit' });
    console.log('✅ Installed auth_module dependencies successfully.');
  } catch (err) {
    console.error('❌ Failed to install auth_module dependencies:', err.message);
    process.exit(1);
  }
}

// 3. Configure Git pre-commit hook
const gitHooksDir = path.join(rootDir, '.git', 'hooks');
if (fs.existsSync(gitHooksDir)) {
  const preCommitHookPath = path.join(gitHooksDir, 'pre-commit');
  const hookScript = `#!/bin/sh
# Pre-commit hook for UpvaasApp local workspace validation

echo "🔍 Running pre-commit static validation checks..."
node scripts/validate-workspace.js
EXIT_CODE=$?

if [ $EXIT_CODE -ne 0 ]; then
  echo "❌ Pre-commit validation failed. Fix the errors above before committing."
  exit $EXIT_CODE
fi

echo "✅ Pre-commit validation passed!"
exit 0
`;

  fs.writeFileSync(preCommitHookPath, hookScript, { mode: 0o755 });
  console.log(`✅ Installed Git pre-commit hook at ${path.relative(rootDir, preCommitHookPath)}`);
} else {
  console.log('ℹ️ Git directory not found; skipping pre-commit hook installation.');
}

console.log('🎉 Workspace setup complete! You can now run the app or execute static validation checks.');
