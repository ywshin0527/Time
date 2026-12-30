import { sculpt } from './sculpt.js';
import { SPECIES } from './species.js';
onmessage = ({ data: [name, lod] }) => { const g = sculpt(SPECIES[name], lod); postMessage([name, lod, g], Object.values(g).map((a) => a.buffer)); };
