import { create } from 'zustand'

export type SoundCue =
  | 'paper'
  | 'stamp'
  | 'decree'
  | 'audit'
  | 'drum'
  | 'coin'
  | 'bell'
  | 'triumph'

const AUDIO_PREFS_KEY = 'chongzhen_sim_audio_prefs_v1'

interface AudioPrefs {
  muted: boolean
  ambientEnabled: boolean
  volume: number // 0.0 - 1.0
}

function loadAudioPrefs(): AudioPrefs {
  if (typeof window === 'undefined') {
    return { muted: false, ambientEnabled: true, volume: 0.65 }
  }
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY)
    if (!raw) return { muted: false, ambientEnabled: true, volume: 0.65 }
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>
    return {
      muted: Boolean(parsed.muted),
      ambientEnabled: parsed.ambientEnabled !== false,
      volume:
        typeof parsed.volume === 'number' && !Number.isNaN(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : 0.65,
    }
  } catch {
    return { muted: false, ambientEnabled: true, volume: 0.65 }
  }
}

function saveAudioPrefs(prefs: AudioPrefs): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // ignore quota errors
  }
}

interface AudioStore extends AudioPrefs {
  toggleMute: () => void
  toggleAmbient: () => void
  setVolume: (v: number) => void
}

export const useAudioStore = create<AudioStore>((set, get) => ({
  ...loadAudioPrefs(),
  toggleMute: () => {
    const next = { ...get(), muted: !get().muted }
    saveAudioPrefs({ muted: next.muted, ambientEnabled: next.ambientEnabled, volume: next.volume })
    set({ muted: next.muted })
    soundEngine.syncAmbientGain()
  },
  toggleAmbient: () => {
    const next = { ...get(), ambientEnabled: !get().ambientEnabled }
    saveAudioPrefs({ muted: next.muted, ambientEnabled: next.ambientEnabled, volume: next.volume })
    set({ ambientEnabled: next.ambientEnabled })
    soundEngine.syncAmbientGain()
  },
  setVolume: (v: number) => {
    const clamped = Math.max(0, Math.min(1, v))
    const cur = get()
    saveAudioPrefs({ muted: cur.muted, ambientEnabled: cur.ambientEnabled, volume: clamped })
    set({ volume: clamped })
    soundEngine.syncAmbientGain()
  },
}))

