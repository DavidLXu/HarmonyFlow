import { useEffect, useMemo, useRef, useState } from 'react'
import * as Tone from 'tone'
import { Chord, Note, Progression } from '@tonaljs/tonal'
import './App.css'

type VoicingMode = 'shell' | 'rootless' | 'drop2' | 'quartal'
type SoundPalette = 'grand' | 'rhodes' | 'pad'
type RhythmPatternId = 'block' | 'arp-up' | 'split' | 'pop-bounce'

type ProgressionPreset = {
  id: string
  name: string
  romanNumerals: string[]
  description: string
  vibe: string
}

type VoicedNote = {
  midi: number
  label: string
  pc: string
  role: 'root' | 'guide' | 'tension'
  hand: 'left' | 'right'
}

const ALL_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

const PRESETS: ProgressionPreset[] = [
  {
    id: '251',
    name: '2-5-1 · Modern',
    romanNumerals: ['ii9', 'V13b9', 'Imaj9'],
    description: 'Classic cadence with altered dominant color.',
    vibe: 'standards',
  },
  {
    id: 'neo',
    name: 'Neo-Soul Loop',
    romanNumerals: ['iv9', 'bVII13', 'Imaj9', 'iii7'],
    description: 'Floating R&B carousel that loves Rhodes.',
    vibe: 'neo-soul',
  },
  {
    id: 'gospel',
    name: 'Gospel Walk-up',
    romanNumerals: ['Imaj9', '#iidim7', 'ii7', 'V7b9', 'Imaj9'],
    description: 'Passing diminished tension into the shout.',
    vibe: 'gospel',
  },
  {
    id: 'fourchords',
    name: 'Pop 4-Chord Loop',
    romanNumerals: ['I', 'V', 'vi', 'IV'],
    description: 'The classic I-V-vi-IV you hear everywhere.',
    vibe: 'pop',
  },
  {
    id: 'poprise',
    name: 'Rise & Resolve',
    romanNumerals: ['vi', 'IV', 'I', 'V'],
    description: 'Starts on vi for instant nostalgia, resolves through V.',
    vibe: 'pop',
  },
  {
    id: 'popwalk',
    name: 'Stepwise Walk',
    romanNumerals: ['I', 'V', 'vi', 'iii', 'IV', 'I'],
    description: 'Smooth motion with only one tension point on iii.',
    vibe: 'pop',
  },
  {
    id: '50sdoowop',
    name: "50's Doo-Wop",
    romanNumerals: ['I', 'vi', 'IV', 'V'],
    description: 'Timeless I-vi-IV-V, perfect for ballads.',
    vibe: 'pop',
  },
  {
    id: 'popplagal',
    name: 'Plagal Pop',
    romanNumerals: ['I', 'V', 'IV', 'I'],
    description: 'IV feels like home — simple and singable.',
    vibe: 'pop',
  },
  {
    id: 'jazzturn',
    name: 'Jazz Turnaround',
    romanNumerals: ['Imaj7', 'vi7', 'ii7', 'V7'],
    description: 'Classic turn for intros, endings, and tags.',
    vibe: 'jazz',
  },
  {
    id: 'jazzminor',
    name: 'Minor ii-V-i',
    romanNumerals: ['ii7b5', 'V7alt', 'im7'],
    description: 'Essential minor cadence with altered V.',
    vibe: 'jazz',
  },
  {
    id: 'blues12',
    name: '12-Bar Blues',
    romanNumerals: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'],
    description: 'Straight 12-bar foundation for blues/gospel feels.',
    vibe: 'blues',
  },
]

const VOICING_MODES: { id: VoicingMode; label: string; hint: string }[] = [
  { id: 'shell', label: 'Shell', hint: 'Root + guide tones for clean comping.' },
  { id: 'rootless', label: 'Rootless', hint: 'Assume a bass player; open the top voices.' },
  { id: 'drop2', label: 'Drop-2', hint: 'Tighter jazz spacing with bite.' },
  { id: 'quartal', label: 'Quartal', hint: 'Stacked fourths for modern sparkle.' },
]

