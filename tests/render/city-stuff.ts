/** The real kit file, read from the disk, for tests that build parts of the city. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Kit, parseKit } from '../../src/render/city/kit';

const file = readFileSync(fileURLToPath(new URL('../../src/assets/city/kit.bin', import.meta.url)));
export const kitBytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;
export const kit: Kit = parseKit(kitBytes);
