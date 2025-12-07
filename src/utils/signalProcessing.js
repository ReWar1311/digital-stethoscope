// This is intentionally lightweight and tuned for phonocardiogram-style signals (20-200 Hz).

const TAU = Math.PI * 2;

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

const mean = (arr) => {
  if (!arr.length) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i += 1) s += arr[i];
  return s / arr.length;
};

const std = (arr, m = mean(arr)) => {
  if (arr.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i += 1) {
    const d = arr[i] - m;
    s += d * d;
  }
  return Math.sqrt(s / arr.length);
};

const quantile = (arr, q) => {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const pos = clamp(q, 0, 1) * (sorted.length - 1);
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
};

const movingAverage = (data, window) => {
  const n = data.length;
  if (n === 0) return [];
  const w = Math.max(1, window | 0);
  const out = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    sum += data[i];
    if (i >= w) sum -= data[i - w];
    out[i] = sum / Math.min(i + 1, w);
  }
  return out;
};

const movingRMS = (data, window) => {
  const n = data.length;
  if (n === 0) return [];
  const w = Math.max(1, window | 0);
  const out = new Float32Array(n);
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    const v = data[i];
    sumSq += v * v;
    if (i >= w) {
      const vOut = data[i - w];
      sumSq -= vOut * vOut;
    }
    out[i] = Math.sqrt(sumSq / Math.min(i + 1, w));
  }
  return out;
};

const medianMadClamp = (data, factor = 3) => {
  if (!data.length) return new Float32Array();
  const copy = [...data].sort((a, b) => a - b);
  const mid = Math.floor(copy.length / 2);
  const median = copy.length % 2 ? copy[mid] : (copy[mid - 1] + copy[mid]) / 2;
  const deviations = copy.map((v) => Math.abs(v - median));
  const mad = quantile(deviations, 0.5) || 1e-6;
  const lower = median - factor * mad;
  const upper = median + factor * mad;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 1) {
    out[i] = clamp(data[i], lower, upper);
  }
  return out;
};

const biquadCoeffs = (type, cutoffHz, q, sampleRate) => {
  const w0 = (TAU * cutoffHz) / sampleRate;
  const alpha = Math.sin(w0) / (2 * q);
  const cos = Math.cos(w0);
  let b0; let b1; let b2; let a0; let a1; let a2;
  if (type === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else {
    throw new Error('unsupported biquad type');
  }
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
};

const applyBiquad = (data, coeffs) => {
  const out = new Float32Array(data.length);
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  const { b0, b1, b2, a1, a2 } = coeffs;
  for (let i = 0; i < data.length; i += 1) {
    const x0 = data[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
  }
  return out;
};

const bandpass = (data, sampleRate, lowCut = 20, highCut = 180) => {
  const hp = applyBiquad(data, biquadCoeffs('highpass', lowCut, 0.707, sampleRate));
  const lp = applyBiquad(hp, biquadCoeffs('lowpass', highCut, 0.707, sampleRate));
  return lp;
};

const lowpass = (data, cutoffHz, sampleRate, q = 0.707) =>
  applyBiquad(data, biquadCoeffs('lowpass', cutoffHz, q, sampleRate));

const normalize = (data) => {
  const m = mean(data);
  const s = std(data, m) || 1e-9;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 1) {
    out[i] = (data[i] - m) / s;
  }
  return out;
};

const buildEnvelope = (data, sampleRate) => {
  // Full-wave rectify, then smooth with RMS and lowpass.
  const abs = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 1) abs[i] = Math.abs(data[i]);
  const rmsWin = Math.max(8, Math.round(sampleRate * 0.02)); // ~20 ms
  const rms = movingRMS(abs, rmsWin);
  const slow = lowpass(rms, 8, sampleRate); // smooth breathing oscillations
  return slow;
};

const findPeaks = (signal, sampleRate) => {
  if (!signal.length) return [];
  const sorted = [...signal].sort((a, b) => a - b);
  const med = quantile(sorted, 0.5);
  const mad = quantile(sorted.map((v) => Math.abs(v - med)), 0.5) || 1e-6;
  const threshold = med + 2.2 * mad; // slightly more permissive to avoid missing quiet S1
  const minDistance = Math.max(1, Math.round(sampleRate * 0.25));
  const peaks = [];
  let lastPeak = -minDistance;
  for (let i = 1; i < signal.length - 1; i += 1) {
    const v = signal[i];
    if (v < threshold) continue;
    if (v > signal[i - 1] && v >= signal[i + 1]) {
      if (i - lastPeak >= minDistance) {
        peaks.push(i);
        lastPeak = i;
      }
    }
  }
  return peaks;
};

