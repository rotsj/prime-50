import { packSession } from './packs/client'
import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Pause, Play, SkipForward, Volume2, VolumeX, X, Zap } from 'lucide-react'
import { createSession, tick, togglePause, skip, type Plan } from './workout'
import { finish, type Entry } from './progress'
import { clock, lookup, Modal, type PageProps } from './ui'
import { StudioView } from './StudioView'

let audio: AudioContext | undefined
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    void audio.resume().catch(() => {})
  } catch {
    /* visual countdown is always available */
  }
}
function beep(go: boolean) {
  if (!audio || audio.state !== 'running') return
  const tone = audio.createOscillator(),
    gain = audio.createGain()
  const { sound } = packSession.read().pack
  tone.frequency.value = go ? sound.goHz : sound.tickHz
  const t = audio.currentTime
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.exponentialRampToValueAtTime(0.14, t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.001, t + (go ? 0.35 : 0.14))
  tone.connect(gain).connect(audio.destination)
  tone.start()
  tone.stop(t + 0.36)
}

function useScreenAwake(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return
    let current: WakeLockSentinel | undefined
    let pending = 0
    const release = () => {
      pending++
      void current?.release().catch(() => {})
      current = undefined
    }
    async function sync() {
      release()
      if (document.hidden) return
      const request = pending
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (pending !== request) await lock.release()
        else current = lock
      } catch {
        /* the device may be in power saving mode */
      }
    }
    void sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      release()
    }
  }, [active])
}

export function Player({
  settings,
  update,
  plan,
  exit,
  record,
}: PageProps & { plan: Plan; exit: () => void; record: (e: Entry) => void }) {
  const [s, set] = useState(() => createSession(plan))
  const [confirm, setConfirm] = useState(false)
  const recorded = useRef(false)
  const done = s.phase === 'done'
  const rest = s.phase === 'rest'
  const move = lookup[rest ? s.nextId! : s.id]
  const entry = finish(s)
  useScreenAwake(!done)
  useEffect(() => {
    if (s.paused || done) return
    const id = setInterval(() => set((old) => tick(old)), 80)
    const hidden = () => {
      if (document.hidden) set((old) => (old.paused ? old : togglePause(old)))
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [s.paused, done])
  useEffect(() => {
    if (done && entry && !recorded.current) {
      recorded.current = true
      record(entry)
    }
  }, [done, record, entry])
  const prior = useRef(s)
  useEffect(() => {
    const old = prior.current
    if (settings.sound && !s.paused && !old.paused) {
      if (old.phase !== s.phase || old.index !== s.index) beep(s.phase === 'work' || done)
      else if (s.remaining !== old.remaining && s.remaining <= 3) beep(false)
    }
    prior.current = s
  }, [s, settings.sound, done])
  if (done)
    return (
      <main className="result wrap">
        <CircleCheck size={68} className="orange" />
        <h1>{entry ? 'Session complete' : 'Session ended'}</h1>
        {entry ? (
          <>
            <p>
              {entry.ids.length} of {plan.rounds * plan.selectedIds.length} intervals completed ·{' '}
              {clock(entry.seconds)} active
            </p>
            <h2 className="orange">
              <Zap /> +{entry.xp} XP
            </h2>
          </>
        ) : (
          <p>No completed intervals. No XP earned.</p>
        )}
        <button className="primary" onClick={exit}>
          Done
        </button>
      </main>
    )
  const n = plan.selectedIds.length
  return (
    <main className="player wrap">
      <div className="row player-bar">
        <button
          className="icon subtle"
          aria-label="End session"
          onClick={() => {
            if (!s.paused) set(togglePause(s))
            setConfirm(true)
          }}
        >
          <X />
        </button>
        <b>
          Round {s.round} / {plan.rounds} · Exercise {(s.index % n) + 1} / {n}
        </b>
        <button
          className="icon subtle"
          aria-label="Countdown sounds"
          aria-pressed={settings.sound}
          onClick={() => {
            if (!settings.sound) unlockAudio()
            update({ sound: !settings.sound })
          }}
        >
          {settings.sound ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      <div className="hero">
        <StudioView move={move} settings={settings} player paused={s.paused} />
        <section className="playinfo">
          <div aria-live="polite">
            <span className="eyebrow">
              {s.paused ? 'Paused' : s.phase === 'prepare' ? 'Get ready' : rest ? 'Rest • Up next' : 'Work'}
            </span>
            <h1>{move.name}</h1>
          </div>
          <div className="ring" role="timer">
            <svg viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="55" />
              <circle
                cx="60"
                cy="60"
                r="55"
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={1 - s.fraction}
              />
            </svg>
            {clock(s.remaining)}
          </div>
          <p>
            {s.phase === 'work'
              ? s.nextId
                ? 'Up next · ' + lookup[s.nextId].name
                : 'Final interval'
              : move.cues[0]}
          </p>
          <div className="actions">
            <button
              className="primary"
              onClick={() => {
                if (settings.sound) unlockAudio()
                set(togglePause(s))
              }}
            >
              {s.paused ? (
                <>
                  <Play fill="currentColor" /> Resume
                </>
              ) : (
                <>
                  <Pause fill="currentColor" /> Pause
                </>
              )}
            </button>
            <button className="secondary" onClick={() => set(skip(s))}>
              <SkipForward /> Skip
            </button>
          </div>
        </section>
      </div>
      {confirm && !done && (
        <Modal title="End session?" close={() => setConfirm(false)}>
          <p>Only completed intervals count towards your progress.</p>
          <div className="actions">
            <button className="secondary" onClick={() => setConfirm(false)}>
              Stay paused
            </button>
            <button
              className="primary"
              onClick={() => {
                if (entry) record(entry)
                exit()
              }}
            >
              End session
            </button>
          </div>
        </Modal>
      )}
    </main>
  )
}
