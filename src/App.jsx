import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUp, ChevronDown,
  CircleAlert, GitFork, Layers, Network, ScanLine, X,
} from 'lucide-react';
import '@fontsource/pixelify-sans/latin-600.css';
import BenchmarkPage from './BenchmarkPage.jsx';
import HarborStage from './HarborStage.jsx';
import LaunchFlight from './LaunchFlight.jsx';
import './styles.css';
import './harbor-workspace.css';
import './orbit-handoff.css';

const number = new Intl.NumberFormat('id-ID');
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
const sentimentLabels = { positive: 'Positif', neutral: 'Netral', negative: 'Negatif' };
const sentimentModels = {
  mlp: { name: 'Neural Network (MLP)', short: 'MLP', Icon: Network },
  svm: { name: 'Linear SVM', short: 'SVM', Icon: GitFork },
  nb: { name: 'Multinomial Naive Bayes', short: 'Naive Bayes', Icon: Layers },
};
const sentimentModelKeys = Object.keys(sentimentModels);
const sentimentScoreKeys = Object.keys(sentimentLabels);
const scoreClassByStation = { pos: 'positive', neu: 'neutral', neg: 'negative' };
const samples = [
  { label: 'positive', text: 'The food was amazing, porsinya juga pas.' },
  { label: 'neutral', text: 'The meeting starts at 10, link-nya ada di email.' },
  { label: 'negative', text: 'Delivery was late dan barangnya rusak.' },
];

const formatPercent = (value) => Number.isFinite(value) ? percent.format(value) : '—';
const formatNumber = (value) => Number.isFinite(value) ? number.format(value) : '—';
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const workspacePaths = { tes: '/sentiment', benchmark: '/benchmark' };
const harborEntranceMinimum = 540;
const harborEntranceMaximum = 1500;

function pageFromUrl() {
  const { pathname, hash } = window.location;
  const benchmark = pathname.replace(/\/$/, '') === workspacePaths.benchmark || ['#benchmark', '#evaluasi'].includes(hash);
  return benchmark ? 'benchmark' : 'tes';
}

