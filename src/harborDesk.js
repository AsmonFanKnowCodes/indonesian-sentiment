import {
  BoxGeometry, CylinderGeometry, Group, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D, OctahedronGeometry, Shape, ShapeGeometry, Vector3,
} from 'three';

function matte(color, lighting = {}) {
  return new MeshStandardMaterial({ color, roughness: 0.88, flatShading: true, ...lighting });
}

function blocks(parent, geometry, material, pieces) {
  const batch = new InstancedMesh(geometry, material, pieces.length);
  const transform = new Object3D();
  pieces.forEach(([x, y, z, width, height, depth, turn = 0], index) => {
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.rotation.y = turn;
    transform.updateMatrix();
    batch.setMatrixAt(index, transform.matrix);
  });
  batch.castShadow = true;
  batch.receiveShadow = true;
  parent.add(batch);
}

function roundPiece(parent, material, top, bottom, height, x, y, z) {
  const piece = new Mesh(new CylinderGeometry(top, bottom, height, 8), material);
  piece.position.set(x, y, z);
  piece.castShadow = true;
  piece.receiveShadow = true;
  parent.add(piece);
  return piece;
}

function openLedger(parent, block, ivory, parchment, ink, berry) {
  const ledger = new Group();
  ledger.position.set(-0.22, 1.19, 0.12);
  ledger.rotation.y = -0.19;
  parent.add(ledger);

  blocks(ledger, block, berry, [[0, 0.012, 0, 1.41, 0.038, 0.76], [0.22, 0.047, 0.374, 0.048, 0.019, 0.107]]);
  blocks(ledger, block, parchment, [[-0.34, 0.046, 0, 0.65, 0.045, 0.69], [0.34, 0.046, 0, 0.65, 0.045, 0.69]]);
  blocks(ledger, block, ivory, [[-0.34, 0.071, -0.007, 0.64, 0.014, 0.65], [0.34, 0.071, -0.007, 0.64, 0.014, 0.65]]);
  const ruledLines = [];
  for (const side of [-1, 1]) {
    for (let line = 0; line < 5; line++) {
      const width = line === 4 ? 0.26 : 0.49;
      ruledLines.push([side * 0.35 - (0.49 - width) / 2, 0.081, -0.21 + line * 0.094, width, 0.006, 0.014]);
    }
  }
  blocks(ledger, block, ink, ruledLines);
}

function addQuill(parent, block, brass, ivory, ink) {
  roundPiece(parent, ink, 0.116, 0.15, 0.17, 0.64, 1.25, 0.21);
  roundPiece(parent, brass, 0.098, 0.098, 0.045, 0.64, 1.35, 0.21);
  roundPiece(parent, ink, 0.060, 0.060, 0.012, 0.64, 1.378, 0.21);

  const quill = new Group();
  quill.position.set(0.65, 1.38, 0.205);
  quill.rotation.set(-0.35, 0.31, -0.51);
  parent.add(quill);
  const silhouette = new Shape();
  silhouette.moveTo(0.0, 0.11);
  silhouette.lineTo(-0.116, 0.27);
  silhouette.lineTo(-0.092, 0.41);
  silhouette.lineTo(0.012, 0.55);
  silhouette.lineTo(0.094, 0.44);
  silhouette.lineTo(0.098, 0.32);
  silhouette.lineTo(0.043, 0.24);
  silhouette.closePath();
  const feather = new Mesh(new ShapeGeometry(silhouette), ivory);
  quill.add(feather);
  blocks(quill, block, brass, [[0, 0.214, 0.008, 0.018, 0.43, 0.022]]);
}

