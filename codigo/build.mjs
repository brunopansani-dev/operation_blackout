// Gera um único arquivo HTML com todo o jogo.
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, minify: !process.argv.includes('--dev'), format: 'iife',
  write: false, target: 'es2020', legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
const font = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700;800&display=swap">';
const license = '<!-- Usa Three.js (licença MIT), (c) 2010-2024 three.js authors. -->';
const content = `<title>Operation: Blackout</title>
${license}
${font}
<style>${css}</style>
<div id="game"><div id="boot">CARREGANDO OPERATION: BLACKOUT…</div></div>
<script>${js}</script>
`;
mkdirSync('dist', { recursive: true });
writeFileSync('dist/artifact.html', content);
writeFileSync('dist/OPERATION-BLACKOUT.html', `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
${content}</body>
</html>
`);
console.log('ok', (content.length / 1024).toFixed(0) + ' KB');
