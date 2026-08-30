import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const errors = [];
console.log('🔍 Starting Local Workspace Pre-Commit Validation...');
const startTime = Date.now();

// ── 1. Check Module & Relative Imports ────────────────────────────────────────

function getAllJsFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getAllJsFiles(fullPath));
    } else if (file.endsWith('.js')) {
      results.push(fullPath);
    }
  }
  return results;
}

const authModuleSrc = path.join(rootDir, 'auth_module', 'src');
const jsFiles = getAllJsFiles(authModuleSrc);
const packageJsonPath = path.join(rootDir, 'auth_module', 'package.json');
let dependencies = {};
if (fs.existsSync(packageJsonPath)) {
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  dependencies = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
} else {
  errors.push(`Missing package.json at ${packageJsonPath}`);
}

const importRegex = /import\s+?(?:(?:[\w*\s{},$]+?\s+from\s+?)|)(?:['"]([^'"]+)['"])/g;

for (const filePath of jsFiles) {
  const content = fs.readFileSync(filePath, 'utf8');
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    const importPath = match[1];

    if (importPath.startsWith('.')) {
      const dir = path.dirname(filePath);
      let targetPath = path.resolve(dir, importPath);
      if (!fs.existsSync(targetPath) && !fs.existsSync(`${targetPath}.js`)) {
        errors.push(`Broken relative import '${importPath}' in ${path.relative(rootDir, filePath)}`);
      }
    } else if (!importPath.startsWith('node:') && !['crypto', 'fs', 'path', 'url', 'events', 'util', 'stream', 'http', 'https'].includes(importPath)) {
      const pkgName = importPath.startsWith('@')
        ? importPath.split('/').slice(0, 2).join('/')
        : importPath.split('/')[0];

      if (!dependencies[pkgName]) {
        errors.push(`Undeclared dependency '${pkgName}' imported in ${path.relative(rootDir, filePath)}`);
      }
    }
  }
}

// ── 2. Check Database Schema Alignment ─────────────────────────────────────────

