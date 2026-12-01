// Falla si el build contiene algo parecido a una clave service_role o secreta de Supabase.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist/retofit';
const offenders = [];
const walk = (p) => {
  for (const name of readdirSync(p)) {
    const full = join(p, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(js|html|json|webmanifest|txt)$/.test(name)) {
      const text = readFileSync(full, 'utf8');
      if (/sb_secret_[A-Za-z0-9_-]{16,}/.test(text)) offenders.push(`${full}: clave sb_secret_`);
      for (const jwt of text.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g) ?? []) {
        try {
          const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
          if (payload.role === 'service_role') offenders.push(`${full}: JWT con rol service_role`);
        } catch {
          /* no es un JWT válido */
        }
      }
    }
  }
};
walk(dir);
if (offenders.length) {
  console.error('Se encontraron secretos en el build:\n' + offenders.join('\n'));
  process.exit(1);
}
console.log('Sin secretos en', dir);
