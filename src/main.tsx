import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutGrid,
  Dumbbell,
  ChartNoAxesColumn,
  Shirt,
  Flame,
  Zap,
  Settings as Cog,
  Bookmark,
  Play,
  Search,
  Timer,
  ListPlus,
  ChevronDown,
  Check,
  ChartNoAxesColumnIncreasing,
  PersonStanding,
  Volume2,
  VolumeX,
  Lightbulb,
} from 'lucide-react'
import { exercises, type Exercise } from './exercises'
import { StudioView } from './StudioView'
import { type Plan } from './workout'
import { load, save, type Settings } from './storage'
import { stats, type Entry } from './progress'
import { Modal, Stepper, type PageProps } from './ui'
import { Workouts, Progress, Locker } from './Pages'
import { Player, unlockAudio } from './Player'
import { packs } from './packs/registry'
import { packSession, startPacks, usePack } from './packs/client'
import './app.css'

const tabs = { Exercises: LayoutGrid, Workouts: Dumbbell, Progress: ChartNoAxesColumn, Locker: Shirt }
type Tab = keyof typeof tabs
const categories = ['All', ...new Set(exercises.map((x) => x.category))]

function Library({
  settings,
  move,
  select,
  start,
  add,
  update,
}: PageProps & {
  move: Exercise
  select: (x: Exercise) => void
  start: (plan: Plan) => void
  add: () => void
}) {
  const { pack } = usePack()
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')
  const [seconds, setSeconds] = useState(move.defaultWorkSec)
  const [savedOnly, setSavedOnly] = useState(false)
  const saved = settings.favorites.includes(move.id)
  const matches = exercises.filter(
    (x) =>
      (category === 'All' || x.category === category) &&
      (!savedOnly || settings.favorites.includes(x.id)) &&
      x.name.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const full = settings.plan.selectedIds.length >= 10 && !settings.plan.selectedIds.includes(move.id)
  return (
    <>
      <div className="hero">
        <StudioView move={move} settings={settings} />
        <section className="details">
          <div className="row">
            <span className="eyebrow">{move.category}</span>
            <button
              className="icon favorite"
              title={saved ? 'Remove bookmark' : 'Bookmark exercise'}
              aria-pressed={saved}
              onClick={() =>
                update({
                  favorites: saved
                    ? settings.favorites.filter((x) => x !== move.id)
                    : [...settings.favorites, move.id],
                })
              }
            >
              <Bookmark fill={saved ? 'currentColor' : 'none'} />
            </button>
          </div>
          <h1>{move.name}</h1>
          <div className="meta">
            <ChartNoAxesColumnIncreasing />
            {move.difficulty ?? 'Beginner'}
            <i />
            <PersonStanding />
            {move.equipment ?? 'Bodyweight'}
          </div>
          <div className="row duration">
            <span>
              <Timer />
              Duration
            </span>
            <Stepper time value={seconds} label="duration" min={5} max={600} step={5} onChange={setSeconds} />
          </div>
          <div className="actions">
            <button
              className="primary"
              onClick={() => start({ selectedIds: [move.id], rounds: 1, workSec: seconds, restSec: 0 })}
            >
              <Play fill="currentColor" />
              Start exercise
            </button>
            <button
              className="secondary add"
              title={full ? 'Workout full • edit workout' : 'Add to workout'}
              onClick={add}
            >
              <ListPlus />
            </button>
          </div>
          <div className="form">
            <h3>Form cues</h3>
            <ul>
              {move.cues.map((c) => (
                <li key={c}>
                  <Check />
                  {c}
                </li>
              ))}
            </ul>
            <details key={move.id}>
              <summary>
                <Lightbulb />
                Easier variation
                <ChevronDown />
              </summary>
              <p>{move.easier}</p>
            </details>
          </div>
        </section>
      </div>
      <section className="library">
        <div className="row title-row">
          <h2>Exercise library</h2>
          <div className="filters">
            {categories.map((x) => (
              <button key={x} aria-pressed={x === category} onClick={() => setCategory(x)}>
                {x}
              </button>
            ))}
          </div>
          <div className="search-tools">
            <label className="search">
              <Search />
              <input
                placeholder="Search exercises"
                type="search"
                aria-label="Search exercises"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button
              className="icon subtle"
              title="Bookmarked exercises"
              aria-pressed={savedOnly}
              onClick={() => setSavedOnly(!savedOnly)}
            >
              <Bookmark fill={savedOnly ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
        <div className="grid">
          {matches.map((x) => (
            <button
              key={x.id}
              className="exercise"
              aria-pressed={x === move}
              onClick={() => {
                select(x)
                setSeconds(x.defaultWorkSec)
                window.scrollTo(0, 0)
              }}
            >
              <div className="thumb">
                <img src={pack.posters[x.id]} alt="" />
                {x === move ? (
                  <span className="selected">
                    <Check />
                  </span>
                ) : (
                  settings.favorites.includes(x.id) && <Bookmark fill="currentColor" />
                )}
              </div>
              <b>{x.name}</b>
              <small>{x.category}</small>
            </button>
          ))}
        </div>
        {!matches.length && (
          <div className="empty">
            <p>{savedOnly ? 'No bookmarked exercises match.' : 'No exercises found.'}</p>
            <button
              className="secondary"
              onClick={() => {
                setCategory('All')
                setQuery('')
                setSavedOnly(false)
              }}
            >
              Show all exercises
            </button>
          </div>
        )}
      </section>
    </>
  )
}

function AnimationSettings({ unlocked }: { unlocked: boolean }) {
  const { pack, pending, failed } = usePack()
  const visible = unlocked ? packs : packs.filter((p) => p.themeId !== 'private-afterhours')
  return (
    <>
      <label className="row pack-choice">
        Animation set
        <select
          value={pending ?? pack.themeId}
          onChange={(event) => void packSession.select(event.target.value)}
        >
          {visible.map(({ themeId, name }) => (
            <option key={themeId} value={themeId}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p role="status">
        {pending
          ? 'Loading animation set…'
          : failed
            ? 'Couldn’t load that set. Using Default.'
            : 'Returns to Default when you leave or restart the app.'}
      </p>
    </>
  )
}

function App() {
  const [tab, setTab] = useState<Tab>('Exercises')
  const [settings, setSettings] = useState(() =>
    load(
      { selectedIds: [exercises[0].id], rounds: 2, workSec: 40, restSec: 20 },
      exercises.map((x) => x.id),
    ),
  )
  const [move, setMove] = useState(exercises[0])
  const [session, setSession] = useState<Plan>()
  const [prefs, setPrefs] = useState(false)
  const [nsfwUnlocked, setNsfwUnlocked] = useState(() => localStorage.getItem('prime50.nsfw') === '1')
  const [tapCount, setTapCount] = useState(0)
  const [storageOK, setStorageOK] = useState(true)
  const { streak, xp } = stats(settings.history)
  useEffect(() => setStorageOK(save(settings)), [settings])
  function update(patch: Partial<Settings>) {
    setSettings((old) => ({ ...old, ...patch }))
  }
  function navigate(page: Tab) {
    setTab(page)
    window.scrollTo(0, 0)
  }
  function add() {
    const { plan } = settings
    if (!plan.selectedIds.includes(move.id) && plan.selectedIds.length < 10)
      update({ plan: { ...plan, selectedIds: [...plan.selectedIds, move.id] } })
    navigate('Workouts')
  }
  function start(plan: Plan) {
    if (settings.sound) unlockAudio()
    setSession(plan)
    window.scrollTo(0, 0)
  }
  function record(entry: Entry) {
    setSettings((old) => ({ ...old, history: [entry, ...old.history] }))
  }
  const props = { settings, update }
  if (session) return <Player {...props} plan={session} record={record} exit={() => setSession(undefined)} />
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" aria-label="Prime50 home" onClick={() => navigate('Exercises')}>
            <svg viewBox="0 0 56 42">
              <path
                fill="currentColor"
                d="M0 40 20 1H45Q59 1 52 15L50 19Q46 27 37 27H24L29 17H38L41 11H26L11 40Z"
              />
            </svg>
            Prime<span>50</span>
          </button>
          <nav>
            {(Object.keys(tabs) as Tab[]).map((name) => {
              const Icon = tabs[name]
              return (
                <button
                  key={name}
                  onClick={() => navigate(name)}
                  aria-current={tab === name ? 'page' : undefined}
                >
                  <Icon />
                  {name}
                </button>
              )
            })}
          </nav>
          <div className="metrics">
            <button onClick={() => navigate('Progress')} title="Day streak">
              <Flame />
              {streak}
              <span>{streak === 1 ? 'day' : 'days'}</span>
            </button>
            <button onClick={() => navigate('Locker')} title="Experience points">
              <Zap />
              {xp} XP
            </button>
            <button className="icon subtle" aria-label="Settings" onClick={() => setPrefs(true)}>
              <Cog />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {!storageOK && <p role="alert">Storage unavailable. Progress will only last for this visit.</p>}
        {tab === 'Exercises' ? (
          <Library {...props} move={move} select={setMove} start={start} add={add} />
        ) : tab === 'Workouts' ? (
          <Workouts {...props} start={start} />
        ) : tab === 'Progress' ? (
          <Progress {...props} />
        ) : (
          <Locker {...props} move={move} />
        )}
      </main>
      {prefs && (
        <Modal title="Settings" close={() => setPrefs(false)}>
          <div className="row">
            <h3>Countdown sounds</h3>
            <button
              className="secondary"
              aria-pressed={settings.sound}
              onClick={() => update({ sound: !settings.sound })}
            >
              {settings.sound ? <Volume2 /> : <VolumeX />}
              {settings.sound ? 'On' : 'Off'}
            </button>
          </div>
          {packs.length > 1 && <AnimationSettings unlocked={nsfwUnlocked} />}
          <h3>Training safely</h3>
          <p>
            Warm up first. Start with short intervals, take extra rest and try the easier variations as
            needed. Stop if you feel pain or dizziness.
          </p>
          <h3>On this device</h3>
          <p>
            Workouts and progress are saved in this browser. Clearing site data removes them. In Safari, use
            Share → Add to Home Screen to install Prime50.
          </p>
          <p
            style={{ fontSize: '0.75rem', opacity: 0.5, textAlign: 'center', marginTop: '1.5rem', cursor: 'pointer' }}
            onClick={() => {
              const next = tapCount + 1
              setTapCount(next)
              if (next >= 5) {
                localStorage.setItem('prime50.nsfw', '1')
                setNsfwUnlocked(true)
                setTapCount(0)
              }
            }}
          >
            Prime50 v1.0.0
          </p>
        </Modal>
      )}
    </>
  )
}

const stopPacks = startPacks()
if (import.meta.hot) import.meta.hot.dispose(stopPacks)
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(console.warn)
