import './App.css'
import { ControlPanel } from './components/ControlPanel'
import { MetricsPanel } from './components/MetricsPanel'
import { Visualizer } from './components/Visualizer'
import { useAudioEngine } from './hooks/useAudioEngine'

function App() {
  const {
    status,
    error,
    analysis,
    processed,
    sampleRate,
    liveSpectrum,
    liveWaveform,
    startRecording,
    stopRecording,
    loadFile,
  } = useAudioEngine()

  const stages = processed?.stages?.length
    ? processed.stages
    : [{ label: 'Live (unprocessed preview)', data: liveWaveform }]
  const spectrum = liveSpectrum
  const currentSampleRate = processed?.sampleRate || sampleRate || 0

  const handleExportReport = () => {
    if (!processed) return
    const report = {
      generatedAt: new Date().toISOString(),
      sampleRate: processed.sampleRate,
      metrics: processed.metrics,
      beatPeaks: processed.beatPeaks,
      events: processed.events,
      notes:
        'Pipeline: band-pass 20-200 Hz -> MAD despike -> 10 ms smooth -> z-norm -> envelope -> peak detect -> S1/S2 timing -> metrics.',
      stages: processed.stages?.map((s) => ({
        label: s.label,
        length: s.data?.length || 0,
        first200: s.data ? Array.from(s.data.slice(0, 200)) : [],
      })),
    }

    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `steth-report-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <h1>Digital stethoscope</h1>
          <p className="subdued">
            {'Pipeline: band-pass 20-200 Hz -> MAD despike -> 10 ms smooth -> z-norm -> envelope -> peak detect -> S1/S2 timing -> metrics.'}
          </p>
        </div>
      </header>

      <main className="grid">
        <ControlPanel status={status} onStart={startRecording} onStop={stopRecording} onFile={loadFile} lastSampleRate={sampleRate} />
        <MetricsPanel metrics={analysis} />
      </main>

      <div className="card panel" style={{ marginBottom: '10px' }}>
        <div className="panel__header">
          <div>
            <p className="eyebrow">Report</p>
            <p className="subdued">Export JSON with metrics, events, and first 200 samples per stage.</p>
          </div>
        </div>
        <button onClick={handleExportReport} disabled={!processed} className="primary">
          Export detailed report
        </button>
      </div>

      <Visualizer stages={stages} spectrum={spectrum} sampleRate={currentSampleRate} />
        {error && <p className="error">{error}</p>}
    </div>
  )
}

export default App
