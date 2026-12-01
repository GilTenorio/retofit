// Falla si algún archivo importa valores desde '@ionic/angular' (el paquete completo).
// Hay que importar cada componente desde su subruta ('@ionic/angular/ion-button', '@ionic/angular/alert-controller'…)
// para que el bundle inicial no cargue todo Ionic. Los tipos (`import type`) sí pueden venir del paquete completo.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
});
const bad = walk('src').filter((f) => /^import\s+(?!type\b)[^;]*from\s+'@ionic\/angular';/m.test(readFileSync(f, 'utf8')));
if (bad.length) {
  console.error("Importa Ionic por componente (p. ej. '@ionic/angular/ion-button'), no desde '@ionic/angular':\n" + bad.join('\n'));
  process.exit(1);
}
console.log('Imports de Ionic por componente: OK');