function useWorkspacePage() {
  const [page, setPage] = useState(pageFromUrl);
  const nextFocus = useRef(null);

  useEffect(() => {
    const sync = () => setPage(pageFromUrl());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  useEffect(() => {
    document.title = page === 'benchmark' ? 'Benchmark model · Sentimen Indonesia' : 'Sentimen Indonesia';
    if (nextFocus.current !== page) return;
    nextFocus.current = null;
    document.getElementById(page === 'tes' ? 'panel-tes' : 'benchmark-title')?.focus({ preventScroll: true });
  }, [page]);

  function openPage(nextPage, focus = true) {
    if (nextPage === page) return;
    window.history.pushState(null, '', workspacePaths[nextPage]);
    nextFocus.current = focus ? nextPage : null;
    setPage(nextPage);
    window.scrollTo(0, 0);
  }

  return { page, openPage };
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia(reducedMotionQuery).matches);

  useEffect(() => {
    const preference = matchMedia(reducedMotionQuery);
    const sync = () => setReduced(preference.matches);
    preference.addEventListener('change', sync);
    sync();
    return () => preference.removeEventListener('change', sync);
  }, []);

  return reduced;
}

async function getJson(path, init) {
  const fallback = 'Layanan prediksi belum bisa dihubungi. Coba lagi sebentar.';
  const response = await fetch('/api/sentiment/' + path, init).catch(() => {
    throw new Error(fallback);
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json) throw new Error(json?.error || fallback);
  return json;
}

function usePredictor() {
  const [meta, setMeta] = useState(null);
  const [metaError, setMetaError] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const active = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    getJson('meta', { signal: controller.signal }).then(setMeta).catch(() => {
      if (!controller.signal.aborted) setMetaError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  function reset() {
    active.current?.abort();
    active.current = null;
    setPending(false);
    setError('');
    setResult(null);
  }

  async function predict(payload) {
    reset();
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      const output = await getJson('predict', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setResult(output);
        return output;
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return { meta, metaError, result, error, pending, reset, predict };
}

function Scores({ scoreEntries }) {
  return <div className="score-bars">{scoreEntries.map(({ id, label, score }) => <div key={id} className="score-line">
    <div><span>{label}</span><strong>{formatPercent(score)}</strong></div>
    <div className="score-track" aria-hidden="true"><span className={id} style={{ width: Number.isFinite(score) ? `${score * 100}%` : 0 }} /></div>
  </div>)}</div>;
}

function ModelPrediction({ modelKey, prediction, selected }) {
  const { name, Icon } = sentimentModels[modelKey];
  const label = prediction?.label;
  return <div className={selected ? 'model-outcome is-selected' : 'model-outcome'}>
    <Icon className="model-icon" size={19} aria-hidden="true" />
    <div className="model-info">
      {selected && <span className="model-choice">Model pilihan</span>}
      <h3>{name}</h3>
      {selected && label && <span className={'sentiment-label ' + label}><i className="dot" />{sentimentLabels[label]}</span>}
    </div>
    <div className="model-value">
      {!selected && label && <span className={'sentiment-label ' + label}><i className="dot" />{sentimentLabels[label]}</span>}
      {label ? <strong>{formatPercent(prediction.scores?.[label])}</strong> : <span className="empty-value" aria-hidden="true">—</span>}
    </div>
  </div>;
}

function HarborResults({ result, primaryModel, model, onModelChange, focusedClass, openDesk }) {
  const displayOrder = [primaryModel, ...sentimentModelKeys.filter((key) => key !== primaryModel)];
  const predictions = result?.models;
  const available = displayOrder.filter((key) => predictions?.[key]);
  const adjustedLabel = result?.contextDecision;
  const showAdjustment = adjustedLabel && adjustedLabel !== predictions?.[primaryModel]?.label;
  const selectedClass = scoreClassByStation[focusedClass];

  if (!available.length) return <div className="harbor-empty">
    <p>Analisis komentar untuk melihat pilar naik sesuai skornya.</p>
    <button className="harbor-action" type="button" onClick={openDesk}>Buka meja tulis <ArrowRight size={16} aria-hidden="true" /></button>
  </div>;

  return <>
    {showAdjustment && <p className="context-result">Label akhir setelah penyesuaian konteks <strong>{sentimentLabels[adjustedLabel]}</strong></p>}
    <label className="harbor-model-select">
      <span>Model di pilar</span>
      <select value={model} onChange={(event) => onModelChange(event.target.value)}>
        {available.map((key) => <option key={key} value={key}>{sentimentModels[key].short}</option>)}
      </select>
    </label>
    <div className="model-outcomes">
      {available.map((key) => <ModelPrediction key={key} modelKey={key} selected={key === primaryModel} prediction={predictions[key]} />)}
    </div>
    <dl className="harbor-static-scores" aria-label="Skor tiap kelas">
      {sentimentScoreKeys.map((key) => <div key={key}>
        <dt>{sentimentLabels[key]}</dt><dd>{formatPercent(predictions[model]?.scores?.[key])}</dd>
      </div>)}
    </dl>
    {selectedClass && <div className="harbor-class-detail" aria-live="polite">
      <h3>Skor {sentimentLabels[selectedClass].toLowerCase()} tiap model</h3>
      <dl>{available.map((key) => <div key={key}>
        <dt>{sentimentModels[key].short}</dt><dd>{formatPercent(predictions[key].scores?.[selectedClass])}</dd>
      </div>)}</dl>
    </div>}
    <details className="score-details">
      <summary>Bandingkan semua skor <ChevronDown size={16} aria-hidden="true" /></summary>
      <p>Skor menunjukkan seberapa kuat tiap model memilih label pada komentar ini.</p>
      <div className="score-breakdown">
        {available.map((key) => <div key={key}>
          <h3>{sentimentModels[key].name}</h3>
          <Scores scoreEntries={sentimentScoreKeys.map((id) => ({ id, label: sentimentLabels[id], score: predictions[key].scores?.[id] }))} />
        </div>)}
      </div>
    </details>
  </>;
}

function SentimentTool({ state, motionEnabled, active, actions, sceneRef }) {
  const [comment, setComment] = useState('');
  const [chosenSample, setChosenSample] = useState(null);
  const [view, setView] = useState('overview');
  const [activeModel, setActiveModel] = useState(null);
  const [focusedClass, setFocusedClass] = useState(null);
  const [harborReady, setHarborReady] = useState(false);
  const [entrance, setEntrance] = useState(() => motionEnabled ? 'arriving' : 'done');
  const [entranceStarted] = useState(() => performance.now());
  const maxLength = state.meta?.input?.maxLength || 2000;
  const sampleOptions = state.meta?.examples?.length ? state.meta.examples : samples;
  const [validation, setValidation] = useState('');
  const field = useRef(null);
  const drawerHeading = useRef(null);
  const currentView = useRef('overview');
  const focusNext = useRef(null);
  const previousStation = useRef('desk');
  const predictions = state.result?.models;
  const selected = state.result?.selectedModel ?? state.meta?.selectedModel;
  const primaryModel = sentimentModelKeys.includes(selected) ? selected : 'mlp';
  const model = predictions?.[activeModel] ? activeModel : primaryModel;
  const modelScores = predictions?.[model]?.scores;
  const scores = useMemo(() => {
    const values = sentimentScoreKeys.map((key) => modelScores?.[key]);
    return values.every(Number.isFinite) ? values : null;
  }, [modelScores]);
  const scoreText = Object.fromEntries(sentimentScoreKeys.map((key) => [key, formatPercent(modelScores?.[key])]));

  useEffect(() => {
    if (!motionEnabled) {
      setEntrance('done');
      return;
    }
    if (entrance !== 'arriving') return;
    const duration = harborReady ? harborEntranceMinimum : harborEntranceMaximum;
    const delay = Math.max(0, duration - (performance.now() - entranceStarted));
    const timer = window.setTimeout(() => setEntrance('revealing'), delay);
    return () => window.clearTimeout(timer);
  }, [entrance, entranceStarted, harborReady, motionEnabled]);

  useEffect(() => {
    if (!active || focusNext.current !== view) return;
    focusNext.current = null;
    if (view === 'desk') field.current?.focus();
    else if (view === 'pillars') drawerHeading.current?.focus();
    else document.getElementById(`harbor-${previousStation.current}-button`)?.focus();
  }, [active, view]);

  function moveTo(next) {
    if (currentView.current === next) return;
    currentView.current = next;
    focusNext.current = next;
    setView(next);
  }

  function selectStation(id) {
    const isDesk = id === 'desk';
    previousStation.current = isDesk ? 'desk' : 'pillars';
    setFocusedClass((current) => Object.hasOwn(scoreClassByStation, id) && id !== current ? id : null);
    moveTo(isDesk ? 'desk' : 'pillars');
  }

  async function analyse(text) {
    setActiveModel(null);
    setFocusedClass(null);
    const result = await state.predict({ text });
    if (result && currentView.current === 'desk') moveTo('pillars');
  }

  function update(value) {
    setComment(value);
    setChosenSample(null);
    setValidation('');
    state.reset();
  }

  function submit(event) {
    event.preventDefault();
    if (!/\p{L}/u.test(comment)) {
      setValidation(comment.trim() ? 'Komentar perlu mengandung huruf.' : 'Masukkan komentar dulu.');
      field.current?.focus();
      return;
    }
    void analyse(comment.trim());
  }

  function useSample(example) {
    setComment(example.text);
    setChosenSample(example.label);
    setValidation('');
    void analyse(example.text);
  }

  function dismissEntrance() {
    if (entrance !== 'done') setEntrance('done');
  }

  return <div className="harbor-workspace" id="prediksi" data-view={view}
    onPointerDownCapture={dismissEntrance} onFocusCapture={dismissEntrance}>
    <div className="harbor-intro shell">
      <h1>Analisis sentimen komentar</h1>
      <p>Tulis komentar di meja, lalu baca hasilnya di pilar.</p>
    </div>
    <HarborStage view={view} motionEnabled={motionEnabled} scores={scores} scoreText={scoreText}
      focusedClass={focusedClass} onSelect={selectStation} actions={actions} sceneRef={sceneRef} onStartupReady={setHarborReady} />
    {motionEnabled && entrance !== 'done' && <div className="harbor-arrival" data-phase={entrance} aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setEntrance('done');
      }}>
      <div className="harbor-arrival-wave" />
      <div className="harbor-arrival-brand">
        <span className="harbor-arrival-light" />
        <span className="harbor-arrival-title">Sentimen Indonesia</span>
      </div>
    </div>}
    {view !== 'overview' && <div className="harbor-drawer shell" onKeyDown={(event) => {
      if (event.key === 'Escape' && event.target.tagName !== 'SELECT') moveTo('overview');
    }}>
      <section className={view === 'desk' ? 'harbor-editor' : 'harbor-results'} aria-labelledby="harbor-drawer-title">
        <div className="harbor-drawer-title">
          <h2 id="harbor-drawer-title" ref={drawerHeading} tabIndex={-1}>{view === 'desk' ? 'Meja tulis' : 'Pilar sentimen'}</h2>
          <button className="harbor-close" type="button" onClick={() => moveTo('overview')} aria-label="Kembali ke dermaga" aria-keyshortcuts="Escape">
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        {view === 'desk' ? <form onSubmit={submit} noValidate>
        <label className="harbor-editor-label" htmlFor="comment">Komentar</label>
        <textarea ref={field} autoComplete="off" id="comment" placeholder="Tulis atau tempel komentar di sini…" required
          maxLength={maxLength} value={comment} onChange={(event) => update(event.target.value)}
          aria-invalid={Boolean(validation)} aria-describedby={validation ? 'input-validation' : 'character-count'} />
        <div className="field-meta">
          <p className="character-count" id="character-count">{formatNumber(comment.length)} / {formatNumber(maxLength)} karakter</p>
          {comment && <button className="clear-input" type="button" onClick={() => { update(''); field.current?.focus(); }}>
            <X size={15} aria-hidden="true" /> Hapus teks
          </button>}
        </div>
        {validation && <p className="validation" id="input-validation" role="alert">{validation}</p>}
        {state.error && <p className="result-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{state.error}</p>}
        <div className="example-group">
          <span className="example-label">Coba contoh</span>
          <div className="examples">{sampleOptions.map((example) => <button type="button" key={example.label}
            aria-pressed={chosenSample === example.label} className="example" onClick={() => useSample(example)}>
            <i className={'dot ' + example.label} aria-hidden="true" />{sentimentLabels[example.label]}
          </button>)}</div>
        </div>
        <button className="primary" type="submit" disabled={state.pending}>
          <ScanLine size={19} aria-hidden="true" />
          {state.pending ? 'Menganalisis…' : 'Analisis sentimen'}
          <ArrowRight className="action-arrow" size={19} aria-hidden="true" />
        </button>
        </form> : <HarborResults result={state.result} primaryModel={primaryModel} model={model} onModelChange={setActiveModel}
          focusedClass={focusedClass} openDesk={() => selectStation('desk')} />}
      </section>
    </div>}
  </div>;
}

export default function App() {
  const state = usePredictor();
  const reducedMotion = useReducedMotion();
  const { page, openPage } = useWorkspacePage();
  const [direction, setDirection] = useState(null);
  const harborScene = useRef(null);
  const benchmarkPanel = useRef(null);
  const flightActive = useRef(false);
  const flightFocus = useRef(null);
  const isTest = page === 'tes';

  useEffect(() => {
    if (direction || !flightFocus.current) return;
    document.getElementById(flightFocus.current)?.focus({ preventScroll: true });
    flightFocus.current = null;
  }, [direction, page]);

  function updateFlight(progress, travel, presentation) {
    harborScene.current?.setAscent(Math.min(1, progress / 0.57));
    if (!Number.isFinite(presentation)) return;
    const arrival = travel === 'ascent';
    const eased = arrival ? 1 - (1 - presentation) ** 3 : presentation ** 2;
    const offset = arrival ? 40 * (1 - eased) : -40 * eased;
    const visibility = arrival ? eased : 1 - eased;
    benchmarkPanel.current?.style.setProperty('--orbit-panel-y', `${offset}px`);
    benchmarkPanel.current?.style.setProperty('--orbit-panel-visibility', String(visibility));
  }

  function finishFlight(target) {
    harborScene.current?.setAscent(0);
    benchmarkPanel.current?.style.removeProperty('--orbit-panel-y');
    benchmarkPanel.current?.style.removeProperty('--orbit-panel-visibility');
    flightActive.current = false;
    flightFocus.current = target;
    setDirection(null);
  }

  function handoff() {
    if (!flightActive.current) return;
    if (direction === 'ascent') {
      updateFlight(1, direction, 0);
      openPage('benchmark', false);
    } else {
      harborScene.current?.setAscent(1);
      openPage('tes', false);
    }
  }

  function finishAtCurrentPage() {
    finishFlight(pageFromUrl() === 'tes' ? 'launch-to-benchmark' : 'benchmark-title');
  }

  function navigate(event, nextPage) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (nextPage === page || flightActive.current) return;
    if (!reducedMotion) {
      flightActive.current = true;
      if (isTest) void import('./benchmarkScene.js').catch(() => {});
      setDirection(isTest ? 'ascent' : 'descent');
      return;
    }
    openPage(nextPage);
  }

  const benchmarkControl = <a id="launch-to-benchmark" className="harbor-benchmark-link" aria-label="Luncur ke Benchmark"
    href={workspacePaths.benchmark} onClick={(event) => navigate(event, 'benchmark')}>
    Benchmark <ArrowUp size={18} aria-hidden="true" />
  </a>;
  const backControl = <a className="benchmark-back" href={workspacePaths.tes} onClick={(event) => navigate(event, 'tes')}>
    <ArrowLeft size={17} aria-hidden="true" />Kembali ke dermaga
  </a>;
  return <div className="app app-sentiment" data-workspace={page} data-flight={direction ? 'active' : undefined}>
    <a className="skip-link" href={isTest ? '#harbor-desk-button' : '#evaluasi'}>{isTest ? 'Langsung ke meja tulis' : 'Langsung ke benchmark'}</a>
    <main inert={Boolean(direction) || undefined}>
      <section className="workspace-panel" id="panel-tes" aria-label="Tes Sentimen" tabIndex={-1} hidden={!isTest}>
        <SentimentTool state={state} active={isTest} motionEnabled={isTest && !reducedMotion} actions={benchmarkControl} sceneRef={harborScene} />
      </section>
      <div className="workspace-panel" id="panel-benchmark" ref={benchmarkPanel} hidden={isTest}>
        <BenchmarkPage meta={state.meta} metaError={state.metaError} backControl={backControl} motionEnabled={!isTest && !reducedMotion}
          models={sentimentModels} labels={sentimentLabels} formatPercent={formatPercent} formatNumber={formatNumber} />
      </div>
    </main>
    {(direction || !isTest) && <LaunchFlight direction={direction} inOrbit={!isTest} onProgress={updateFlight}
      onHandoff={handoff} onFinish={finishAtCurrentPage} onCancel={finishAtCurrentPage} />}
  </div>;
}
