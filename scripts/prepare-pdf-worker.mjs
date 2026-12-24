import {copyFile,mkdir,readFile,cp} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {version}=JSON.parse(await readFile(require.resolve('pdfjs-dist/package.json'),'utf8'));
if(!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version))throw Error('Invalid PDF.js package version.');
const directory=new URL('../public/pdfjs/',import.meta.url);
await mkdir(directory,{recursive:true});
await copyFile(require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'),new URL(`pdf.worker.${version}.min.mjs`,directory));
await cp(join(dirname(require.resolve('pdfjs-dist/package.json')),'standard_fonts'),new URL('standard_fonts/',directory),{recursive:true});
await cp(join(dirname(require.resolve('pdfjs-dist/package.json')),'cmaps'),new URL('cmaps/',directory),{recursive:true});
console.log(`Prepared local PDF.js worker ${version}.`);
