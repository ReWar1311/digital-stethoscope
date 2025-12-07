import PropTypes from 'prop-types'
import './panel.css'

export function ControlPanel({ status, onStart, onStop, onFile, lastSampleRate }) {
  const isRecording = status === 'recording'
  const isProcessing = status === 'processing'

  return (
    <div className="card panel">
      <div className="panel__header">
        <div>
          <p className="eyebrow">Acquisition</p>
          <h3>Capture or import signal</h3>
          <p className="subdued">Simple controls. Live AUX mic or WAV/WEBM/OGG file.</p>
        </div>
        <span className={`pill pill--${status}`}>
          {status === 'idle' && 'Idle'}
          {status === 'recording' && 'Recording'}
          {status === 'processing' && 'Processing'}
        </span>
      </div>

      <div className="control-row">
        <button className="primary" onClick={onStart} disabled={isRecording || isProcessing}>
          Start live capture
        </button>
        <button onClick={onStop} disabled={!isRecording}>
          Stop & analyse
        </button>
      </div>

      <label className="file-drop">
        <input type="file" accept="audio/wav,audio/webm,audio/ogg" onChange={(e) => onFile?.(e.target.files?.[0])} />
        <div>
          <strong>Upload recording</strong>
          <p className="subdued">WAV is preferred for best quality. We run the same preprocessing pipeline as live capture.</p>
        </div>
      </label>

      {lastSampleRate && (
        <p className="subdued fine-print">Decoded sample rate: {Math.round(lastSampleRate)} Hz</p>
      )}
    </div>
  )
}

ControlPanel.propTypes = {
  status: PropTypes.string.isRequired,
  onStart: PropTypes.func.isRequired,
  onStop: PropTypes.func.isRequired,
  onFile: PropTypes.func,
  lastSampleRate: PropTypes.number,
}
