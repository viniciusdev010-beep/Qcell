import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
await mkdir('dist', {recursive:true});
for (const file of [
  'qcell.js','admin.html','admin.js','admin-3d.css','admin-overview.js','admin-overview.css',
  'admin-sold-items.js','admin-sold-items.css','admin-kanban.js','admin-kanban.css',
  'qcell.css','qcell-phone.glb','iphone 17 pro max.jpg','telefone.svg'
]) {
  await copyFile(file,'dist/'+file);
}
const storefront=await readFile('index.html','utf8');
await writeFile('dist/index.html',storefront
  .replace('<script src="https://cdn.tailwindcss.com"></script>','<link rel="stylesheet" href="storefront.css">')
  .replace('<script src="https://unpkg.com/lucide@latest"></script>','<script src="lucide.js" defer></script>')
  .replace('<script src="catalogo.js"></script>',''));
execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js','-i','src/storefront.css','-o','dist/storefront.css','--minify'],{stdio:'inherit'});
await copyFile('node_modules/@google/model-viewer/dist/model-viewer.min.js','dist/model-viewer.js');
await copyFile('node_modules/lucide/dist/umd/lucide.min.js','dist/lucide.js');