class ImperialSoundEngine {
  private ctx: AudioContext | null = null
  private noiseBuffer: AudioBuffer | null = null
  private ambientSource: AudioBufferSourceNode | null = null
  private ambientFilter: BiquadFilterNode | null = null
  private ambientGain: GainNode | null = null
  private ambientDesired = false
  private ambientSeverity = 2

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx()
      } catch {
        return null
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer
    }
    const durationSec = 2.0
    const length = Math.floor(ctx.sampleRate * durationSec)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let lastOut = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      // Gentle pink/brown warmth so paper & wind feel organic rather than harsh static
      lastOut = (lastOut + 0.04 * white) / 1.04
      data[i] = lastOut * 2.8 + white * 0.16
    }
    this.noiseBuffer = buffer
    return buffer
  }

  public syncAmbient(active: boolean, climateSeverity: number): void {
    this.ambientDesired = active
    this.ambientSeverity = climateSeverity
    this.syncAmbientGain()
  }

  public syncAmbientGain(): void {
    const prefs = useAudioStore.getState()
    const shouldPlay = this.ambientDesired && !prefs.muted && prefs.ambientEnabled && prefs.volume > 0.01

    if (!shouldPlay) {
      if (this.ambientGain && this.ctx) {
        const now = this.ctx.currentTime
        this.ambientGain.gain.cancelScheduledValues(now)
        this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.25)
      }
      return
    }

    if (!this.ctx || this.ctx.state !== 'running') {
      // Wait for first user gesture before starting ambient oscillator/buffer
      return
    }

    if (!this.ambientSource) {
      const src = this.ctx.createBufferSource()
      src.buffer = this.getNoiseBuffer(this.ctx)
      src.loop = true

      const filter = this.ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = 280
      filter.Q.value = 1.6

      const gain = this.ctx.createGain()
      gain.gain.value = 0.0001

      src.connect(filter)
      filter.connect(gain)
      gain.connect(this.ctx.destination)
      src.start()

      this.ambientSource = src
      this.ambientFilter = filter
      this.ambientGain = gain
    }

    if (this.ambientGain && this.ambientFilter) {
      const now = this.ctx.currentTime
      const severityFactor = Math.max(0.45, Math.min(1.4, this.ambientSeverity / 3.5))
      const targetGain = 0.035 * prefs.volume * severityFactor
      this.ambientFilter.frequency.setTargetAtTime(220 + this.ambientSeverity * 52, now, 0.8)
      this.ambientGain.gain.cancelScheduledValues(now)
      this.ambientGain.gain.setTargetAtTime(targetGain, now, 0.4)
    }
  }

  public play(cue: SoundCue): void {
    const prefs = useAudioStore.getState()
    if (prefs.muted || prefs.volume <= 0.01) return

    const ctx = this.ensureContext()
    if (!ctx) return

    // Also wake ambient wind subtly once user interacts
    if (this.ambientDesired && prefs.ambientEnabled && ctx.state === 'running') {
      this.syncAmbientGain()
    }

    const now = ctx.currentTime
    const vol = prefs.volume

    switch (cue) {
      case 'paper':
        this.synthPaperTurn(ctx, now, vol)
        break
      case 'stamp':
        this.synthImperialStamp(ctx, now, vol)
        break
      case 'decree':
        this.synthDecreeChime(ctx, now, vol)
        break
      case 'audit':
        this.synthSecretAudit(ctx, now, vol)
        break
      case 'drum':
        this.synthWarDrum(ctx, now, vol)
        break
      case 'coin':
        this.synthCoinClink(ctx, now, vol)
        break
      case 'bell':
        this.synthBellToll(ctx, now, vol)
        break
      case 'triumph':
        this.synthTriumphFanfare(ctx, now, vol)
        break
    }
  }

  private synthPaperTurn(ctx: AudioContext, now: number, vol: number): void {
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1400, now)
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.11)
    filter.Q.value = 1.1

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)

    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(now, Math.random() * 0.8, 0.16)
  }

  private synthImperialStamp(ctx: AudioContext, now: number, vol: number): void {
    // Low weighted jade-seal thud
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(145, now)
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.32 * vol, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.24)

    // Crisp lacquer-desk impact transient
    const noise = ctx.createBufferSource()
    noise.buffer = this.getNoiseBuffer(ctx)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 700
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.14 * vol, now)
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06)

    noise.connect(hp)
    hp.connect(nGain)
    nGain.connect(ctx.destination)
    noise.start(now, 0.1, 0.08)
  }

  private synthDecreeChime(ctx: AudioContext, now: number, vol: number): void {
    // Pentatonic bronze-jade chime (D5 + A5 overtone)
    const freqs = [587.33, 880.0]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      osc.type = idx === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.045)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now + idx * 0.045)
      gain.gain.linearRampToValueAtTime((idx === 0 ? 0.13 : 0.07) * vol, now + idx * 0.045 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.045 + 0.55)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.045)
      osc.stop(now + idx * 0.045 + 0.6)
    })
  }

  private synthSecretAudit(ctx: AudioContext, now: number, vol: number): void {
    // Low brooding guqin minor pluck (D3 -> Eb3 tension slide)
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(146.83, now)
    osc.frequency.exponentialRampToValueAtTime(138.59, now + 0.38)

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(520, now)
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.45)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.16 * vol, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55)

    osc.connect(lp)
    lp.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.58)
  }

  private synthWarDrum(ctx: AudioContext, now: number, vol: number): void {
    // Double Ming frontier battle drum strike
    ;[0, 0.17].forEach((offset, idx) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(idx === 0 ? 112 : 96, now + offset)
      osc.frequency.exponentialRampToValueAtTime(42, now + offset + 0.28)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now + offset)
      gain.gain.linearRampToValueAtTime((idx === 0 ? 0.26 : 0.34) * vol, now + offset + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.36)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + offset)
      osc.stop(now + offset + 0.38)
    })
  }

  private synthCoinClink(ctx: AudioContext, now: number, vol: number): void {
    const freqs = [1567.98, 2093.0, 2637.02]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.04)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now + idx * 0.04)
      gain.gain.linearRampToValueAtTime(0.065 * vol, now + idx * 0.04 + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.04 + 0.22)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.04)
      osc.stop(now + idx * 0.04 + 0.25)
    })
  }

  private synthBellToll(ctx: AudioContext, now: number, vol: number): void {
    // Haunting Jingshan bronze temple bell with inharmonic partials
    const partials = [
      { freq: 196.0, amp: 0.22, decay: 2.2 },
      { freq: 392.4, amp: 0.11, decay: 1.7 },
      { freq: 586.5, amp: 0.06, decay: 1.2 },
      { freq: 814.0, amp: 0.035, decay: 0.8 },
    ]
    for (const p of partials) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(p.freq, now)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(p.amp * vol, now + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0005, now + p.decay)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + p.decay + 0.05)
    }
  }

  private synthTriumphFanfare(ctx: AudioContext, now: number, vol: number): void {
    // Solemn rising Chinese pentatonic triad: D4 -> F#4 -> A4 -> D5
    const notes = [293.66, 369.99, 440.0, 587.33]
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.095
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, t)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.linearRampToValueAtTime(0.11 * vol, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.9)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.95)
    })
  }
}

export const soundEngine = new ImperialSoundEngine()
