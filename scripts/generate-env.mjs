// Genera src/environments/environment.generated.ts a partir de variables públicas.
// Fuentes (en orden): variables de entorno del proceso (GitHub Actions) y archivo .env local.
// NUNCA coloques aquí la clave service_role: este archivo termina en el navegador.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fileEnv = {};
const envPath = resolve(root, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) fileEnv[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
const get = (k, d = '') => process.env[k] ?? fileEnv[k] ?? d;

const config = {
  supabaseUrl: get('SUPABASE_URL'),
  supabaseAnonKey: get('SUPABASE_ANON_KEY'),
  googleAuthEnabled: get('GOOGLE_AUTH_ENABLED', 'false') === 'true',
  publicAppUrl: get('PUBLIC_APP_URL', 'https://giltenorio.github.io/retofit/'),
  appVersion:
    JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version +
    (process.env.GITHUB_SHA ? `+${process.env.GITHUB_SHA.slice(0, 7)}` : ''),
};

// Defensa: rechaza una clave service_role por error.
for (const key of [config.supabaseAnonKey]) {
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8'));
    if (payload.role === 'service_role') {
      console.error('ERROR: SUPABASE_ANON_KEY contiene una clave service_role. Usa la clave anon/publishable.');
      process.exit(1);
    }
  } catch {
    // No es un JWT (por ejemplo, clave publishable sb_publishable_...): está bien.
  }
}
if (config.supabaseAnonKey.startsWith('sb_secret_')) {
  console.error('ERROR: SUPABASE_ANON_KEY es una clave secreta. Usa la clave publishable.');
  process.exit(1);
}

if (!config.supabaseUrl || !config.supabaseAnonKey) {
  console.warn('AVISO: faltan SUPABASE_URL o SUPABASE_ANON_KEY. La app mostrará la pantalla de configuración pendiente.');
}

const out = `// Archivo generado por scripts/generate-env.mjs. No lo edites ni lo subas al repositorio.
export const generatedEnv = ${JSON.stringify(config, null, 2)} as const;
`;
writeFileSync(resolve(root, 'src/environments/environment.generated.ts'), out);
console.log('environment.generated.ts listo');
