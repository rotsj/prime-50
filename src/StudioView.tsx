import { usePack } from './packs/client'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { Gauge, Maximize, Minimize, Rotate3d, Pause, Play } from 'lucide-react'
import type { CameraPreset, Exercise } from './exercises'
import { stats } from './progress'
import { resolveEquipped } from './rewards'
import type { Settings } from './storage'
import type { Preview } from './engine/live'

const cameras: [CameraPreset, string][] = [
  ['side', 'Side'],
  ['front', 'Front'],
  ['threeQuarter', '3/4'],
]
export function StudioView({
  move,
  settings,
  paused,
  player = false,
}: {
  move: Exercise
  settings: Settings
  paused?: boolean
  player?: boolean
}) {
  const { pack } = usePack()
  const { xp } = stats(settings.history)
  const resolved = resolveEquipped(pack.themeId, settings.equippedByTheme[pack.themeId], xp)
  const outfitItem = resolved.outfit || resolved.private || Object.values(resolved)[0]
  const shoeItem = resolved.shoes || { colors: { Shoes: '#ff711c' } }
  const host = useRef<HTMLDivElement>(null)
  const [view, setView] = useState(0)
  const [camera, setCamera] = useState(move.cameraPreset)
  const [slow, setSlow] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [stopped, setStopped] = useState(
    () => !player && matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [status, setStatus] = useState('loading')
  const options: Preview = {
    move,
    camera,
    view,
    speed: paused || stopped ? 0 : slow ? 0.5 : 1,
    outfit: {
      id: outfitItem.id,
      name: outfitItem.name,
      color: outfitItem.colors?.Top || '#ff711c',
      leggings: outfitItem.colors?.Leggings || '#40404d',
      tank: outfitItem.showMaterials?.includes('Tank') ?? false,
      xp: outfitItem.xp,
    },
    shoes: shoeItem.colors?.Shoes || '#ff711c',
  }
  const current = useRef(options)
  useLayoutEffect(() => {
    Object.assign(current.current, options)
  })
  useLayoutEffect(() => setCamera(move.cameraPreset), [move])
  const videoUrl = pack.videos?.[move.id] || ''
  const useVideo = !!videoUrl
  const videoRef = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!useVideo) return
    const v = videoRef.current
    if (!v) return
    v.playbackRate = paused || stopped ? 0 : slow ? 0.5 : 1
    if (paused || stopped) v.pause()
    else v.play().catch(() => {})
  }, [useVideo, paused, stopped, slow, move.id])
  useEffect(() => {
    if (useVideo) {
      setStatus('ready')
      return
    }
    const abort = new AbortController()
    import('./engine/live')
      .then((m) => m.mount(host.current!, current.current, abort.signal))
      .then(() => setStatus('ready'))
      .catch((error) => {
        console.error(error)
        setStatus('error')
      })
    return () => abort.abort()
  }, [useVideo, move.id])
  useEffect(() => {
    if (!expanded) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [expanded])
  return (
    <section
      aria-label="Instructor"
      className={'studio' + (move.frameHeight < 1.3 ? ' floor' : '') + (expanded ? ' expanded' : '')}
    >
      <div
        ref={host}
        className="viewport"
        role="img"
        aria-label={move.name + ' demonstration. Drag to rotate.'}
      >
        {useVideo && (
          <video
            ref={videoRef}
            src={videoUrl}
            poster={pack.posters[move.id]}
            loop
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        )}
      </div>
      {status !== 'ready' && <img className="poster" alt="" src={pack.posters[move.id]} />}
      <div className="stage-top">
        <span className="live">
          {status === 'error' ? (
            'Still preview'
          ) : (
            <>
              <i />
              {player ? move.category : useVideo ? 'Video Preview' : '3D Preview'}
            </>
          )}
        </span>
        {!player && (
          <button
            className="glass icon"
            aria-label={expanded ? 'Close full screen' : 'Full screen'}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        )}
      </div>
      {status !== 'error' && (
        <div className="stage-bottom">
          {!useVideo && (
            <div className="glass angles" aria-label="Camera">
              <Rotate3d />
              {cameras.map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    setCamera(id)
                    setView((n) => n + 1)
                  }}
                  aria-pressed={id === camera}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="speeds glass">
            {!player && (
              <button
                className="icon"
                aria-label={stopped ? 'Play preview' : 'Pause preview'}
                onClick={() => setStopped(!stopped)}
              >
                {stopped ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
              </button>
            )}
            <button aria-pressed={slow} aria-label="Slow motion" onClick={() => setSlow(!slow)}>
              <Gauge />
              {slow ? '0.5' : '1'}×
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
