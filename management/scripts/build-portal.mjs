import { copyFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/gestion.html');
copyFileSync('public/inicio.html', 'dist/index.html');
console.log('Portal y gestor preparados correctamente.');

import { mkdirSync as makeDataDir } from 'node:fs';
makeDataDir('dist/data', { recursive: true });
copyFileSync('../data/proyecto-16.json', 'dist/data/proyecto-16.json');
