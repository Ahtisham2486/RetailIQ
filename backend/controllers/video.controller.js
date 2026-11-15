import { randomUUID } from 'node:crypto';
import { VideoAnalysis } from '../models/VideoAnalysis.js';
import { AppError } from '../utils/AppError.js';

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

async function requestVideoService(path, { method = 'GET', body, headers = {}, timeoutMs = 5 * 60 * 1000 } = {}) {
  const url = process.env.ML_SERVICE_URL || 'http://localhost:8000';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${url}${path}`, {
      method,
      headers: { 'x-internal-key': process.env.INTERNAL_API_KEY ?? '', ...headers },
      body,
      signal: controller.signal,
      ...(body && typeof body.pipe === 'function' ? { duplex: 'half' } : {}),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const status = response.status >= 400 && response.status < 500 ? response.status : 502;
      throw new AppError(
        result?.detail || 'The video analytics service returned an error.',
        status,
        response.status === 413 ? 'VIDEO_TOO_LARGE' : 'VIDEO_SERVICE_ERROR',
      );
    }
    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error.name === 'AbortError') {
      throw new AppError('Video analysis timed out. Try a shorter clip.', 504, 'VIDEO_ANALYSIS_TIMEOUT');
    }
    throw new AppError('The video analytics service is unavailable.', 503, 'VIDEO_SERVICE_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}

export const analyzeUpload = async (req, res) => {
  const contentType = req.headers['content-type'] ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data;')) {
    throw new AppError('Upload a video using a multipart form.', 400, 'INVALID_VIDEO_UPLOAD');
  }
  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (contentLength > MAX_UPLOAD_BYTES + 1024 * 1024) {
    throw new AppError('Video exceeds the 100 MB upload limit.', 413, 'VIDEO_TOO_LARGE');
  }

  const metrics = await requestVideoService('/video/upload', {
    method: 'POST',
    body: req,
    headers: { 'content-type': contentType },
    timeoutMs: 10 * 60 * 1000,
  });
  const sourceLabel = String(metrics.sourceLabel ?? 'Uploaded video').slice(0, 160);
  const analysis = await VideoAnalysis.create({
    owner: req.user._id,
    sourceType: 'upload',
    sourceLabel,
    status: 'complete',
    metrics,
  });
  res.status(201).json({ success: true, data: analysis });
};

export const startLive = async (req, res) => {
  const rtspUrl = req.body?.rtspUrl;
  if (typeof rtspUrl !== 'string') {
    throw new AppError('A configured RTSP camera URL is required.', 400, 'INVALID_CAMERA_URL');
  }
  let sourceLabel;
  try {
    sourceLabel = new URL(rtspUrl).hostname;
  } catch {
    throw new AppError('Enter a valid RTSP camera URL.', 400, 'INVALID_CAMERA_URL');
  }
  const sessionId = randomUUID();
  const analysis = await VideoAnalysis.create({
    owner: req.user._id,
    sourceType: 'live',
    sourceLabel: sourceLabel || 'RTSP camera',
    sessionId,
    status: 'starting',
  });

  try {
    const result = await requestVideoService('/video/live', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, rtsp_url: rtspUrl }),
    });
    analysis.status = result.status;
    analysis.metrics = result.metrics;
    analysis.errorMessage = result.error ?? '';
    await analysis.save();
    res.status(201).json({ success: true, data: analysis });
  } catch (error) {
    await analysis.deleteOne();
    throw error;
  }
};

export const listAnalyses = async (req, res) => {
  const data = await VideoAnalysis.find({ owner: req.user._id })
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();
  res.json({ success: true, data });
};

const ownedLiveSession = (owner, sessionId) => VideoAnalysis.findOne({
  owner,
  sessionId,
  sourceType: 'live',
});

export const getLiveStatus = async (req, res) => {
  const analysis = await ownedLiveSession(req.user._id, req.params.sessionId);
  if (!analysis) throw new AppError('Live analysis session not found.', 404, 'VIDEO_SESSION_NOT_FOUND');
  const result = await requestVideoService(`/video/live/${analysis.sessionId}`);
  analysis.status = result.status;
  analysis.metrics = result.metrics;
  analysis.errorMessage = result.error ?? '';
  await analysis.save();
  res.json({ success: true, data: analysis });
};

export const stopLive = async (req, res) => {
  const analysis = await ownedLiveSession(req.user._id, req.params.sessionId);
  if (!analysis) throw new AppError('Live analysis session not found.', 404, 'VIDEO_SESSION_NOT_FOUND');
  const result = await requestVideoService(`/video/live/${analysis.sessionId}/stop`, { method: 'POST' });
  analysis.status = result.status;
  analysis.metrics = result.metrics;
  analysis.errorMessage = result.error ?? '';
  await analysis.save();
  res.json({ success: true, data: analysis });
};
