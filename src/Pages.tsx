import { usePack } from './packs/client'
import { useState } from 'react'
import {
  ArrowUp,
  ArrowDown,
  Check,
  Lock,
  Play,
  Plus,
  Trash2,
  Timer,
  Zap,
  Flame,
  Trophy,
  CalendarDays,
} from 'lucide-react'
import { exercises, type Exercise } from './exercises'
import { duration, presets, type Plan } from './workout'
import { stats, XP_PER_LEVEL } from './progress'
import { getCatalog, resolveEquipped } from './rewards'
import { clock, lookup, Modal, Stepper, type PageProps } from './ui'
import { StudioView } from './StudioView'

const routines = [
  {
    name: 'Full body',
    selectedIds: [
      'arm-circle',
      'squat',
      'knee-push-up',
      'hip-hinge',
      'bird-dog',
      'reverse-lunge',
      'glute-bridge',
      'dead-bug',
    ],
    rounds: 2,
    ...presets[1],
  },
  {
    name: 'Gentle start',
    selectedIds: ['arm-circle', 'calf-raise', 'hip-hinge', 'glute-bridge', 'bird-dog'],
    rounds: 2,
    ...presets[0],
  },
  {
    name: 'Strength circuit',
    selectedIds: ['squat', 'push-up', 'reverse-lunge', 'plank', 'glute-bridge', 'dead-bug'],
    rounds: 3,
    ...presets[2],
  },
]

