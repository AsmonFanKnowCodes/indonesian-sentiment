import { useEffect, useMemo, useRef, useState } from 'react';

const marks = [0, 25, 50, 75, 100];

function hasPosition(point) {
  return Number.isFinite(point?.x) && Number.isFinite(point?.y);
}

function position(point) {
  return { left: `${point.x * 100}%`, top: `${point.y * 100}%` };
}

function samePosition(previous, next) {
  return hasPosition(previous) && hasPosition(next)
    && Math.abs(previous.x - next.x) < 0.0005
    && Math.abs(previous.y - next.y) < 0.0005;
}

function sameProjection(previous, next) {
  return previous && ['mlp', 'svm', 'nb'].every((key) => (
    samePosition(previous[key], next[key]) && samePosition(previous.scores?.[key], next.scores?.[key])
  )) && (previous.ticks?.length ?? 0) === (next.ticks?.length ?? 0)
    && (next.ticks ?? []).every((tick, index) => (
      tick.value === previous.ticks[index].value && samePosition(tick, previous.ticks[index])
    ));
}

function StaticScores({ rows, selectedModel, metric, formatPercent, values }) {
  return <div className="benchmark-static">
    <ol className="benchmark-bar-list" aria-label={`Skor ${metric} tiap model`} aria-live="polite">
      {rows.map(({ key, model }, index) => <li className="benchmark-bar-row" key={key}
        data-model={key} data-leader={index === 0 && Number.isFinite(values[key]) ? true : undefined}>
        <div className="benchmark-bar-head">
          <span className="benchmark-model-name">{model.name}</span>
          {key === selectedModel && <span className="benchmark-model-badge">Model pilihan</span>}
          <strong className="benchmark-value">{formatPercent(values[key])}</strong>
        </div>
        <div className="benchmark-bar-scale" aria-hidden="true">
          <span className="benchmark-bar-fill" style={{ width: `${(values[key] ?? 0) * 100}%` }} />
        </div>
      </li>)}
    </ol>
    <div className="benchmark-axis" aria-hidden="true">{marks.map((mark) => <span key={mark}>{mark}%</span>)}</div>
  </div>;
}

export default function BenchmarkStage({ rows, selectedModel, metric, valueKey, formatPercent, motionEnabled }) {
  const values = useMemo(() => Object.fromEntries(rows.map(({ key, values: scores }) => {
    const score = scores[valueKey];
    return [key, Number.isFinite(score) && score >= 0 && score <= 1 ? score : undefined];
  })), [rows, valueKey]);
  const canvas = useRef(null);
  const scene = useRef(null);
  const latest = useRef({ values, motionEnabled });
  const [anchors, setAnchors] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    latest.current.values = values;
    scene.current?.setValues(values);
  }, [values]);

  useEffect(() => {
    latest.current.motionEnabled = motionEnabled;
    scene.current?.setMotion(motionEnabled);
  }, [motionEnabled]);

  useEffect(() => {
    const element = canvas.current;
    let cancelled = false;
    let observer;

    function loadScene() {
      import('./benchmarkScene.js').then(({ createBenchmarkScene }) => {
        if (cancelled) return;
        scene.current = createBenchmarkScene(element, {
          onContextLost: () => { if (!cancelled) setReady(false); },
          onProject: (next) => {
            if (!cancelled) setAnchors((current) => sameProjection(current, next) ? current : next);
          },
        });
        if (!scene.current) return;
        scene.current.setValues(latest.current.values);
        scene.current.setMotion(latest.current.motionEnabled);
        setReady(true);
      }).catch(() => {
        if (cancelled) return;
        scene.current?.dispose();
        scene.current = null;
        setReady(false);
      });
    }

    if (element.getBoundingClientRect().width > 0) {
      loadScene();
    } else {
      observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width === 0) return;
        observer.disconnect();
        loadScene();
      });
      observer.observe(element);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const projected = ready && rows.every(({ key }) => (
    hasPosition(anchors?.[key]) && hasPosition(anchors?.scores?.[key])
  ));

  return <div className="benchmark-stage" data-renderer={projected ? 'three' : 'static'}>
    <canvas ref={canvas} className="benchmark-canvas" aria-hidden="true" />
    {projected ? <>
      <ol className="benchmark-plaque-layer" aria-label={`Skor ${metric} tiap model`} aria-live="polite">
        {rows.map(({ key, model }) => <li key={key} data-model={key}>
          <span className="benchmark-plaque" style={position(anchors[key])}>
            <span className="sr-only">{model.name}</span>
            <span className="benchmark-plaque-name" aria-hidden="true">{model.short || model.name}</span>
            {key === selectedModel && <span className="benchmark-plaque-choice">Model pilihan</span>}
          </span>
          <strong className="benchmark-plaque-value" style={position(anchors.scores[key])}>{formatPercent(values[key])}</strong>
        </li>)}
      </ol>
      <div className="benchmark-tick-layer" aria-hidden="true">
        {anchors.ticks?.filter(hasPosition).map((tick) => <span key={tick.value} className="benchmark-tick" style={position(tick)}>
          {tick.value}%
        </span>)}
      </div>
    </> : <StaticScores rows={rows} selectedModel={selectedModel} metric={metric} formatPercent={formatPercent} values={values} />}
  </div>;
}
