import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApi } from '../hooks/useApi.js';
import { Badge, fmt, State } from '../components/Ui.jsx';

function Heatmap({ values = [] }) {
  const maximum = Math.max(1, ...values.flat());
  return (
    <div className="heatmap" aria-label="Anonymous occupancy heatmap">
      {values.flatMap((row, y) => row.map((value, x) => (
        <div
          key={`${y}-${x}`}
          className="heat-cell"
          title={`Zone ${y + 1}-${x + 1}: ${value} detections`}
          style={{ backgroundColor: `rgba(14, 124, 134, ${0.06 + 0.84 * (value / maximum)})` }}
        />
      )))}
    </div>
  );
}

function Results({ analysis }) {
  const metrics = analysis?.metrics ?? {};
  if (!analysis) return null;
  return (
    <article className="video-results">
      <div className="panel-heading">
        <div><span className="eyebrow">ANONYMOUS ACTIVITY ESTIMATE</span><h2>{analysis.sourceLabel}</h2></div>
        <Badge kind={analysis.status === 'running' ? 'good' : analysis.status === 'failed' ? 'bad' : 'muted'}>{analysis.status}</Badge>
      </div>
      {analysis.errorMessage && <p className="error" role="alert">{analysis.errorMessage}</p>}
      <div className="video-metrics">
        <div><strong>{fmt(metrics.estimatedVisitors ?? 0)}</strong><span>estimated visits</span></div>
        <div><strong>{fmt(metrics.averageOccupancy ?? 0)}</strong><span>average occupancy</span></div>
        <div><strong>{fmt(metrics.peakOccupancy ?? 0)}</strong><span>peak occupancy</span></div>
        <div><strong>{fmt(metrics.averageDwellSeconds ?? 0)}s</strong><span>estimated dwell</span></div>
      </div>
      <div className="heatmap-wrap"><Heatmap values={metrics.heatmap} /><p className="small muted">Relative detections by frame zone. Higher intensity means more people detected in that area.</p></div>
      <p className="small muted">Analyzed {fmt(metrics.framesAnalyzed ?? 0)} sample frames over {fmt(metrics.durationSeconds ?? 0)} seconds. Estimates may miss or double-count people.</p>
    </article>
  );
}

export default function VideoAnalytics() {
  const history = useApi('/video');
  const [file, setFile] = useState(null);
  const [cameraUrl, setCameraUrl] = useState('');
  const [activeSession, setActiveSession] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currentSession = useApi(activeSession ? `/video/live/${activeSession}` : null);

  useEffect(() => {
    if (!activeSession && history.data) {
      const active = history.data.find((item) => item.sourceType === 'live' && ['starting', 'running'].includes(item.status));
      if (active) setActiveSession(active.sessionId);
    }
  }, [activeSession, history.data]);

  useEffect(() => {
    if (!activeSession) return undefined;
    const timer = setInterval(() => currentSession.reload(), 3000);
    return () => clearInterval(timer);
  }, [activeSession, currentSession.reload]);

  const analyzeFile = async (event) => {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('video', file);
      const analysis = await api('/video/upload', { method: 'POST', body: formData });
      setResult(analysis);
      await history.reload();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const startCamera = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const analysis = await api('/video/live', { method: 'POST', body: { rtspUrl: cameraUrl } });
      setResult(analysis);
      setActiveSession(analysis.sessionId);
      setCameraUrl('');
      await history.reload();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const stopCamera = async () => {
    if (!activeSession) return;
    setBusy(true);
    setError('');
    try {
      const analysis = await api(`/video/live/${activeSession}/stop`, { method: 'POST' });
      setResult(analysis);
      setActiveSession('');
      await history.reload();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const current = currentSession.data ?? result;

  return (
    <div className="video-page">
      <div className="video-intro">
        <span className="eyebrow">PRIVACY-FIRST STORE INSIGHTS</span>
        <h1>Video analytics</h1>
        <p>Estimate footfall, occupancy, and dwell time from a store video or an allowlisted RTSP camera. Video is processed temporarily and never saved.</p>
      </div>

      <div className="video-grid">
        <form className="dashboard-panel video-form" onSubmit={analyzeFile}>
          <span className="eyebrow">RECORDED FOOTAGE</span>
          <h2>Analyze a video</h2>
          <p className="small muted">MP4, MOV, or AVI · up to 100 MB and 15 minutes. The original video is discarded after analysis.</p>
          <label>Choose a video<input type="file" accept=".mp4,.mov,.avi,video/mp4,video/quicktime,video/x-msvideo" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          {file && <span className="small muted">{file.name} · {fmt(file.size / (1024 * 1024))} MB</span>}
          <button disabled={!file || busy}>{busy ? 'Analyzing video…' : 'Analyze video'}</button>
        </form>

        <form className="dashboard-panel video-form" onSubmit={startCamera}>
          <span className="eyebrow">LIVE CAMERA</span>
          <h2>Connect an RTSP camera</h2>
          <p className="small muted">Only hosts explicitly added to <code>RTSP_ALLOWED_HOSTS</code> on the ML service can be accessed.</p>
          <label>Camera RTSP URL<input type="url" inputMode="url" placeholder="rtsp://camera-host:554/stream" value={cameraUrl} onChange={(event) => setCameraUrl(event.target.value)} required disabled={Boolean(activeSession)} /></label>
          {activeSession
            ? <button type="button" className="danger" disabled={busy} onClick={stopCamera}>{busy ? 'Stopping…' : 'Stop live analysis'}</button>
            : <button disabled={!cameraUrl || busy}>{busy ? 'Connecting…' : 'Start live analysis'}</button>}
        </form>
      </div>

      {error && <p className="error video-error" role="alert">{error}</p>}

      {activeSession && (
        <State loading={currentSession.loading} error={currentSession.error}>
          {current && <Results analysis={current} />}
        </State>
      )}
      {!activeSession && result && <Results analysis={result} />}

      <section className="video-history">
        <div className="panel-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>Analysis history</h2></div></div>
        <State loading={history.loading} error={history.error}>
          {history.data?.length
            ? <div className="video-history-list">{history.data.map((analysis) => (
              <button key={analysis._id} className="video-history-row" onClick={() => setResult(analysis)}>
                <span><strong>{analysis.sourceLabel}</strong><small>{analysis.sourceType === 'live' ? 'Live camera' : 'Uploaded video'} · {new Date(analysis.createdAt).toLocaleString()}</small></span>
                <Badge kind={analysis.status === 'failed' ? 'bad' : analysis.status === 'complete' ? 'good' : 'muted'}>{analysis.status}</Badge>
              </button>
            ))}</div>
            : <p className="chart-empty">Your completed video analyses will appear here.</p>}
        </State>
      </section>

      <p className="video-privacy">No face recognition, biometric identification, or individual video storage. Counts and dwell times are approximate and should be used only with appropriate notice and consent.</p>
    </div>
  );
}
