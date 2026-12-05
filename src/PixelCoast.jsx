import { useEffect, useRef, useState } from 'react';
import './pixel-coast.css';

const width = 448;
const height = 144;

function pixelPainter(ctx) {
  function block(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function polygon(points, color) {
    const rows = points.map(([, y]) => y);
    for (let row = Math.min(...rows); row < Math.max(...rows); row++) {
      const sample = row + 0.5;
      const intersections = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 > sample) === (y2 > sample)) continue;
        intersections.push(x1 + (x2 - x1) * (sample - y1) / (y2 - y1));
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i < intersections.length; i += 2) {
        const x = Math.round(intersections[i]);
        const line = Math.round(intersections[i + 1]) - x;
        if (line > 0) block(x, row, line, 1, color);
      }
    }
  }

  return { block, polygon };
}

function paintSky({ block, polygon }) {
  block(0, 0, width, 70, '#a9dce8');
  block(0, 43, width, 27, '#bbe6e9');
  block(0, 58, width, 12, '#d0ece6');

  polygon([[89, 13], [105, 13], [105, 16], [111, 16], [111, 22], [115, 22], [115, 37],
    [111, 37], [111, 44], [105, 44], [105, 47], [89, 47], [89, 44], [83, 44], [83, 37],
    [79, 37], [79, 22], [83, 22], [83, 16], [89, 16]], '#fff7cc');
  block(91, 16, 13, 2, '#fffbdf');

  polygon([[0, 70], [18, 59], [36, 54], [47, 48], [59, 47], [75, 55], [98, 60], [117, 65],
    [137, 64], [163, 56], [181, 51], [206, 52], [229, 61], [252, 63], [266, 56], [283, 54],
    [303, 59], [321, 60], [346, 48], [365, 51], [376, 54], [417, 60], [448, 52], [448, 75], [0, 75]], '#a6bacc');
  polygon([[0, 70], [26, 64], [46, 54], [60, 55], [78, 62], [111, 68], [145, 65], [181, 56],
    [191, 57], [215, 64], [244, 67], [267, 61], [285, 61], [314, 67], [345, 54], [360, 55],
    [393, 62], [421, 64], [448, 58], [448, 73], [0, 73]], '#86aabd');
  polygon([[0, 71], [17, 70], [41, 63], [59, 60], [66, 64], [92, 69], [115, 69], [140, 68],
    [170, 61], [187, 63], [213, 70], [254, 69], [276, 65], [297, 69], [333, 66], [354, 59],
    [377, 66], [418, 69], [448, 65], [448, 73], [0, 73]], '#77a5b3');
  block(0, 69, 88, 1, '#caeae5');
  block(153, 69, 113, 1, '#d6ece5');
  block(266, 46, 33, 2, '#e4f3e4');
  block(277, 44, 17, 2, '#eff5e5');
  block(231, 35, 42, 1, '#e2f2e7');
  block(15, 37, 44, 2, '#e8f3e8');
  block(25, 35, 32, 2, '#f7f5e4');
  block(40, 33, 13, 2, '#fcf7e3');
  block(2, 39, 39, 1, '#d6eee8');
  block(327, 21, 46, 1, '#cdecf0');
}

function paintSea({ block, polygon }) {
  block(0, 70, width, height - 70, '#58b7c4');
  block(0, 70, width, 22, '#8ad0d3');
  polygon([[0, 82], [112, 87], [195, 84], [250, 79], [448, 79], [448, 95], [221, 112],
    [127, 110], [64, 116], [0, 105]], '#6ec7ce');
  polygon([[0, 133], [75, 128], [147, 132], [198, 123], [269, 121], [448, 103], [448, 144], [0, 144]], '#52afbd');

  let seed = 412;
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const highlights = ['#64bdc8', '#80d2d3', '#9de0dc', '#b9ebe2', '#8dd5d6'];
  for (let i = 0; i < 290; i++) {
    const y = 71 + Math.floor(sample() * 73);
    const x = Math.floor(sample() * width);
    const w = 2 + Math.floor(sample() * (4 + (y - 71) * 0.24));
    const bright = x > 72 - (y - 71) * 0.28 && x < 118 + (y - 71) * 0.19;
    block(x, y, w, 1, highlights[bright ? 2 + i % 3 : i % 3]);
  }

  block(138, 100, 1, 26, '#637b70');
  polygon([[137, 101], [137, 122], [121, 122]], '#fff2ce');
  polygon([[139, 105], [151, 122], [139, 122]], '#f6ead6');
  polygon([[137, 108], [137, 121], [126, 121]], '#f8e4ab');
  polygon([[118, 124], [154, 124], [149, 128], [126, 128]], '#366c76');
  block(123, 124, 27, 1, '#b5e0d1');
  block(128, 129, 22, 1, '#a3dcdb');
  block(110, 128, 22, 1, '#b4e5dd');
  block(99, 130, 25, 1, '#76cbd1');

  for (const [x, y] of [[42, 56], [57, 53], [64, 57], [249, 43], [259, 42]]) {
    block(x, y, 2, 1, '#517b8b');
    block(x + 2, y + 1, 2, 1, '#517b8b');
    block(x + 4, y, 2, 1, '#517b8b');
  }
}

