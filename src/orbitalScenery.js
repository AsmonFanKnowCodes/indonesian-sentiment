import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, Shape, TorusGeometry,
} from 'three';

function flat(color) {
  return new MeshBasicMaterial({ color, toneMapped: false });
}

function metal(color) {
  return new MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.08, flatShading: true });
}

export function facet(parent, material, [width, height, depth, cut], [x, y, z]) {
  const w = width / 2;
  const h = height / 2;
  const border = new Shape();
  border.moveTo(-w + cut, -h);
  border.lineTo(w - cut, -h);
  border.lineTo(w, -h + cut);
  border.lineTo(w, h - cut);
  border.lineTo(w - cut, h);
  border.lineTo(-w + cut, h);
  border.lineTo(-w, h - cut);
  border.lineTo(-w, -h + cut);
  border.closePath();
  const mesh = new Mesh(new ExtrudeGeometry(border, { bevelEnabled: false, depth }), material);
  mesh.position.set(x, y, z - depth / 2);
  parent.add(mesh);
  return mesh;
}

function piece(parent, material, [x, y, z, width, height, depth]) {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function tiles(parent, material, rectangles) {
  const instance = new Object3D();
  const batch = new InstancedMesh(new BoxGeometry(1, 1, 1), material, rectangles.length);
  for (const [index, [x, y, z, w, h, d]] of rectangles.entries()) {
    instance.position.set(x, y, z);
    instance.scale.set(w, h, d);
    instance.updateMatrix();
    batch.setMatrixAt(index, instance.matrix);
  }
  parent.add(batch);
}

function solarPanel(parent, materials, x, angle) {
  const panel = new Group();
  panel.position.set(x, -0.42, -0.43);
  panel.rotation.y = angle;
  parent.add(panel);

  facet(panel, materials.hullDark, [0.95, 2.61, 0.16, 0.11], [0, 0, 0]);
  facet(panel, materials.hullLight, [0.89, 2.55, 0.14, 0.10], [0, 0, 0.07]);
  facet(panel, materials.solarBase, [0.77, 2.43, 0.12, 0.07], [0, 0, 0.14]);

  const grid = [];
  const cells = [];
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 3; column++) {
      const cx = (column - 1) * 0.23;
      const cy = (row - 3.5) * 0.281;
      cells.push([cx, cy, 0.218, 0.204, 0.25, 0.028]);
      grid.push([cx, cy - 0.115, 0.234, 0.19, 0.011, 0.014]);
    }
  }
  tiles(panel, materials.solar, cells);
  tiles(panel, materials.solarLine, grid);
  piece(panel, materials.hullLight, [0, -1.22, 0.19, 0.75, 0.061, 0.089]);
  piece(panel, materials.copper, [0, 1.23, 0.19, 0.75, 0.061, 0.089]);
}

