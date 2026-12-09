import { copyFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/gestion.html');
copyFileSync('public/inicio.html', 'dist/index.html');
console.log('Portal y gestor preparados correctamente.');