export function createHarborDesk() {
  const mesh = new Group();
  mesh.name = 'Meja tulis pelabuhan';
  const block = new BoxGeometry(1, 1, 1);
  const stone = matte(0xc8ad88);
  const ivory = matte(0xffefce);
  const frost = matte(0xe8eff2);
  const wood = matte(0x294e67);
  const ink = matte(0x253c51);
  const brass = matte(0xb78748);
  const parchment = matte(0xd5b580);
  const berry = matte(0x985557);
  const fir = matte(0x3b665a);
  const candlelight = matte(0xffda8b, { emissive: 0xffac49, emissiveIntensity: 0.45 });

  blocks(mesh, block, stone, [[0, 0.088, 0.025, 3.49, 0.176, 2.17], [0, 0.194, 0.0, 3.27, 0.10, 1.95]]);
  blocks(mesh, block, ivory, [[0, 0.159, 0.029, 3.51, 0.037, 2.19], [0, 0.25, 0.012, 3.20, 0.05, 1.89]]);
  blocks(mesh, block, frost, [[-1.19, 0.283, 0.84, 0.59, 0.046, 0.20], [1.42, 0.282, -0.51, 0.27, 0.031, 0.58], [-0.96, 0.282, 0.92, 0.36, 0.015, 0.082]]);
  blocks(mesh, block, berry, [[0, 0.28, 0.495, 1.81, 0.026, 0.78]]);
  blocks(mesh, block, brass, [[0, 0.298, 0.779, 1.80, 0.016, 0.04], [0, 0.298, 0.837, 1.80, 0.015, 0.024]]);

  const feet = [[-1.06, -0.43], [-1.06, 0.45], [1.06, -0.43], [1.06, 0.45]];
  blocks(mesh, block, ivory, feet.flatMap(([x, z]) => [[x, 0.332, z, 0.38, 0.14, 0.35], [x, 0.965, z, 0.38, 0.115, 0.35]]));
  blocks(mesh, block, stone, feet.map(([x, z]) => [x, 0.65, z, 0.28, 0.57, 0.24]));
  blocks(mesh, block, ivory, feet.map(([x, z]) => [x, 0.652, z + 0.124, 0.085, 0.49, 0.021]));
  blocks(mesh, block, wood, [[0, 0.973, 0, 2.48, 0.245, 1.07], [0, 1.122, 0, 2.72, 0.115, 1.31]]);
  blocks(mesh, block, brass, [[0, 1.058, 0.661, 2.71, 0.037, 0.03], [0, 0.891, 0.543, 2.49, 0.027, 0.026], [0, 1.178, 0, 2.66, 0.026, 1.24]]);
  blocks(mesh, block, ink, [[0, 0.978, 0.544, 1.83, 0.124, 0.021]]);

  const frets = [];
  for (const side of [-1, 1]) {
    for (let step = 0; step < 3; step++) {
      const x = side * (0.27 + step * 0.23);
      frets.push([x, 1.001, 0.558, 0.192, 0.016, 0.018], [x + 0.087 * side, 0.979, 0.558, 0.017, 0.063, 0.018],
        [x + 0.048 * side, 0.952, 0.558, 0.083, 0.015, 0.018]);
    }
  }
  blocks(mesh, block, brass, frets);
  const seal = roundPiece(mesh, brass, 0.095, 0.095, 0.022, 0, 0.975, 0.567);
  seal.rotation.x = Math.PI / 2;

  openLedger(mesh, block, ivory, parchment, ink, berry);
  addQuill(mesh, block, brass, ivory, ink);
  blocks(mesh, block, parchment, [[-0.79, 1.227, -0.39, 0.69, 0.071, 0.25, 0.17], [-0.84, 1.279, -0.39, 0.60, 0.051, 0.16, -0.17]]);
  blocks(mesh, block, berry, [[-0.84, 1.282, -0.39, 0.056, 0.060, 0.18, -0.17]]);

  roundPiece(mesh, brass, 0.147, 0.19, 0.084, 1.033, 1.229, -0.375);
  roundPiece(mesh, brass, 0.102, 0.155, 0.109, 1.033, 1.586, -0.375);
  const cage = [];
  for (const x of [-0.103, 0.103]) {
    for (const z of [-0.103, 0.103]) cage.push([1.033 + x, 1.398, -0.375 + z, 0.027, 0.282, 0.027]);
  }
  blocks(mesh, block, brass, cage);
  const flame = new Mesh(new OctahedronGeometry(0.106), candlelight);
  flame.position.set(1.033, 1.427, -0.375);
  mesh.add(flame);

  const leaves = [];
  const berries = [];
  for (let i = 0; i < 9; i++) {
    const x = -1.08 + i * 0.178;
    const y = 0.879 - Math.sin(i / 8 * Math.PI) * 0.095;
    leaves.push([x, y, 0.585, 0.203, 0.084, 0.059, i % 2 ? 0.33 : -0.29]);
    if (i % 2 === 1) berries.push([x, y - 0.025, 0.621, 0.070, 0.067, 0.041]);
  }
  blocks(mesh, block, fir, leaves);
  blocks(mesh, block, berry, berries);

  return {
    mesh,
    anchor: new Vector3(0, 1.72, 0.58),
    setTime(timeSeconds) {
      const flicker = Math.sin(timeSeconds * 5.2) * 0.08 + Math.sin(timeSeconds * 8.3) * 0.035;
      candlelight.emissiveIntensity = 0.48 + flicker;
      flame.scale.y = 1.34 + flicker;
    },
  };
}
