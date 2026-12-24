/** The real kit files, read from the disk, for tests that build parts of the city. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { joinKits, type Kit, parseKit } from '../../src/render/city/kit';

function read(name: string): ArrayBuffer {
  const file = readFileSync(fileURLToPath(new URL(`../../src/assets/city/${name}.bin`, import.meta.url)));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;
}
export const kitBytes = read('kit');
export const kit: Kit = joinKits([parseKit(kitBytes), parseKit(read('props'))]);
