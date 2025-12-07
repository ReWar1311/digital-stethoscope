import PropTypes from 'prop-types'
import './panel.css'

const formatMetric = (value, digits = 1) => {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return Number(value).toFixed(digits)
}

const Metric = ({ label, value, unit }) => (
  <div className="metric">
    <p className="eyebrow">{label}</p>
    <div className="metric__value">
      <span>{formatMetric(value)}</span>
      {unit && <small>{unit}</small>}
    </div>
  </div>
)

Metric.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  unit: PropTypes.string,
}

export function MetricsPanel({ metrics }) {
  const fallback = metrics || {}
  return (
    <div className="card panel">
      <div className="panel__header">
        <div>
          <p className="eyebrow">Derived metrics</p>
          <h3>Cardiac / respiratory timings</h3>
          <p className="subdued">Averages across detected beats. Works best with &gt;10 seconds of clear audio.</p>
        </div>
      </div>
      <div className="metrics-grid">
        <Metric label="Beat per minute" value={fallback.heartRateBpm} unit="bpm" />
        <Metric label="Respiration per minute" value={fallback.respirationRateBpm} unit="rpm" />
        <Metric label="S1 duration" value={fallback.s1DurationMs} unit="ms" />
        <Metric label="S2 duration" value={fallback.s2DurationMs} unit="ms" />
        <Metric label="Systole" value={fallback.systoleMs} unit="ms" />
        <Metric label="Diastole" value={fallback.diastoleMs} unit="ms" />
        <Metric label="Beats detected" value={fallback.beatCount} unit="cycles" />
      </div>
    </div>
  )
}

MetricsPanel.propTypes = {
  metrics: PropTypes.shape({
    heartRateBpm: PropTypes.number,
    respirationRateBpm: PropTypes.number,
    s1DurationMs: PropTypes.number,
    s2DurationMs: PropTypes.number,
    systoleMs: PropTypes.number,
    diastoleMs: PropTypes.number,
    beatCount: PropTypes.number,
  }),
}
