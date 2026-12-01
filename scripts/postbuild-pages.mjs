// Ajustes para GitHub Pages después de compilar:
//  * 404.html = index.html, por si alguien abre una ruta sin hash.
//  * .nojekyll para que Pages no ignore archivos que empiezan con guion bajo.
import { copyFileSync, writeFileSync } from 'node:fs';
const out = 'dist/retofit';
copyFileSync(`${out}/index.html`, `${out}/404.html`);
writeFileSync(`${out}/.nojekyll`, '');
console.log('Listo para GitHub Pages');
