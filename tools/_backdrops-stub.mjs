// Lists registered backdrop ids from source without loading canvas code.
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(process.cwd(), 'src/cinematic/backdrops.js'), 'utf8');
const ids = new Set([...src.matchAll(/register\('([^']+)'/g)].map((m) => m[1]));

export function has(id) {
  return ids.has(id);
}

export function all() {
  return Array.from(ids);
}
