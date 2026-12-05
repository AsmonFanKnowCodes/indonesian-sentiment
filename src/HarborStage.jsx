import { useEffect, useRef, useState } from 'react';
import { ChartColumn, Feather } from 'lucide-react';

const scoreStations = [
  { id: 'pos', key: 'positive', label: 'Positif' },
  { id: 'neu', key: 'neutral', label: 'Netral' },
  { id: 'neg', key: 'negative', label: 'Negatif' },
];

function anchorPosition(point) {
  const x = Math.min(0.89, Math.max(0.11, point.x));
  const y = Math.min(0.93, Math.max(0.12, point.y));
  return { left: `${x * 100}%`, top: `${y * 100}%` };
}

function sameProjection(current, next) {
  return current && Object.keys(next).every((id) => current[id]
    && Math.abs(current[id].x - next[id].x) < 0.001
    && Math.abs(current[id].y - next[id].y) < 0.001);
}

function StationButtons({ anchors, view, onSelect }) {
  const choices = [
    { id: 'desk', label: 'Tulis komentar', Icon: Feather },
    { id: 'pillars', label: 'Baca pilar', Icon: ChartColumn },
  ];
  return choices.filter(({ id }) => !anchors || view !== id).map(({ id, label, Icon }) => <button type="button" key={id}
    id={`harbor-${id}-button`} className={anchors ? `harbor-hotspot is-${id}` : 'harbor-action'}
    style={anchors ? anchorPosition(anchors[id]) : undefined}
    aria-pressed={view === id} onClick={() => onSelect(id)}>
    <Icon size={16} aria-hidden="true" />{label}
  </button>);
}

export default function HarborStage({ view, motionEnabled, scores, scoreText, focusedClass, onSelect, actions, sceneRef, onStartupReady }) {
  const canvas = useRef(null);
  const scene = sceneRef;
  const latest = useRef({ motionEnabled, view, scores, focusedClass, onSelect });
  const [anchors, setAnchors] = useState(null);
  const [renderer, setRenderer] = useState('loading');

  useEffect(() => { latest.current.onSelect = onSelect; }, [onSelect]);
  useEffect(() => {
    latest.current.motionEnabled = motionEnabled;
    scene.current?.setMotion(motionEnabled);
  }, [motionEnabled]);
  useEffect(() => {
    latest.current.view = view;
    scene.current?.setView(view);
  }, [view]);
  useEffect(() => {
    latest.current.scores = scores;
    scene.current?.setScores(scores);
  }, [scores]);
  useEffect(() => {
    latest.current.focusedClass = focusedClass;
    scene.current?.setSelectedClass(focusedClass);
  }, [focusedClass]);

  useEffect(() => {
    let cancelled = false;

    function useStaticHarbor() {
      setRenderer('static');
      onStartupReady(true);
    }

    import('./harborScene.js').then(({ createHarborScene }) => {
      if (cancelled) return;
      scene.current = createHarborScene(canvas.current, {
        onReady: () => {
          setRenderer('three');
          onStartupReady(true);
        },
        onContextLost: useStaticHarbor,
        onSelect: (id) => latest.current.onSelect(id),
        onProject: (next) => setAnchors((current) => sameProjection(current, next) ? current : next),
      });
      const state = latest.current;
      scene.current.setMotion(state.motionEnabled);
      scene.current.setView(state.view);
      scene.current.setScores(state.scores);
      scene.current.setSelectedClass(state.focusedClass);
    }).catch(() => {
      if (cancelled) return;
      scene.current?.dispose();
      scene.current = null;
      useStaticHarbor();
    });

    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [scene, onStartupReady]);

  const projected = renderer === 'three' && anchors?.desk && anchors?.pillars;
  return <div className="harbor-stage" data-view={view} data-renderer={renderer}>
    <canvas className="harbor-canvas" ref={canvas} aria-hidden="true" />
    <div className="harbor-scene-actions shell">{actions}</div>
    {projected ? <div className="harbor-hotspots">
      <StationButtons anchors={anchors} view={view} onSelect={onSelect} />
      {scores && view === 'pillars' && scoreStations.map(({ id, key, label }) => anchors[id] && <button
        type="button" key={id} className={`harbor-score ${key}`} data-class={id} style={anchorPosition(anchors[id])}
        aria-pressed={focusedClass === id} aria-label={`${label} ${scoreText[key]}`} onClick={() => onSelect(id)}>
        <span className="harbor-score-name">{label}</span><strong>{scoreText[key]}</strong>
      </button>)}
    </div> : <div className="harbor-menu shell" aria-label="Pilih bagian">
      <StationButtons view={view} onSelect={onSelect} />
    </div>}
  </div>;
}
