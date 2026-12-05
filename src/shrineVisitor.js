import {
  CanvasTexture, CircleGeometry, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry,
  SRGBColorSpace, Vector3,
} from 'three';

// A traveler in a belted peplos, seen from behind with a clay tablet in hand.
// Each character is a painted texel so the silhouette survives the small render size.
const visitor = [
  '         kk',
  '        hhhh',
  '       hHHhhk',
  '      khHhhhk',
  '      kHhhhhsk',
  '      kHhhhsSk',
  '       khhhsSk',
  '       khhhsK',
  '        khksS',
  '       kkksSSk',
  '      kbBBuuSk',
  '     kbBBBBuukk    t',
  '     kbbBBBBuusskttT',
  '     kbbBbbBuusSStTT',
  '     kbbBbbbUkkSsStT',
  '     kbbBBbBuk  kttT',
  '     kBbBBbBUk  ttt',
  '     kbbBBBBUk',
  '     kbWwwwwWk',
  '     kbbBBBBuk',
  '    kbbBBBBuUuk',
  '    kbbbBBBuuuk',
  '    kbbbBBbUuuk',
  '    kbbbBBuUuuk',
  '   kbbbbBbUuuUuk',
  '   kbbbBBbUuuUuk',
  '   kbbBbbBUuUUuk',
  '   kbbBbbBUuUuuk',
  '    kkBBbBUuUuk',
  '      kkkkkuuk',
  '      ksskksSk',
  '      kssk ksSk',
  '      kSsk ksSk',
  '      kwsk kwsk',
  '     kwwsk kwwk',
  '     kkkk   kkk',
];

const pigment = {
  k: '#252c28', K: '#6c5442', h: '#483e34', H: '#726051',
  s: '#ae8865', S: '#e0bb87', b: '#344c56', B: '#4f6971',
  u: '#6e8a8c', U: '#9bac9d', w: '#776148', W: '#b49a69',
  t: '#9c7357', T: '#ccaa79',
};

function paintVisitor() {
  const canvas = document.createElement('canvas');
  canvas.width = 20;
  canvas.height = visitor.length;
  const context = canvas.getContext('2d');
  visitor.forEach((row, y) => {
    for (const [x, pixel] of [...row].entries()) {
      if (pigment[pixel]) {
        context.fillStyle = pigment[pixel];
        context.fillRect(x, y, 1, 1);
      }
    }
  });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  return map;
}

export function addShrineVisitor(scene, camera) {
  const map = paintVisitor();
  const height = 1.19;
  const floor = 0.314;
  const figure = new Mesh(new PlaneGeometry(height * map.image.width / map.image.height, height),
    new MeshBasicMaterial({ map, alphaTest: 0.5, toneMapped: false }));
  const view = camera.getWorldDirection(new Vector3());
  figure.rotation.y = Math.atan2(-view.x, -view.z);
  figure.position.set(1.55, floor + height / 2, 2.2);
  scene.add(figure);

  const shadow = new Mesh(new CircleGeometry(1, 12), new MeshBasicMaterial({
    color: '#1c241c', opacity: 0.35, transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.27, 0.15, 1);
  shadow.position.set(1.53, floor, 2.22);
  scene.add(shadow);

  // The caller's scene traversal releases the meshes and materials.
  return () => map.dispose();
}
