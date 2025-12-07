import { useEffect, useMemo, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import './panel.css'

const formatValues = (data = []) => data.slice(0, 20).map((v) => Number(v).toFixed(4)).join(', ')

const chooseTick = (durationSec) => {
  if (durationSec <= 1) return 0.1
  if (durationSec <= 3) return 0.2
  if (durationSec <= 8) return 0.5
  if (durationSec <= 15) return 1
  return 2
}

const downsampleMinMax = (data, bins = 900) => {
  if (!data?.length) return []
  const n = data.length
  const step = Math.max(1, Math.floor(n / bins))
  const out = []
  for (let i = 0; i < n; i += step) {
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY
    for (let j = i; j < Math.min(n, i + step); j += 1) {
      const v = data[j]
      if (v < min) min = v
      if (v > max) max = v
    }
    out.push({ min, max })
  }
  return out
}

const drawWaveform = (canvas, data, sampleRate, pxPerSec) => {
  if (!canvas || !data?.length || !sampleRate) return
  const ctx = canvas.getContext('2d')
  const { width, height } = canvas
  ctx.clearRect(0, 0, width, height)

  ctx.strokeStyle = '#d1d5db'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, height / 2)
  ctx.lineTo(width, height / 2)
  ctx.stroke()
  const mid = height / 2
  const durationSec = data.length / sampleRate
  const bins = Math.max(200, Math.min(width, Math.floor(durationSec * pxPerSec)))
  const mm = downsampleMinMax(data, bins)
  const pxPerBin = width / mm.length
  ctx.fillStyle = '#0b62a9'
  for (let i = 0; i < mm.length; i += 1) {
    const { min, max } = mm[i]
    const y1 = mid - max * (height / 2.4)
    const y2 = mid - min * (height / 2.4)
    ctx.fillRect(i * pxPerBin, Math.min(y1, y2), pxPerBin, Math.abs(y2 - y1) || 1)
  }

  // time axis with ticks
  const tick = chooseTick(durationSec)
  const pxPerSecAxis = width / durationSec
  ctx.strokeStyle = '#9ca3af'
  ctx.fillStyle = '#6b7280'
  ctx.lineWidth = 1
  ctx.beginPath()
  const axisY = height - 14
  ctx.moveTo(0, axisY)
  ctx.lineTo(width, axisY)
  ctx.stroke()

  for (let t = 0; t <= durationSec + 1e-6; t += tick) {
    const x = t * pxPerSecAxis
    ctx.beginPath()
    ctx.moveTo(x, axisY)
    ctx.lineTo(x, axisY + 6)
    ctx.stroke()
    ctx.font = '10px Inter, sans-serif'
    ctx.fillText(t.toFixed(1) + 's', x + 2, axisY + 14)
  }
}

const drawSpectrum = (canvas, data) => {
  if (!canvas || !data?.length) return
  const ctx = canvas.getContext('2d')
  const { width, height } = canvas
  ctx.clearRect(0, 0, width, height)
  const maxDb = -10
  const minDb = -120
  const binWidth = width / data.length
  ctx.fillStyle = '#6c757d'
  for (let i = 0; i < data.length; i += 1) {
    const db = Math.max(minDb, Math.min(maxDb, data[i]))
    const norm = (db - minDb) / (maxDb - minDb)
    const h = norm * height
    ctx.fillRect(i * binWidth, height - h, binWidth, h)
  }
}

const drawOverview = (canvas, minMaxData, durationSec) => {
  if (!canvas || !minMaxData?.length || durationSec <= 0) return
  const ctx = canvas.getContext('2d')
  const { width, height } = canvas
  ctx.clearRect(0, 0, width, height)

  ctx.fillStyle = '#dbe2e8'
  const bins = minMaxData.length
  const pxPerBin = width / bins
  for (let i = 0; i < bins; i += 1) {
    const { min, max } = minMaxData[i]
    const y1 = height / 2 - max * (height / 2.4)
    const y2 = height / 2 - min * (height / 2.4)
    ctx.fillRect(i * pxPerBin, Math.min(y1, y2), pxPerBin, Math.abs(y2 - y1) || 1)
  }
}