function parseSchemas() {
  const schemaFiles = [
    path.join(rootDir, 'schema.sql'),
    path.join(rootDir, 'auth_module', 'auth_schema.sql'),
  ];

  const tables = {};

  for (const schemaPath of schemaFiles) {
    if (!fs.existsSync(schemaPath)) continue;
    const sql = fs.readFileSync(schemaPath, 'utf8');

    const createBlocks = sql.split(/CREATE\s+TABLE/i).slice(1);
    for (const block of createBlocks) {
      const tableNameMatch = block.match(/(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?\s*\(/i);
      if (!tableNameMatch) continue;
      const tableName = tableNameMatch[1].toLowerCase();

      if (!tables[tableName]) {
        tables[tableName] = new Set();
      }

      const bodyMatch = block.match(/\(([\s\S]*?)\)\s*(?:ENGINE|;)/i);
      if (!bodyMatch) continue;

      const lines = bodyMatch[1].split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (
          !trimmed ||
          trimmed.toUpperCase().startsWith('PRIMARY KEY') ||
          trimmed.toUpperCase().startsWith('FOREIGN KEY') ||
          trimmed.toUpperCase().startsWith('INDEX') ||
          trimmed.toUpperCase().startsWith('KEY') ||
          trimmed.toUpperCase().startsWith('UNIQUE') ||
          trimmed.toUpperCase().startsWith('CONSTRAINT')
        ) {
          continue;
        }

        const colMatch = trimmed.match(/^`?([a-zA-Z0-9_]+)`?/);
        if (colMatch) {
          const colName = colMatch[1].toLowerCase();
          tables[tableName].add(colName);
        }
      }
    }
  }

  return tables;
}

const dbSchemas = parseSchemas();

// Extract SQL queries and validate tables and columns
for (const filePath of jsFiles) {
  const content = fs.readFileSync(filePath, 'utf8');

  const sqlRegex = /`([^`]*(?:SELECT|INSERT|UPDATE|DELETE)[^`]*)`/gi;
  let sqlMatch;

  while ((sqlMatch = sqlRegex.exec(content)) !== null) {
    let sql = sqlMatch[1].replace(/\s+/g, ' ');

    // Strip ON DUPLICATE KEY UPDATE clause for table extraction
    const sqlWithoutOnDuplicate = sql.replace(/ON\s+DUPLICATE\s+KEY\s+UPDATE[\s\S]*/gi, '');

    // 1. Extract tables and aliases e.g. FROM sessions s JOIN users u
    const tableAliasMap = {}; // alias -> tableName
    const tableMatches = [
      ...sqlWithoutOnDuplicate.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+`?([a-zA-Z0-9_]+)`?(?:\s+(?:AS\s+)?`?([a-zA-Z0-9_]+)`?)?/gi),
    ];

    for (const match of tableMatches) {
      const tableName = match[1].toLowerCase();
      const alias = match[2] ? match[2].toLowerCase() : null;

      // Ignore SQL keywords that might be misparsed as table aliases
      if (['where', 'set', 'on', 'join', 'left', 'right', 'inner', 'outer', 'values', 'select'].includes(alias)) {
        tableAliasMap[tableName] = tableName;
      } else if (alias) {
        tableAliasMap[alias] = tableName;
      }
      tableAliasMap[tableName] = tableName;

      if (!dbSchemas[tableName]) {
        errors.push(`Database query in ${path.relative(rootDir, filePath)} references missing table '${tableName}'`);
      }
    }

    // 2. Validate SELECT columns
    const selectMatch = sql.match(/SELECT\s+(.*?)\s+FROM\s+(.*)/i);
    if (selectMatch) {
      const colStr = selectMatch[1];
      const rawCols = colStr.split(',');

      for (let col of rawCols) {
        col = col.trim();
        const aliasSplit = col.split(/\s+AS\s+/i);
        let colExpr = aliasSplit[0].trim();

        if (colExpr.includes('(') || colExpr === '*' || colExpr.includes('*')) continue;

        let tableRef = null;
        let colName = colExpr;

        if (colExpr.includes('.')) {
          const parts = colExpr.split('.');
          tableRef = parts[0].replace(/`/g, '').toLowerCase();
          colName = parts[1].replace(/`/g, '').toLowerCase();
        }

        const actualTable = tableRef ? tableAliasMap[tableRef] : Object.values(tableAliasMap)[0];

        if (actualTable && dbSchemas[actualTable]) {
          if (colName && !dbSchemas[actualTable].has(colName)) {
            errors.push(`Database query in ${path.relative(rootDir, filePath)} references missing column '${colName}' in table '${actualTable}'`);
          }
        }
      }
    }

    // 3. Validate INSERT INTO columns
    const insertMatch = sql.match(/INSERT\s+INTO\s+`?([a-zA-Z0-9_]+)`?\s*\((.*?)\)/i);
    if (insertMatch) {
      const tableName = insertMatch[1].toLowerCase();
      const colStr = insertMatch[2];

      if (dbSchemas[tableName]) {
        const rawCols = colStr.split(',');
        for (let col of rawCols) {
          const colName = col.trim().replace(/`/g, '').toLowerCase();
          if (colName && !dbSchemas[tableName].has(colName)) {
            errors.push(`Database query in ${path.relative(rootDir, filePath)} references missing column '${colName}' in table '${tableName}'`);
          }
        }
      }
    }

    // 4. Validate UPDATE SET columns
    const updateMatch = sqlWithoutOnDuplicate.match(/UPDATE\s+`?([a-zA-Z0-9_]+)`?\s+SET\s+(.*?)(?:\s+WHERE|\s*$)/i);
    if (updateMatch) {
      const tableName = updateMatch[1].toLowerCase();
      const setStr = updateMatch[2];

      if (dbSchemas[tableName]) {
        // Find column names before '=' signs
        const assignments = setStr.matchAll(/`?([a-zA-Z0-9_]+)`?\s*=/g);
        for (const assign of assignments) {
          const colName = assign[1].toLowerCase();
          if (colName && !dbSchemas[tableName].has(colName)) {
            errors.push(`Database query in ${path.relative(rootDir, filePath)} references missing column '${colName}' in table '${tableName}'`);
          }
        }
      }
    }
  }
}

// ── 3. Check API Documentation Alignment ─────────────────────────────────────

function getRegisteredRoutes() {
  const routes = [];

  const routeFiles = [
    { file: path.join(authModuleSrc, 'routes', 'auth.routes.js'), prefix: '/auth' },
    { file: path.join(authModuleSrc, 'routes', 'mfa.routes.js'), prefix: '/mfa' },
    { file: path.join(authModuleSrc, 'routes', 'device.routes.js'), prefix: '/devices' },
    { file: path.join(authModuleSrc, 'server.js'), prefix: '' },
  ];

  for (const { file, prefix } of routeFiles) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');

    const routeRegex = /fastify\.(get|post|put|delete|patch)\(['"]([^'"]+)['"]/gi;
    let match;
    while ((match = routeRegex.exec(content)) !== null) {
      const method = match[1].toUpperCase();
      let routePath = match[2];

      if (routePath === '/' && prefix !== '') {
        routePath = prefix;
      } else {
        routePath = `${prefix}${routePath === '/' ? '' : routePath}`;
      }

      routes.push(`${method} ${routePath}`);
    }
  }

  return routes;
}

function getDocumentedRoutes() {
  const readmePath = path.join(rootDir, 'auth_module', 'README.md');
  if (!fs.existsSync(readmePath)) return [];
  const readme = fs.readFileSync(readmePath, 'utf8');

  const documented = [];
  const tableRegex = /\|\s*(GET|POST|PUT|DELETE|PATCH)\s*\|\s*(`[^`]+`|[^\s|]+)\s*\|/gi;
  let match;
  while ((match = tableRegex.exec(readme)) !== null) {
    const method = match[1].toUpperCase();
    const cleanPath = match[2].replace(/`/g, '').trim();
    documented.push(`${method} ${cleanPath}`);
  }

  const inlineRegex = /`?(GET|POST|PUT|DELETE|PATCH)\s+(\/[a-zA-Z0-9_\-/:.]+)/gi;
  while ((match = inlineRegex.exec(readme)) !== null) {
    const endpoint = `${match[1].toUpperCase()} ${match[2].trim()}`;
    if (!documented.includes(endpoint)) {
      documented.push(endpoint);
    }
  }

  return documented;
}

const registeredRoutes = getRegisteredRoutes();
const documentedRoutes = getDocumentedRoutes();

function normalizePath(r) {
  return r.replace(/:[a-zA-Z0-9_]+/g, ':id');
}

const normalizedDocumented = documentedRoutes.map(normalizePath);

for (const route of registeredRoutes) {
  const norm = normalizePath(route);
  if (!normalizedDocumented.includes(norm)) {
    errors.push(`API Route '${route}' registered in code is missing from auth_module/README.md documentation`);
  }
}

// ── Summary & Exit ────────────────────────────────────────────────────────────

const duration = Date.now() - startTime;

if (errors.length > 0) {
  console.error('\n❌ Validation Failed with errors:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  console.error(`\nValidation took ${duration}ms.`);
  process.exit(1);
} else {
  console.log(`\n✅ All static validation checks passed successfully in ${duration}ms!`);
  process.exit(0);
}