export function addObservatoryWing(scene) {
  const wing = new Group();
  scene.add(wing);

  const m = {
    hullDark: metal(0x152340),
    hull: metal(0x52617d),
    hullLight: metal(0x7686a5),
    seam: flat(0x21354e),
    copper: metal(0xb37c53),
    brass: metal(0xcfaa6c),
    warm: flat(0xf7c882),
    lamp: flat(0x79dedb),
    hatch: flat(0x101c35),
    glass: flat(0x254d69),
    glassLine: flat(0x54a2b6),
    solarBase: flat(0x1c2f54),
    solar: flat(0x314f7c),
    solarLine: flat(0x487391),
  };

  piece(wing, m.hullDark, [-2.1, -0.87, -0.65, 2.85, 0.36, 0.42]);
  piece(wing, m.hull, [-2.1, -0.65, -0.56, 2.85, 0.15, 0.33]);
  const ribs = [];
  for (let i = 0; i < 6; i++) {
    const brace = piece(wing, m.copper, [-3.16 + i * 0.38, -0.755, -0.43, 0.075, 0.37, 0.16]);
    brace.rotation.z = -0.34;
    ribs.push([-3.22 + i * 0.38, -1.04, -0.47, 0.056, 0.047, 0.067]);
  }
  tiles(wing, m.lamp, ribs);

  facet(wing, m.hullDark, [2.72, 2.93, 0.77, 0.39], [0, -0.24, -0.59]);
  facet(wing, m.hull, [2.54, 2.74, 0.43, 0.35], [0, -0.22, -0.18]);
  facet(wing, m.hullLight, [2.39, 2.57, 0.25, 0.3], [0, -0.19, 0.091]);
  facet(wing, m.seam, [2.21, 2.33, 0.15, 0.25], [0, -0.19, 0.226]);
  facet(wing, m.hull, [2.08, 2.16, 0.18, 0.24], [0, -0.19, 0.31]);

  for (const x of [-0.94, 0.94]) {
    piece(wing, m.copper, [x, -0.21, 0.439, 0.085, 1.71, 0.073]);
    const cornerLamps = [-0.72, -0.54, 0.62].map((y) => [x, y, 0.49, 0.025, 0.027, 0.028]);
    tiles(wing, m.warm, cornerLamps);
  }

  const porthole = new Group();
  porthole.position.set(0, -0.03, 0.438);
  wing.add(porthole);
  const lens = new Mesh(new CylinderGeometry(0.58, 0.58, 0.13, 12), m.hatch);
  lens.rotation.x = Math.PI / 2;
  porthole.add(lens);
  const lensBack = new Mesh(new CylinderGeometry(0.48, 0.48, 0.13, 12), m.glass);
  lensBack.position.z = 0.045;
  lensBack.rotation.x = Math.PI / 2;
  porthole.add(lensBack);
  const rim = new Mesh(new TorusGeometry(0.58, 0.07, 5, 14), m.brass);
  rim.position.z = 0.075;
  porthole.add(rim);

  const windowStrokes = [];
  for (let stripe = 0; stripe < 5; stripe++) {
    windowStrokes.push([-0.13, 0.22 - stripe * 0.055, 0.117, 0.30 + stripe * 0.028, 0.022, 0.017]);
  }
  tiles(porthole, m.glassLine, windowStrokes);
  const boltRing = [];
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    boltRing.push([0.71 * Math.cos(angle), 0.71 * Math.sin(angle), 0.088, 0.037, 0.04, 0.032]);
  }
  tiles(porthole, m.warm, boltRing);

  piece(wing, m.hullLight, [1.69, -0.66, -0.43, 1.30, 0.20, 0.28]);
  piece(wing, m.copper, [1.70, -0.57, -0.43, 1.23, 0.045, 0.34]);
  solarPanel(wing, m, 1.84, -0.22);
  solarPanel(wing, m, 2.74, -0.25);

  for (const x of [-0.56, 0.56]) {
    facet(wing, m.hullDark, [0.78, 0.32, 0.47, 0.07], [x, -1.56, -0.04]);
    piece(wing, m.copper, [x, -1.55, 0.23, 0.58, 0.16, 0.07]);
    piece(wing, m.warm, [x, -1.58, 0.272, 0.3, 0.04, 0.025]);
  }

  const crown = new Group();
  crown.position.set(0.21, 1.14, -0.026);
  wing.add(crown);
  piece(crown, m.hullDark, [0.02, 0.04, 0, 0.8, 0.3, 0.49]);
  piece(crown, m.brass, [0.02, 0.25, 0, 0.106, 0.39, 0.118]);
  piece(crown, m.hullLight, [-0.03, 0.37, 0.041, 0.51, 0.091, 0.151]);
  const dish = new Mesh(new TorusGeometry(0.27, 0.028, 5, 18), m.brass);
  dish.position.set(0.056, 0.585, 0.06);
  dish.rotation.y = -0.36;
  dish.rotation.x = -0.48;
  crown.add(dish);
  piece(dish, m.hullLight, [0, 0.013, 0.044, 0.05, 0.483, 0.05]);
  const beacon = piece(crown, m.lamp, [0.055, 0.58, 0.11, 0.061, 0.061, 0.061]);

  const vents = [];
  for (let i = 0; i < 8; i++) vents.push([(i - 3.5) * 0.116, -1.03, 0.437, 0.067, 0.056, 0.026]);
  tiles(wing, m.hatch, vents);

  return {
    wing,
    update(time) {
      beacon.visible = Math.cos(time * 3.2) > -0.54;
      dish.rotation.y = -0.34 + Math.sin(time * 0.23) * 0.14;
    },
  };
}
