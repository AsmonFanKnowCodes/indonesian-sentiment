import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace,
} from 'three';

const size = 256;
const mix = (from, to, amount) => from + (to - from) * amount;
const clamp = (value) => Math.max(0, Math.min(1, value));
const byte = (value) => Math.round(clamp(value / 255) * 255);
const smooth = (value) => value * value * (3 - 2 * value);
const transition = (low, high, value) => smooth(clamp((value - low) / (high - low)));

function hash(x, y, seed) {
  let value = Math.imul(x + seed, 0x1f123bb5) ^ Math.imul(y - seed, 0x5f356495);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967295;
}

function noise(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  // The cell counts are powers of two, so both neighbors wrap along every UV edge.
  const mask = cells - 1;
  const x0 = xi & mask;
  const x1 = (xi + 1) & mask;
  const y0 = yi & mask;
  const y1 = (yi + 1) & mask;
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  return mix(
    mix(hash(x0, y0, seed), hash(x1, y0, seed), tx),
    mix(hash(x0, y1, seed), hash(x1, y1, seed), tx),
    ty,
  );
}

function sampleSurface(kind, u, v, seed, out) {
  const broad = noise(u, v, 4, seed);
  const patches = noise(u, v, 8, seed + 21);
  const grit = noise(u, v, 64, seed + 43);
  const grain = noise(u, v, 128, seed + 79);
  const pits = transition(.68, .91, grit * .66 + grain * .34);

  if (kind === 'marble') {
    const fold = broad * 1.05 + patches * .23 + noise(u, v, 32, seed + 17) * .09;
    const mainVein = Math.abs(Math.sin(Math.PI * (2 * u - v + fold)));
    const hairline = Math.abs(Math.sin(Math.PI * (5 * u - 2 * v + fold * 1.8)));
    const seam = 1 - transition(.013, .083, mainVein);
    const shadow = 1 - transition(.05, .31, mainVein);
    const filament = (1 - transition(.012, .046, hairline)) * patches;
    const distress = transition(.61, .86, broad * .42 + patches * .58);
    const shade = broad * 20 + grit * 10 + grain * 6 - seam * 63 - shadow * 23
      - filament * 26 - pits * 26 - distress * 22;
    out[0] = 210 + shade;
    out[1] = 203 + shade;
    out[2] = 183 + shade;
    out[3] = 155 + broad * 11 + grit * 14 + grain * 9 - seam * 15 - pits * 46 - distress * 12;
    return;
  }

  const earth = kind === 'moss';
  const flecks = noise(u, v, 32, seed + 59);
  const growth = transition(earth ? .36 : .57, earth ? .63 : .79,
    broad * .32 + patches * .45 + flecks * .16 + grain * .07);
  const fissure = Math.abs(Math.sin(Math.PI * (u + 3 * v + broad * .85 + patches * .32)));
  const crevices = (1 - transition(.016, .095, fissure)) * transition(.31, .68, patches);
  const rock = broad * 27 + grit * 23 + grain * 13 - crevices * 48 - pits * 41;
  const leaves = flecks * 29 + grit * 25 + grain * 26 - pits * 20;
  out[0] = mix((earth ? 75 : 115) + rock, 39 + leaves, growth);
  out[1] = mix((earth ? 67 : 112) + rock, 45 + leaves, growth);
  out[2] = mix((earth ? 48 : 91) + rock, 19 + leaves * .72, growth);
  out[3] = 108 + grit * 43 + grain * 31 + growth * (12 + flecks * 15) - crevices * 43 - pits * 45;
}

function texture(pixels) {
  const result = new DataTexture(pixels, size, size);
  result.wrapS = RepeatWrapping;
  result.wrapT = RepeatWrapping;
  result.magFilter = LinearFilter;
  result.minFilter = LinearMipmapLinearFilter;
  result.generateMipmaps = true;
  result.anisotropy = 4;
  result.needsUpdate = true;
  return result;
}

function makeSurface(kind, seed) {
  const pigment = new Uint8Array(size * size * 4);
  const height = new Uint8Array(size * size * 4);
  const sample = [0, 0, 0, 0];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      sampleSurface(kind, x / size, y / size, seed, sample);
      pigment[index] = byte(sample[0]);
      pigment[index + 1] = byte(sample[1]);
      pigment[index + 2] = byte(sample[2]);
      pigment[index + 3] = 255;
      const relief = byte(sample[3]);
      height[index] = relief;
      height[index + 1] = relief;
      height[index + 2] = relief;
      height[index + 3] = 255;
    }
  }

  const map = texture(pigment);
  map.colorSpace = SRGBColorSpace;
  return [map, texture(height)];
}

export function createStoneTextures() {
  const [stone, stoneBump] = makeSurface('stone', 31);
  const [marble, marbleBump] = makeSurface('marble', 73);
  const [moss, mossBump] = makeSurface('moss', 113);

  return {
    stone, stoneBump, marble, marbleBump, moss, mossBump,
    dispose() {
      for (const map of [stone, stoneBump, marble, marbleBump, moss, mossBump]) map.dispose();
    },
  };
}