const findWidth = (signal, peakIdx, sampleRate, fraction = 0.35, maxMs = 220) => {
  const peakVal = signal[peakIdx];
  const thr = peakVal * fraction;
  const maxOffset = Math.round((maxMs / 1000) * sampleRate);
  let start = peakIdx;
  for (let i = peakIdx; i >= Math.max(0, peakIdx - maxOffset); i -= 1) {
    if (signal[i] < thr) {
      start = i + 1;
      break;
    }
    start = i;
  }
  let end = peakIdx;
  for (let i = peakIdx; i <= Math.min(signal.length - 1, peakIdx + maxOffset); i += 1) {
    if (signal[i] < thr) {
      end = i - 1;
      break;
    }
    end = i;
  }
  return { start, end };
};

const dominantFrequency = (data, sampleRate, rangeHz = [0.1, 0.5]) => {
  // Naive DFT sufficient for low downsampled arrays
  const n = data.length;
  if (n < 8) return 0;
  const [low, high] = rangeHz;
  let bestFreq = 0;
  let bestAmp = 0;
  for (let k = 1; k < n / 2; k += 1) {
    const freq = (k * sampleRate) / n;
    if (freq < low || freq > high) continue;
    let re = 0;
    let im = 0;
    for (let nIdx = 0; nIdx < n; nIdx += 1) {
      const phase = (TAU * k * nIdx) / n;
      const v = data[nIdx];
      re += v * Math.cos(phase);
      im -= v * Math.sin(phase);
    }
    const amp = Math.hypot(re, im) / n;
    if (amp > bestAmp) {
      bestAmp = amp;
      bestFreq = freq;
    }
  }
  return bestFreq;
};

const estimateRespiration = (envelope, sampleRate) => {
  const targetFs = 10; // downsample to ~10 Hz
  const step = Math.max(1, Math.round(sampleRate / targetFs));
  const down = [];
  for (let i = 0; i < envelope.length; i += step) down.push(envelope[i]);
  if (down.length < 16) return null;
  const meanVal = mean(down);
  for (let i = 0; i < down.length; i += 1) down[i] -= meanVal;
  // Autocorrelation-based dominant period for robustness
  let bestLag = 0;
  let bestVal = -Infinity;
  const maxLag = Math.min(down.length - 1, Math.round(targetFs * 12)); // up to ~12 s
  for (let lag = Math.round(targetFs * 2); lag <= maxLag; lag += 1) {
    let acc = 0;
    for (let i = lag; i < down.length; i += 1) acc += down[i] * down[i - lag];
    if (acc > bestVal) {
      bestVal = acc;
      bestLag = lag;
    }
  }
  if (bestLag <= 0) return null;
  const freq = targetFs / bestLag;
  if (freq < 0.1 || freq > 0.5) return null;
  return freq * 60; // breaths per minute
};

const estimateEvents = (envelope, beatPeaks, sampleRate) => {
  const s1Events = [];
  const s2Events = [];
  const systole = [];
  const diastole = [];

  for (let i = 0; i < beatPeaks.length; i += 1) {
    const p = beatPeaks[i];
    const nextP = beatPeaks[i + 1] ?? envelope.length - 1;
    const s1Width = findWidth(envelope, p, sampleRate);
    const s1Start = s1Width.start;
    const s1End = s1Width.end;
    s1Events.push({ peak: p, start: s1Start, end: s1End });

    const s2SearchStart = Math.min(envelope.length - 1, p + Math.round(0.12 * sampleRate));
    const s2SearchEnd = Math.min(envelope.length - 1, p + Math.round(0.6 * sampleRate), nextP - 1);
    let s2Peak = -1;
    let s2PeakVal = 0;
    for (let idx = s2SearchStart + 1; idx < s2SearchEnd; idx += 1) {
      const v = envelope[idx];
      if (v > s2PeakVal && v > envelope[idx - 1] && v >= envelope[idx + 1]) {
        s2PeakVal = v;
        s2Peak = idx;
      }
    }
    if (s2Peak > 0 && s2PeakVal > envelope[p] * 0.25) {
      const s2Width = findWidth(envelope, s2Peak, sampleRate);
      s2Events.push({ peak: s2Peak, start: s2Width.start, end: s2Width.end });
      const sys = Math.max(0, s2Width.start - s1Start);
      if (sys > 0) systole.push(sys);
      const nextS1Start = beatPeaks[i + 1] ? findWidth(envelope, beatPeaks[i + 1], sampleRate).start : null;
      if (nextS1Start && nextS1Start > s2Width.end) {
        diastole.push(nextS1Start - s2Width.end);
      }
    }
  }
  return { s1Events, s2Events, systole, diastole };
};