export function Workouts({ settings: { plan }, update, start }: PageProps & { start: (p: Plan) => void }) {
  const { pack } = usePack()
  const [picking, setPicking] = useState(false)
  const ids = plan.selectedIds
  const change = (patch: Partial<Plan>) => update({ plan: { ...plan, ...patch } })
  function toggle(id: string) {
    change({ selectedIds: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id] })
  }
  function shift(i: number, to: number) {
    const next = ids.slice()
    ;[next[i], next[to]] = [next[to], next[i]]
    change({ selectedIds: next })
  }
  return (
    <div className="subpage">
      <h1>My workout</h1>
      <div className="columns">
        <div className="panel">
          <div className="row">
            <h2>Exercises · {ids.length}/10</h2>
            <button className="secondary" onClick={() => setPicking(true)}>
              <Plus />
              Add exercises
            </button>
          </div>
          <p>Use the arrows to reorder. Changes save automatically.</p>
          {ids.map((id, i) => (
            <div className="line" key={id}>
              <img alt="" src={pack.posters[id]} />
              <b>{lookup[id].name}</b>
              <button
                className="icon"
                aria-label={'Move ' + lookup[id].name + ' up'}
                disabled={!i}
                onClick={() => shift(i, i - 1)}
              >
                <ArrowUp />
              </button>
              <button
                className="icon"
                aria-label={'Move ' + lookup[id].name + ' down'}
                disabled={i === ids.length - 1}
                onClick={() => shift(i, i + 1)}
              >
                <ArrowDown />
              </button>
              <button
                className="icon"
                aria-label={'Remove ' + lookup[id].name}
                disabled={ids.length === 1}
                onClick={() => toggle(id)}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
        <section className="panel">
          <div className="row">
            <h2>Intervals</h2>
            <b className="orange">
              <Timer /> {clock(duration(plan))}
            </b>
          </div>
          <p>Work / rest in seconds</p>
          <div className="filters">
            {presets.map((p) => (
              <button
                key={p.workSec}
                aria-pressed={plan.workSec === p.workSec && plan.restSec === p.restSec}
                onClick={() => change(p)}
              >
                {p.workSec} / {p.restSec}
              </button>
            ))}
          </div>
          <div className="row">
            <h3>Work</h3>
            <Stepper
              time
              value={plan.workSec}
              min={5}
              max={600}
              step={5}
              label="work"
              onChange={(workSec) => change({ workSec })}
            />
          </div>
          <div className="row">
            <h3>Rest</h3>
            <Stepper
              time
              value={plan.restSec}
              min={0}
              max={300}
              step={5}
              label="rest"
              onChange={(restSec) => change({ restSec })}
            />
          </div>
          <div className="row">
            <h3>Rounds</h3>
            <Stepper
              value={plan.rounds}
              min={1}
              max={5}
              label="rounds"
              onChange={(rounds) => change({ rounds })}
            />
          </div>
          <button className="primary" onClick={() => start(plan)}>
            <Play fill="currentColor" />
            Start workout
          </button>
        </section>
      </div>
      <h2>Ready-made routines</h2>
      <p>Choose a routine to replace your current exercise list and intervals.</p>
      <div className="templates">
        {routines.map(({ name, ...p }) => (
          <button
            className="panel"
            key={name}
            onClick={() => {
              update({ plan: p })
              window.scrollTo(0, 0)
            }}
          >
            <h3>{name}</h3>
            <p>
              {p.selectedIds.length} exercises · {clock(duration(p))}
            </p>
          </button>
        ))}
      </div>
      {picking && (
        <Modal title="Choose exercises" close={() => setPicking(false)}>
          <div className="picker">
            {exercises.map((x) => {
              const picked = ids.includes(x.id)
              return (
                <button
                  key={x.id}
                  className="line"
                  aria-pressed={picked}
                  disabled={picked ? ids.length === 1 : ids.length >= 10}
                  onClick={() => toggle(x.id)}
                >
                  <img alt="" src={pack.posters[x.id]} />
                  <b>{x.name}</b>
                  {picked ? <Check /> : <Plus />}
                </button>
              )
            })}
          </div>
          <button className="primary" onClick={() => setPicking(false)}>
            Done · {ids.length}/10
          </button>
        </Modal>
      )}
    </div>
  )
}

export function Progress({ settings: { history, goal }, update }: PageProps) {
  const { streak, bestStreak, weekCount, weekDays, xp, seconds } = stats(history)
  return (
    <div className="subpage">
      <h1>Progress</h1>
      <div className="templates">
        <section className="panel">
          <h2>
            <Flame /> {streak} day streak
          </h2>
          <p>Best streak · {bestStreak} days</p>
        </section>
        <section className="panel">
          <h2>
            <Timer /> {clock(seconds)}
          </h2>
          <p>Active time · {history.length} sessions</p>
        </section>
        <section className="panel">
          <h2>
            <Zap /> {xp} XP
          </h2>
          <p>1 XP per 3 active seconds, rounded up</p>
        </section>
      </div>
      <div className="columns">
        <section className="panel">
          <div className="row">
            <h2>This week</h2>
            <b className="orange">
              {weekCount >= goal ? (
                <>
                  <Trophy /> Goal reached
                </>
              ) : (
                weekCount + ' / ' + goal + ' sessions'
              )}
            </b>
          </div>
          <div className="days">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => (
              <div key={day}>
                {day}
                <i className={weekDays[i] ? 'met' : ''}>{weekDays[i] ? <Check /> : '–'}</i>
              </div>
            ))}
          </div>
          <div className="row">
            <h3>Weekly goal</h3>
            <Stepper label="weekly goal" min={1} max={7} value={goal} onChange={(goal) => update({ goal })} />
          </div>
          <p>Each session with a completed interval counts. Rest when you need it.</p>
        </section>
        <section className="panel">
          <h2>History</h2>
          {!history.length && <p>Complete an exercise to start your history.</p>}
          {history.map((e) => (
            <div key={e.at} className="line">
              <CalendarDays />
              <div>
                <b>
                  {e.ids.length === 1 ? (lookup[e.ids[0]]?.name ?? 'Exercise') : e.ids.length + ' intervals'}
                </b>
                <small>
                  {new Date(e.at).toLocaleDateString()} · {clock(e.seconds)}
                </small>
              </div>
              <b className="orange">+{e.xp} XP</b>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}

export function Locker({ settings, update, move }: PageProps & { move: Exercise }) {
  const { xp, level } = stats(settings.history)
  const { pack } = usePack()
  const catalog = getCatalog(pack.themeId)
  const equipped = settings.equippedByTheme[pack.themeId] ?? {}
  const resolved = resolveEquipped(pack.themeId, equipped, xp)

  function equip(slotId: string, itemId: string) {
    const next = { ...settings.equippedByTheme }
    next[pack.themeId] = { ...(next[pack.themeId] ?? {}), [slotId]: itemId }
    update({ equippedByTheme: next, outfit: next.default?.outfit ?? settings.outfit, shoes: next.default?.shoes ?? settings.shoes })
  }

  return (
    <div className="subpage">
      <h1>Locker</h1>
      <div className="hero">
        <StudioView move={move} settings={settings} />
        <section className="panel">
          <div className="row">
            <h2>Level {level}</h2>
            <b className="orange">
              <Zap />
              {xp} XP
            </b>
          </div>
          <progress max={XP_PER_LEVEL} value={xp % XP_PER_LEVEL} />
          <p>
            {XP_PER_LEVEL - (xp % XP_PER_LEVEL)} XP to level {level + 1}. Finish timed exercises to unlock new
            gear.
          </p>
          {catalog.map((slot) => (
            <section className="custom" key={slot.id}>
              <h3>{slot.label}</h3>
              <div>
                {slot.items.map((item) => (
                  <button
                    key={item.id}
                    aria-pressed={resolved[slot.id]?.id === item.id}
                    disabled={item.xp > xp}
                    onClick={() => equip(slot.id, item.id)}
                  >
                    <i style={{ background: item.colors?.Top || item.colors?.Shoes || '#888' }}>
                      {item.xp > xp ? <Lock /> : resolved[slot.id]?.id === item.id && <Check />}
                    </i>
                    {item.name}
                    <small>
                      {item.xp > xp ? item.xp + ' XP' : resolved[slot.id]?.id === item.id ? 'Equipped' : 'Available'}
                    </small>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </section>
      </div>
    </div>
  )
}