const RHYTHM_PATTERNS: { id: RhythmPatternId; label: string; hint: string }[] = [
  { id: 'block', label: 'Block', hint: 'One hit, let it bloom.' },
  { id: 'arp-up', label: 'Arp Up', hint: '8th-note ascending arpeggio.' },
  { id: 'split', label: 'Split Hands', hint: 'Left hits root/guide, right replies.' },
  { id: 'pop-bounce', label: 'Pop Bounce', hint: '1 & - 2 & - 3 & - 4 push.' },
]

const inflateRomanQuality = (roman: string) => {
  const match = roman.match(/^([b#]*[ivIV]+)(.*)$/)
  if (!match) return roman
  const [, numeralPart, qualityPartRaw] = match
  const qualityPart = qualityPartRaw || ''
  const isMinorDefault = numeralPart === numeralPart.toLowerCase()
  const hasExplicitQuality =
    /^(m|min)/i.test(qualityPart) ||
    qualityPart.includes('dim') ||
    qualityPart.includes('aug') ||
    qualityPart.includes('sus') ||
    qualityPart.includes('maj') ||
    qualityPart.includes('ø') ||
    qualityPart.startsWith('o')

  if (isMinorDefault && !hasExplicitQuality) {
    return `${numeralPart}m${qualityPart}`
  }
  return `${numeralPart}${qualityPart}`
}

const buildProgression = (tonic: string, romans: string[]) => {
  const expanded = romans.map(inflateRomanQuality)
  return Progression.fromRomanNumerals(tonic, expanded)
}

type PianoKey = {
  midi: number
  label: string
  pc: string
  isBlack: boolean
  left: number
}

const WHITE_WIDTH = 28
const BLACK_WIDTH = 18
const PIANO_HEIGHT = 220
const DEFAULT_PATTERN: RhythmPatternId = 'block'

const buildRoleMap = (chordSymbol: string) => {
  const chord = Chord.get(chordSymbol)
  const roleMap: Record<string, VoicedNote['role']> = {}

  chord.notes.forEach((pc, idx) => {
    const interval = chord.intervals[idx] || ''
    const isGuide = interval.startsWith('3') || interval.startsWith('7')
    const role: VoicedNote['role'] = interval.startsWith('1') ? 'root' : isGuide ? 'guide' : 'tension'
    roleMap[Note.pitchClass(pc) || pc] = role
  })

  return roleMap
}

const spreadWithOctave = (pitchClasses: string[], startOctave: number) => {
  const placed: { midi: number; label: string; pc: string }[] = []
  let octave = startOctave
  let prevMidi = -Infinity

  pitchClasses.forEach((pc) => {
    if (!pc) return
    let midi = Note.midi(`${pc}${octave}`)
    if (midi === null) return

    while (midi <= prevMidi) {
      octave += 1
      midi = Note.midi(`${pc}${octave}`) ?? midi
    }

    const label = Note.fromMidi(midi) || `${pc}${octave}`
    placed.push({ midi, label, pc: Note.pitchClass(label) || pc })
    prevMidi = midi
  })

  return placed
}

const voiceChord = (chordSymbol: string, mode: VoicingMode, splitHands: boolean): VoicedNote[] => {
  const chord = Chord.get(chordSymbol)
  if (chord.empty) return []

  const roleMap = buildRoleMap(chordSymbol)
  const tonic = chord.tonic || chordSymbol
  const pcs = chord.notes.length ? chord.notes : [tonic]
  let base: string[] = []

  switch (mode) {
    case 'shell':
      base = [pcs[0], pcs[1], pcs[3] ?? pcs[2]].filter(Boolean) as string[]
      break
    case 'rootless':
      base = [pcs[1] ?? pcs[0], pcs[3] ?? pcs[2], pcs[4] ?? pcs[2], pcs[5]].filter(Boolean) as string[]
      break
    case 'drop2':
      base = [pcs[0], pcs[1], pcs[2], pcs[3] ?? pcs[2], pcs[4]].filter(Boolean).slice(0, 4) as string[]
      break
    case 'quartal':
      base = [
        tonic,
        Note.pitchClass(Note.transpose(tonic, '4P') || ''),
        Note.pitchClass(Note.transpose(tonic, '7m') || ''),
        Note.pitchClass(Note.transpose(tonic, '11P') || ''),
      ].filter(Boolean) as string[]
      break
  }

  const startOctave = mode === 'shell' ? 3 : mode === 'rootless' ? 4 : 4
  const voiced = spreadWithOctave(base, startOctave)

  if (mode === 'drop2' && voiced.length >= 3) {
    const dropIndex = voiced.length - 2
    const droppedMidi = voiced[dropIndex].midi - 12
    voiced[dropIndex] = {
      ...voiced[dropIndex],
      midi: droppedMidi,
      label: Note.fromMidi(droppedMidi) || `${voiced[dropIndex].pc}3`,
    }
    voiced.sort((a, b) => a.midi - b.midi)
  }

  return voiced.map((item, idx) => {
    const role = roleMap[item.pc] || 'tension'
    const hand = splitHands ? (item.midi < 60 || idx < 2 ? 'left' : 'right') : item.midi < 57 ? 'left' : 'right'
    return { ...item, role, hand }
  })
}

type PatternEvent = {
  offset: string
  duration: string
  hand?: 'left' | 'right'
  order?: 'asc' | 'desc' | 'asIs'
  includeRoles?: VoicedNote['role'][]
}

const orderNotes = (notes: VoicedNote[], order: PatternEvent['order']) => {
  if (order === 'asc') return [...notes].sort((a, b) => a.midi - b.midi)
  if (order === 'desc') return [...notes].sort((a, b) => b.midi - a.midi)
  return notes
}

const filterHand = (notes: VoicedNote[], hand?: 'left' | 'right') =>
  hand ? notes.filter((n) => n.hand === hand) : notes

const filterRoles = (notes: VoicedNote[], roles?: VoicedNote['role'][]) =>
  roles && roles.length ? notes.filter((n) => roles.includes(n.role)) : notes

const getPatternEvents = (pattern: RhythmPatternId): PatternEvent[] => {
  switch (pattern) {
    case 'arp-up':
      return [
        { offset: '0:0', duration: '8n', order: 'asc' },
        { offset: '0:1', duration: '8n', order: 'asc' },
        { offset: '0:2', duration: '8n', order: 'asc' },
        { offset: '0:3', duration: '8n', order: 'asc' },
      ]
    case 'split':
      return [
        { offset: '0:0', duration: '4n', hand: 'left', includeRoles: ['root', 'guide'] },
        { offset: '0:2', duration: '4n', hand: 'right', includeRoles: ['guide', 'tension'] },
      ]
    case 'pop-bounce':
      return [
        { offset: '0:0', duration: '8n', hand: 'left', includeRoles: ['root', 'guide'] },
        { offset: '0:1.5', duration: '8n', hand: 'right', includeRoles: ['tension', 'guide'] },
        { offset: '0:2', duration: '8n', hand: 'left', includeRoles: ['root', 'guide'] },
        { offset: '0:2.5', duration: '8n', hand: 'right', includeRoles: ['tension', 'guide'] },
      ]
    case 'block':
    default:
      return [{ offset: '0:0', duration: '1m' }]
  }
}

const playPattern = (voiced: VoicedNote[], pattern: RhythmPatternId, synth: Tone.PolySynth | Tone.Sampler, startTime?: number) => {
  const events = getPatternEvents(pattern)
  events.forEach((evt) => {
    const pool = filterRoles(filterHand(voiced, evt.hand), evt.includeRoles)
    const notes = orderNotes(pool, evt.order).map((n) => n.label)
    if (!notes.length) return
    const time = startTime !== undefined ? startTime + Tone.Time(evt.offset).toSeconds() : undefined
    synth.triggerAttackRelease(notes, evt.duration, time)
  })
}

const buildSynth = async (sound: SoundPalette) => {
  if (sound === 'rhodes') {
    return new Tone.PolySynth(Tone.AMSynth).toDestination()
  }
  if (sound === 'pad') {
    return new Tone.PolySynth(Tone.FMSynth, {
      envelope: { attack: 0.2, release: 1.6 },
      modulationIndex: 6,
    }).toDestination()
  }
  const sampler = new Tone.Sampler({
    release: 1.4,
    attack: 0.003,
    curve: 'linear',
    baseUrl: '/samples/',
    urls: {
      A1: 'A1.mp3',
      C2: 'C2.mp3',
      'D#2': 'Ds2.mp3',
      'F#2': 'Fs2.mp3',
      A2: 'A2.mp3',
      C3: 'C3.mp3',
      'D#3': 'Ds3.mp3',
      'F#3': 'Fs3.mp3',
      A3: 'A3.mp3',
      C4: 'C4.mp3',
      'D#4': 'Ds4.mp3',
      'F#4': 'Fs4.mp3',
      A4: 'A4.mp3',
      C5: 'C5.mp3',
      'D#5': 'Ds5.mp3',
      'F#5': 'Fs5.mp3',
      A5: 'A5.mp3',
    },
  }).toDestination()
  await Tone.loaded()
  return sampler
}

const PianoKeyboard = ({
  activeNotes,
  onHover,
}: {
  activeNotes: VoicedNote[]
  onHover: (note: VoicedNote | null) => void
}) => {
  const keys = useMemo(() => {
    const list: PianoKey[] = []
    let whiteX = 0

    for (let midi = 21; midi <= 108; midi += 1) {
      const label = Note.fromMidi(midi) || ''
      const pc = Note.pitchClass(label) || ''
      const isBlack = label.includes('#') || label.includes('b')

      if (isBlack) {
        const left = whiteX - BLACK_WIDTH / 2
        list.push({ midi, label, pc, isBlack, left })
      } else {
        const left = whiteX
        list.push({ midi, label, pc, isBlack, left })
        whiteX += WHITE_WIDTH
      }
    }
    return list
  }, [])

  const containerRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(1)

  const whiteKeys = keys.filter((k) => !k.isBlack)
  const blackKeys = keys.filter((k) => k.isBlack)
  const activeByMidi = useMemo(() => {
    const map = new Map<number, VoicedNote>()
    activeNotes.forEach((note) => map.set(note.midi, note))
    return map
  }, [activeNotes])

  const boardWidth = whiteKeys.length * WHITE_WIDTH

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const computeScale = () => {
      const available = el.clientWidth - 8
      const next = Math.min(1, available / boardWidth)
      setScale(next > 0 ? next : 1)
    }

    computeScale()
    const ro = new ResizeObserver(computeScale)
    ro.observe(el)
    return () => {
      ro.disconnect()
    }
  }, [boardWidth])

  return (
    <div className="keyboard-shell" ref={containerRef}>
      <div className="piano-scaler" style={{ height: PIANO_HEIGHT * scale }}>
        <div
          className="piano"
          style={{
            width: boardWidth,
            height: PIANO_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
        {whiteKeys.map((key) => {
          const active = activeByMidi.get(key.midi)
          const classes = ['key', 'white', active ? 'active' : '', active ? `role-${active.role}` : '', active ? `hand-${active.hand}` : '']
            .filter(Boolean)
            .join(' ')
          return (
            <div
              key={key.midi}
              className={classes}
              style={{ left: key.left, width: WHITE_WIDTH }}
              onMouseEnter={() => onHover(active || null)}
              onMouseLeave={() => onHover(null)}
            >
              {active ? <span className="note-label">{active.label}</span> : null}
            </div>
          )
        })}
        {blackKeys.map((key) => {
          const active = activeByMidi.get(key.midi)
          const classes = ['key', 'black', active ? 'active' : '', active ? `role-${active.role}` : '', active ? `hand-${active.hand}` : '']
            .filter(Boolean)
            .join(' ')
          return (
            <div
              key={key.midi}
              className={classes}
              style={{ left: key.left, width: BLACK_WIDTH }}
              onMouseEnter={() => onHover(active || null)}
              onMouseLeave={() => onHover(null)}
            >
              {active ? <span className="note-label">{active.label}</span> : null}
            </div>
          )
        })}
        </div>
      </div>
    </div>
  )
}

function App() {
  const [currentKey, setCurrentKey] = useState<string>('C')
  const [presetId, setPresetId] = useState<string>('251')
  const [voicingMode, setVoicingMode] = useState<VoicingMode>('shell')
  const [bpm, setBpm] = useState<number>(78)
  const [sound, setSound] = useState<SoundPalette>('grand')
  const [splitHands, setSplitHands] = useState<boolean>(true)
  const [rhythmPattern, setRhythmPattern] = useState<RhythmPatternId>(DEFAULT_PATTERN)
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [currentChordIndex, setCurrentChordIndex] = useState<number>(0)
  const [activeNotes, setActiveNotes] = useState<VoicedNote[]>([])
  const [hoveredNote, setHoveredNote] = useState<VoicedNote | null>(null)

  const preset = PRESETS.find((p) => p.id === presetId) || PRESETS[0]
  const progressionChords = useMemo(() => buildProgression(currentKey, preset.romanNumerals), [currentKey, preset])

  const synthRef = useRef<Tone.PolySynth | Tone.Sampler | null>(null)
  const [soundLoading, setSoundLoading] = useState<boolean>(false)

  useEffect(() => {
    let cancelled = false
    setSoundLoading(true)

    buildSynth(sound).then((node) => {
      if (cancelled) {
        node.dispose()
        return
      }
      synthRef.current?.dispose()
      synthRef.current = node
      setSoundLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [sound])

  useEffect(() => {
    Tone.Transport.bpm.value = bpm
  }, [bpm])

  useEffect(() => {
    if (!progressionChords.length) return
    setCurrentChordIndex(0)
    setActiveNotes(voiceChord(progressionChords[0], voicingMode, splitHands))
  }, [progressionChords, voicingMode, splitHands])

  useEffect(() => {
    if (!isPlaying) {
      Tone.Transport.stop()
      Tone.Transport.cancel()
      return
    }
    let step = 0
    const loopId = Tone.Transport.scheduleRepeat(async () => {
      const chordSymbol = progressionChords[step % progressionChords.length]
      const voiced = voiceChord(chordSymbol, voicingMode, splitHands)
      setActiveNotes(voiced)
      setCurrentChordIndex(step % progressionChords.length)
      if (Tone.context.state !== 'running') {
        await Tone.start()
      }
      if (synthRef.current) {
        playPattern(voiced, rhythmPattern, synthRef.current, Tone.now())
      }
      step += 1
    }, '1m')
    Tone.Transport.start()
    return () => {
      Tone.Transport.stop()
      Tone.Transport.cancel(loopId)
    }
  }, [isPlaying, progressionChords, voicingMode, splitHands, rhythmPattern])

  const triggerChord = async (index: number, modeOverride?: VoicingMode) => {
    const chordSymbol = progressionChords[index]
    const activeMode = modeOverride || voicingMode
    const voiced = voiceChord(chordSymbol, activeMode, splitHands)
    setCurrentChordIndex(index)
    setActiveNotes(voiced)

    if (Tone.context.state !== 'running') {
      await Tone.start()
    }
    if (synthRef.current) {
      playPattern(voiced, rhythmPattern, synthRef.current, Tone.now() + 0.05)
    }
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="hero-copy">
          <p className="eyebrow">HarmonyFlow · 和声流</p>
          <h1>Voicing color you can see, transpose, and play instantly.</h1>
          <p className="lede">
            Designed for Neo-Soul / Gospel keyboardists who think in Roman numerals. Flip voicing modes, follow the glowing chord blocks, and hear the tension bloom.
          </p>
          <div className="hero-tags">
            <span>Instant Transpose</span>
            <span>Voicing Engine</span>
            <span>Interactive Keys</span>
          </div>
        </div>
        <div className="hero-badge">
          <span>Play-ready</span>
          <strong>{currentKey}</strong>
        </div>
      </header>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Global Controls</p>
            <h3>Set your stage</h3>
          </div>
          <button className="ghost" onClick={() => setIsPlaying((prev) => !prev)} disabled={soundLoading}>
            {soundLoading ? 'Loading piano...' : isPlaying ? 'Stop Loop' : 'Play Progression'}
          </button>
        </div>
        <div className="control-grid">
          <div className="control">
            <label>Key / Scale</label>
            <select value={currentKey} onChange={(e) => setCurrentKey(e.target.value)}>
              {ALL_KEYS.map((key) => (
                <option key={key} value={key}>
                  {key} Major
                </option>
              ))}
            </select>
          </div>
          <div className="control">
            <label>BPM / Metronome</label>
            <div className="slider-row">
              <input type="range" min={54} max={120} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
              <span>{bpm} bpm</span>
            </div>
          </div>
          <div className="control">
            <label>Sound</label>
            <div className="pill-row">
              {(['grand', 'rhodes', 'pad'] as SoundPalette[]).map((s) => (
                <button key={s} className={sound === s ? 'pill active' : 'pill'} onClick={() => setSound(s)}>
                  {s === 'grand' ? 'Grand Piano' : s === 'rhodes' ? 'Rhodes' : 'Galaxy Pad'}
                </button>
              ))}
            </div>
            {soundLoading ? <p className="microcopy">Loading sampled piano...</p> : null}
          </div>
          <div className="control">
            <label>Hands view</label>
            <label className="toggle">
              <input type="checkbox" checked={splitHands} onChange={(e) => setSplitHands(e.target.checked)} />
              <span>Separate left / right</span>
            </label>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Chord Blocks</p>
            <h3>Progression stream</h3>
          </div>
          <button className="ghost" onClick={() => triggerChord(currentChordIndex)}>
            Re-voice current
          </button>
        </div>
        <div className="chord-stream">
          {progressionChords.map((chordSymbol, idx) => (
            <button
              key={chordSymbol + idx}
              className={idx === currentChordIndex ? 'chord-card active' : 'chord-card'}
              onClick={() => triggerChord(idx)}
            >
              <span className="roman">{preset.romanNumerals[idx]}</span>
              <span className="chord">{chordSymbol}</span>
              <small>{VOICING_MODES.find((m) => m.id === voicingMode)?.label} voicing</small>
            </button>
          ))}
        </div>
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button key={p.id} className={p.id === presetId ? 'preset-card active' : 'preset-card'} onClick={() => setPresetId(p.id)}>
              <div className="preset-top">
                <span className="pill vibe">{p.vibe}</span>
                <span className="preset-name">{p.name}</span>
              </div>
              <p className="preset-desc">{p.description}</p>
              <div className="preset-romans">
                {p.romanNumerals.map((r) => (
                  <span key={r}>{r}</span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Voicing Engine</p>
            <h3>Choose your density</h3>
          </div>
          <p className="microcopy">Click to audition each voicing on the selected chord.</p>
        </div>
        <div className="voicing-modes">
          {VOICING_MODES.map((mode) => (
            <button
              key={mode.id}
              className={mode.id === voicingMode ? 'voicing-pill active' : 'voicing-pill'}
              onClick={() => {
                setVoicingMode(mode.id)
                triggerChord(currentChordIndex, mode.id)
              }}
            >
              <span className="pill-label">{mode.label}</span>
              <small>{mode.hint}</small>
            </button>
          ))}
        </div>
        <div className="rhythm-modes">
          <p className="microcopy">Rhythm pattern</p>
          <div className="pill-row">
            {RHYTHM_PATTERNS.map((pat) => (
              <button
                key={pat.id}
                className={rhythmPattern === pat.id ? 'pill active' : 'pill'}
                onClick={() => {
                  setRhythmPattern(pat.id)
                  triggerChord(currentChordIndex)
                }}
              >
                <span className="pill-label">{pat.label}</span>
                <small>{pat.hint}</small>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel keyboard-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Interactive Keyboard</p>
            <h3>Color-coded voicing map</h3>
          </div>
          <div className="legend">
            <span className="legend-chip root">Root</span>
            <span className="legend-chip guide">3rd / 7th</span>
            <span className="legend-chip tension">9 / 11 / 13</span>
            <span className="legend-chip hand">Left / Right</span>
          </div>
        </div>
        <PianoKeyboard activeNotes={activeNotes} onHover={(note) => setHoveredNote(note)} />
        <div className="xray">
          {hoveredNote ? (
            <>
              <div className="xray-note">{hoveredNote.label}</div>
              <div className="xray-role">
                {hoveredNote.role === 'root' ? 'Root' : hoveredNote.role === 'guide' ? 'Guide tone (3rd / 7th)' : 'Extension / color'}
              </div>
              <div className="xray-context">
                In <strong>{progressionChords[currentChordIndex]}</strong> · {preset.romanNumerals[currentChordIndex]}
              </div>
            </>
          ) : (
            <p>Hover a glowing key to see its function inside {progressionChords[currentChordIndex]}.</p>
          )}
        </div>
      </section>
    </div>
  )
}

export default App