export const processHeartAudio = (inputSamples, sampleRate) => {
  if (!inputSamples || inputSamples.length === 0) {
    return {
      sampleRate,
      processed: new Float32Array(),
      envelope: new Float32Array(),
      beatPeaks: [],
      metrics: {},
      debug: {},
      stages: [],
    };
  }

  const raw = new Float32Array(inputSamples.length);
  raw.set(inputSamples);

  // Step 1: bandpass filter to heart-sound band.
  const bp = bandpass(raw, sampleRate, 20, 200);
  // Step 2: despike / outlier clamp.
//   const despiked = medianMadClamp(bp, 3.5);
const despiked = bp; 
  // Step 3: smooth a bit to tame high-frequency hiss.
  const smoothed = movingAverage(despiked, Math.round(sampleRate * 0.01));
  // Step 4: normalize.
  const processed = normalize(smoothed);
  // Step 5: envelope extraction.
  const envelope = buildEnvelope(processed, sampleRate);
  // Step 6: beat detection.
  const beatPeaks = findPeaks(envelope, sampleRate);
  // Step 7: S1/S2 & timing estimation.
  const events = estimateEvents(envelope, beatPeaks, sampleRate);

  const peakTimes = beatPeaks.map((idx) => idx / sampleRate);
  const intervals = [];
  for (let i = 1; i < peakTimes.length; i += 1) {
    intervals.push(peakTimes[i] - peakTimes[i - 1]);
  }
  const heartRateBpm = intervals.length ? 60 / (mean(intervals) || 1e-6) : null;

  const ms = (arr) => (arr.length ? mean(arr) * 1000 : null);
  const metrics = {
    beatCount: beatPeaks.length,
    s1DurationMs: ms(events.s1Events.map((e) => (e.end - e.start) / sampleRate)),
    s2DurationMs: ms(events.s2Events.map((e) => (e.end - e.start) / sampleRate)),
    systoleMs: ms(events.systole.map((v) => v / sampleRate)),
    diastoleMs: ms(events.diastole.map((v) => v / sampleRate)),
    heartRateBpm,
    respirationRateBpm: estimateRespiration(envelope, sampleRate),
  };

  return {
    sampleRate,
    processed,
    envelope,
    beatPeaks,
    events,
    metrics,
    debug: {
      threshold: quantile([...envelope].sort((a, b) => a - b), 0.8) * 0.6,
    },
    stages: [
      { label: 'Raw input', data: raw },
      { label: 'Band-pass 20-200 Hz', data: bp },
      { label: 'Despiked (MAD)', data: despiked },
      { label: 'Smoothed (10 ms MA)', data: smoothed },
      { label: 'Normalized (z-score)', data: processed },
      { label: 'Envelope', data: envelope },
    ],
  };
};

export const computeDisplaySpectrum = (samples, sampleRate, bins = 256) => {
  if (!samples || samples.length === 0) return [];
  const n = Math.min(samples.length, bins * 4);
  const step = Math.floor(samples.length / n) || 1;
  const windowed = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i += 1, j += step) {
    windowed[i] = samples[j] * (0.5 - 0.5 * Math.cos((TAU * i) / (n - 1))); // Hann
  }
  const spectrum = [];
  for (let k = 0; k < bins; k += 1) {
    let re = 0;
    let im = 0;
    for (let nIdx = 0; nIdx < n; nIdx += 1) {
      const phase = (TAU * k * nIdx) / n;
      const v = windowed[nIdx];
      re += v * Math.cos(phase);
      im -= v * Math.sin(phase);
    }
    const mag = Math.max(1e-9, Math.hypot(re, im) / n);
    const db = 20 * Math.log10(mag);
    spectrum.push(db);
  }
  return spectrum;
};