const WaveCard = ({ label, data, sampleRate, pxPerSec, durationSec }) => {
  const ref = useRef(null)
  const arr = useMemo(() => (data ? Array.from(data) : []), [data])
  const overviewRef = useRef(null)
  const overviewData = useMemo(() => downsampleMinMax(arr, 900), [arr])
  const canvasWidth = Math.max(900, Math.min(20000, Math.round(durationSec * pxPerSec)))
  const viewportWidth = 900

  useEffect(() => drawWaveform(ref.current, arr, sampleRate, pxPerSec), [arr, sampleRate, pxPerSec])
  useEffect(() => drawOverview(overviewRef.current, overviewData, durationSec), [overviewData, durationSec])

  return (
    <div className="card panel">
      <div className="panel__header">
        <div>
          <p className="eyebrow">{label}</p>
          <p className="subdued fine-print">Samples: {arr.length}{sampleRate ? ` · Duration: ${durationSec.toFixed(2)}s · Fs=${sampleRate} Hz` : ''}</p>
        </div>
      </div>
      <div className="viz-scroll" style={{ width: viewportWidth }}>
        <canvas ref={ref} width={canvasWidth} height={150} className="viz-canvas" />
      </div>
      <div className="viz-overview">
        <canvas ref={overviewRef} width={900} height={70} className="viz-canvas" />
      </div>
      <p className="subdued fine-print">First 20 values: {formatValues(arr)}</p>
    </div>
  )
}

WaveCard.propTypes = {
  label: PropTypes.string.isRequired,
  data: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
  sampleRate: PropTypes.number,
  pxPerSec: PropTypes.number.isRequired,
  durationSec: PropTypes.number.isRequired,
}

export function Visualizer({ stages = [], spectrum, sampleRate }) {
  const specRef = useRef(null)
  const [zoom, setZoom] = useState(1)
  const pxPerSec = 80 * zoom
  const durationSec = useMemo(() => {
    const longest = stages.reduce((m, s) => Math.max(m, s.data?.length || 0), 0)
    return sampleRate ? longest / sampleRate : 0
  }, [stages, sampleRate])

  const rafRef = useRef(null)
  const pendingZoom = useRef(zoom)

  const handleZoomChange = (value) => {
    pendingZoom.current = value
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      setZoom(pendingZoom.current)
      rafRef.current = null
    })
  }

  useEffect(() => drawSpectrum(specRef.current, spectrum), [spectrum])

  return (
    <div className="visual-grid">
      <div className="card panel">
        <div className="panel__header">
          <div>
            <p className="eyebrow">Timeline zoom</p>
            <p className="subdued">Adjust horizontal scale (seconds in view ≈ 5/zoom)</p>
          </div>
        </div>
        <input
          type="range"
          min="0.5"
          max="3"
          step="0.1"
          value={zoom}
          onChange={(e) => handleZoomChange(Number(e.target.value))}
        />
        <p className="subdued fine-print">Horizontal zoom: {zoom.toFixed(1)}×</p>
      </div>

      {stages.map((stage) => (
        <WaveCard
          key={stage.label}
          label={stage.label}
          data={stage.data ? stage.data.slice(0) : []}
          sampleRate={sampleRate}
          pxPerSec={pxPerSec}
          durationSec={durationSec}
        />
      ))}

      <div className="card panel">
        <div className="panel__header">
          <div>
            <p className="eyebrow">Spectrum</p>
            <p className="subdued">FFT of processed signal (dB)</p>
          </div>
        </div>
        <div className="viz-scroll">
          <canvas ref={specRef} width={800} height={160} className="viz-canvas" />
        </div>
      </div>
    </div>
  )
}

Visualizer.propTypes = {
  stages: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string.isRequired,
      data: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
    }),
  ),
  spectrum: PropTypes.arrayOf(PropTypes.number),
  sampleRate: PropTypes.number,
}
