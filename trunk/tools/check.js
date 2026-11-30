import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const directory = new URL('../js/', import.meta.url);
const files = readdirSync(directory).filter(name => name.endsWith('.js'));
for (const file of files) execFileSync(process.execPath, ['--check', new URL(file, directory).pathname], { stdio: 'inherit' });
console.log(`Syntax checked ${files.length} JavaScript modules.`);
