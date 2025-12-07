import { useEffect, useRef, useState } from 'react'
import { Analyser, Recorder, UserMedia, context as toneContext, start as toneStart } from 'tone'
import { computeDisplaySpectrum, processHeartAudio } from '../utils/signalProcessing'

const safeArrayFrom = (typedArray) => Array.from(typedArray || [])

export const useAudioEngine = () => {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [processed, setProcessed] = useState(null)
  const [sampleRate, setSampleRate] = useState(null)
  const [liveSpectrum, setLiveSpectrum] = useState([])
  const [liveWaveform, setLiveWaveform] = useState([])

  const micRef = useRef(null)
  const recorderRef = useRef(null)
  const analyserRef = useRef(null)
  const waveformRef = useRef(null)
  const rafRef = useRef(null)

  const stopAnimation = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
  }

  const tickVisuals = () => {
    if (analyserRef.current && waveformRef.current) {
      setLiveSpectrum(safeArrayFrom(analyserRef.current.getValue()))
      setLiveWaveform(safeArrayFrom(waveformRef.current.getValue()))
    }
    rafRef.current = requestAnimationFrame(tickVisuals)
  }

  const processBuffer = (audioBuffer) => {
    const channelData = audioBuffer.getChannelData(0)
    const samples = new Float32Array(channelData.length)
    samples.set(channelData)
    const result = processHeartAudio(samples, audioBuffer.sampleRate)
    setProcessed(result)
    setAnalysis(result.metrics)
    setSampleRate(audioBuffer.sampleRate)
    // spectrum for display from processed signal
    setLiveSpectrum(computeDisplaySpectrum(result.processed, audioBuffer.sampleRate, 256))
    setLiveWaveform(Array.from(result.stages?.[0]?.data?.slice(0, 4096) || []))
  }

  const startRecording = async () => {
    try {
      setError(null)
      await toneStart()
      await toneContext.rawContext.resume()

      const constraints = {
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      }

      // permission 
      await navigator.mediaDevices.getUserMedia(constraints)

      if (!micRef.current) {
        micRef.current = new UserMedia()
      }

      await micRef.current.open(constraints)

      analyserRef.current = new Analyser('fft', 512)
      waveformRef.current = new Analyser('waveform', 2048)
      recorderRef.current = new Recorder({ channels: 1 })

      micRef.current.connect(analyserRef.current)
      micRef.current.connect(waveformRef.current)
      micRef.current.connect(recorderRef.current)

      recorderRef.current.start()
      setLiveSpectrum([])
      setLiveWaveform([])
      setStatus('recording')
      tickVisuals()
    } catch (err) {
      console.error('startRecording error', err)
      setError(err?.message || 'Microphone access failed')
      setStatus('idle')
    }
  }

  const stopRecording = async () => {
    if (!recorderRef.current) {
      setError('No active recording to stop')
      return null
    }
    try {
      setStatus('processing')
      const recording = await recorderRef.current.stop()
      stopAnimation()
      const arrayBuffer = await recording.arrayBuffer()
      const audioBuffer = await toneContext.rawContext.decodeAudioData(arrayBuffer)
      await micRef.current?.close()
      processBuffer(audioBuffer)
      setStatus('idle')
      return audioBuffer
    } catch (err) {
      console.error('stopRecording error', err)
      setError(err?.message || 'Recording failed')
      setStatus('idle')
      return null
    }
  }

  const loadFile = async (file) => {
    if (!file) return
    try {
      setError(null)
      setStatus('processing')
      const arrayBuffer = await file.arrayBuffer()
      const audioBuffer = await toneContext.rawContext.decodeAudioData(arrayBuffer)
      processBuffer(audioBuffer)
      setStatus('idle')
    } catch (err) {
      console.error('loadFile error', err)
      setError(err?.message || 'File could not be decoded')
      setStatus('idle')
    }
  }

  useEffect(() => {
    return () => {
      stopAnimation()
      recorderRef.current?.stop()
      micRef.current?.close()
    }
  }, [])

  return {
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
  }
}