function paintPort({ block, polygon }) {
  const cliff = [[221, 130], [244, 120], [262, 104], [284, 97], [304, 97], [331, 84], [361, 76],
    [384, 68], [405, 68], [421, 64], [448, 66], [448, 144], [221, 144]];
  polygon(cliff, '#9c896d');
  polygon([[221, 130], [245, 121], [266, 103], [308, 96], [337, 82], [370, 74], [407, 65],
    [448, 62], [448, 112], [365, 116], [313, 125], [259, 137], [221, 137]], '#d1bd8b');
  polygon([[229, 128], [261, 111], [283, 109], [326, 95], [369, 81], [402, 73], [448, 72],
    [448, 91], [387, 101], [334, 113], [312, 125], [259, 129], [242, 136], [225, 136]], '#e6d39c');
  polygon([[262, 126], [306, 109], [349, 103], [374, 92], [409, 86], [448, 82], [448, 99],
    [409, 104], [368, 120], [339, 123], [300, 138], [268, 137]], '#efe1ad');
  polygon([[221, 135], [254, 132], [258, 136], [281, 132], [288, 137], [319, 134], [333, 128],
    [352, 127], [368, 119], [390, 120], [409, 115], [448, 110], [448, 144], [221, 144]], '#af9974');
  polygon([[224, 142], [263, 139], [272, 142], [309, 138], [326, 139], [354, 131], [370, 134],
    [391, 123], [424, 123], [442, 115], [448, 116], [448, 144], [224, 144]], '#9a876c');
  block(216, 136, 11, 1, '#c2e0c9');
  block(206, 139, 21, 1, '#a7d8ce');
  block(235, 122, 17, 1, '#afdcd0');

  const masonry = ['#e9d6a4', '#d9c392', '#bda880', '#f5e5b5'];
  for (let i = 0; i < 57; i++) {
    const x = 243 + i * 29 % 205;
    const y = 130 - Math.floor((x - 243) * 0.10) + i % 14;
    block(x, y, 2 + i % 11, 1, masonry[i % masonry.length]);
  }

  for (const [x, y, w, h, roof] of [
    [282, 94, 16, 10, false], [302, 87, 19, 13, true], [320, 83, 16, 16, false],
    [414, 75, 14, 11, false], [431, 81, 15, 14, true], [405, 102, 19, 21, true],
    [428, 113, 22, 23, false], [382, 115, 17, 15, false], [304, 114, 23, 17, true],
    [265, 117, 17, 11, false], [327, 122, 17, 14, false],
  ]) {
    const top = y - h;
    polygon([[x, top], [x + 5, top - 4], [x + w + 5, top - 4], [x + w, top]], roof ? '#da8b60' : '#fff3ce');
    block(x, top, w, h, '#f9edca');
    polygon([[x + w, top], [x + w + 5, top - 4], [x + w + 5, y - 4], [x + w, y]], '#c6b393');
    block(x - 1, top, w + 2, 2, roof ? '#be6c4f' : '#eee0b9');
    block(x + 4, top + 5, 3, 4, '#548393');
    block(x + w - 6, y - 6, 3, 6, '#3e7584');
    block(x + 1, y - 1, w - 1, 1, '#e0c998');
  }

  polygon([[333, 86], [401, 86], [412, 80], [345, 80]], '#fcf0c4');
  block(333, 86, 68, 5, '#c5ae80');
  polygon([[401, 86], [412, 80], [412, 85], [401, 91]], '#b7a17f');
  block(337, 83, 62, 3, '#ffedbd');
  block(343, 59, 53, 24, '#a99176');
  for (const x of [341, 351, 361, 371, 381, 391]) {
    block(x, 58, 5, 25, '#f9e8b9');
    block(x + 4, 60, 1, 21, '#bda987');
    block(x - 1, 58, 7, 2, '#fff5ca');
    block(x - 1, 81, 7, 2, '#ffedb8');
  }
  polygon([[396, 56], [407, 49], [407, 77], [396, 83]], '#c1ad88');
  polygon([[335, 57], [367, 38], [401, 56]], '#b96e51');
  polygon([[367, 38], [379, 32], [412, 49], [401, 56]], '#e09767');
  polygon([[341, 55], [367, 42], [393, 55]], '#f5d5a0');
  block(335, 56, 67, 3, '#f8e4b6');
  block(337, 60, 61, 2, '#d0ad83');
  block(364, 49, 7, 4, '#d48c60');

  for (const [x, y] of [[259, 121], [290, 109], [312, 81], [328, 96], [374, 104], [408, 91], [424, 70], [349, 115]]) {
    block(x + 1, y - 2, 2, 3, '#9e8a60');
    block(x, y - 7, 4, 5, '#84905f');
    block(x + 1, y - 9, 2, 7, '#a7a867');
    block(x - 1, y, 6, 1, '#a58c64');
  }

  block(355, 121, 40, 1, '#f8e7b0');
  block(354, 122, 39, 1, '#cbab7c');
  block(352, 123, 38, 1, '#f8e7b0');
  block(351, 124, 37, 1, '#cbab7c');
}

export default function PixelCoast({ motionEnabled = true }) {
  const artwork = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const latestMotion = useRef(motionEnabled);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    latestMotion.current = motionEnabled;
    scene.current?.setMotion(motionEnabled);
  }, [motionEnabled]);

  useEffect(() => {
    const base = artwork.current;
    const ctx = base.getContext('2d', { alpha: false });
    if (!ctx) return;
    const painter = pixelPainter(ctx);
    paintSky(painter);
    paintSea(painter);
    paintPort(painter);

    let cancelled = false;
    import('./panoramaScene.js').then(({ createPanoramaScene }) => {
      if (cancelled) return;
      scene.current = createPanoramaScene(canvas.current, base, () => setRendered(false));
      scene.current.setMotion(latestMotion.current);
      setRendered(true);
    }).catch(() => {
      if (!cancelled) setRendered(false);
    });

    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  return (
    <div className="coast-panorama" aria-hidden="true" data-renderer={rendered ? 'three' : 'static'}>
      <canvas ref={artwork} width={width} height={height} />
      <canvas className="coast-panorama__render" ref={canvas} width={width} height={height} />
    </div>
  );
}
