import type { CSSProperties } from 'react';

export type StudySceneId = 'twilight' | 'aurora' | 'rainy' | 'sunset' | 'observatory';

export interface StudyScene {
  id: StudySceneId;
  label: string;
  mood: string;
  image: string | null;
  gradient: string;
  orbA?: string;
  orbB?: string;
}

export const STUDY_SCENES: StudyScene[] = [
  {
    id: 'twilight',
    label: 'Twilight Room',
    mood: 'City dusk & vinyl',
    image: '/src/assets/images/lofi_twilight_window_1797694932381.jpg',
    gradient: 'from-[#18142e] via-[#111221] to-[#090b12]',
  },
  {
    id: 'aurora',
    label: 'Aurora Glow',
    mood: 'Dreamy violet drift',
    image: null,
    gradient: 'from-[#281652] via-[#1a183b] to-[#121629]',
    orbA: 'rgba(139, 92, 246, 0.58)',
    orbB: 'rgba(244, 114, 182, 0.42)',
  },
  {
    id: 'rainy',
    label: 'Rainy Café',
    mood: 'Warm library glow',
    image: '/src/assets/images/rainy_library_cafe_1797694933184.jpg',
    gradient: 'from-[#102128] via-[#0e151d] to-[#090b12]',
  },
  {
    id: 'sunset',
    label: 'Sunset Tea',
    mood: 'Warm peach & indigo',
    image: null,
    gradient: 'from-[#2c1934] via-[#1f162c] to-[#111322]',
    orbA: 'rgba(242, 166, 90, 0.5)',
    orbB: 'rgba(232, 107, 133, 0.42)',
  },
  {
    id: 'observatory',
    label: 'Starry Attic',
    mood: 'Quiet skylight desk',
    image: '/src/assets/images/midnight_observatory_desk_1797694934025.jpg',
    gradient: 'from-[#151830] via-[#0f111f] to-[#090b12]',
  },
];

// Deterministic bokeh/snow particles (pure CSS compositor animation)
const MOTES: Array<{
  left: string;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  sway: string;
}> = [
  { left: '6%', size: 4, duration: 19, delay: -2, opacity: 0.45, sway: '18px' },
  { left: '14%', size: 3, duration: 24, delay: -9, opacity: 0.35, sway: '-14px' },
  { left: '22%', size: 5, duration: 22, delay: -5, opacity: 0.3, sway: '22px' },
  { left: '31%', size: 3, duration: 27, delay: -14, opacity: 0.4, sway: '-18px' },
  { left: '42%', size: 4, duration: 21, delay: -7, opacity: 0.32, sway: '12px' },
  { left: '51%', size: 6, duration: 29, delay: -18, opacity: 0.22, sway: '-24px' },
  { left: '60%', size: 3, duration: 20, delay: -11, opacity: 0.42, sway: '16px' },
  { left: '69%', size: 5, duration: 25, delay: -3, opacity: 0.3, sway: '-12px' },
  { left: '78%', size: 3, duration: 23, delay: -15, opacity: 0.38, sway: '20px' },
  { left: '86%', size: 4, duration: 26, delay: -6, opacity: 0.34, sway: '-20px' },
  { left: '93%', size: 3, duration: 18, delay: -12, opacity: 0.4, sway: '10px' },
  { left: '36%', size: 4, duration: 30, delay: -20, opacity: 0.25, sway: '14px' },
];

interface AmbientBackdropProps {
  sceneId: StudySceneId;
  showParticles: boolean;
  scrimClassName?: string;
}

export function AmbientBackdrop({
  sceneId,
  showParticles,
  scrimClassName = 'bg-gradient-to-b from-[#090b12]/48 via-[#090b12]/32 to-[#090b12]/74',
}: AmbientBackdropProps) {
  const active = STUDY_SCENES.find((s) => s.id === sceneId) ?? STUDY_SCENES[0];

  return (
    <div
      className={`pointer-events-none select-none absolute inset-0 overflow-hidden bg-gradient-to-br ${active.gradient} transition-colors duration-700`}
      aria-hidden="true"
    >
      {/* Crossfading illustrated study room scenes */}
      {STUDY_SCENES.map((scene) => {
        if (!scene.image) return null;
        const isCurrent = scene.id === active.id;
        return (
          <img
            key={scene.id}
            src={scene.image}
            alt=""
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700 ease-out ${
              isCurrent ? 'opacity-100' : 'opacity-0'
            }`}
          />
        );
      })}

      {/* Animated Flocus-inspired color aurora orbs when an aura scene is active */}
      {!active.image && (
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="aurora-orb-a absolute -top-24 -left-16 w-[62%] h-[78%] rounded-full blur-[95px]"
            style={{ background: active.orbA }}
          />
          <div
            className="aurora-orb-b absolute -bottom-28 -right-12 w-[58%] h-[72%] rounded-full blur-[100px]"
            style={{ background: active.orbB }}
          />
        </div>
      )}

      {/* Atmospheric vignette scrim for crisp readability */}
      <div className={`absolute inset-0 ${scrimClassName}`} />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 48%, rgba(9, 11, 18, 0.22) 0%, rgba(9, 11, 18, 0.68) 100%)',
        }}
      />

      {/* Gentle drifting bokeh / snow motes */}
      {showParticles && (
        <div className="absolute inset-0 overflow-hidden">
          {MOTES.map((m, idx) => (
            <span
              key={idx}
              className="ambient-mote"
              style={
                {
                  left: m.left,
                  width: `${m.size}px`,
                  height: `${m.size}px`,
                  animationDuration: `${m.duration}s`,
                  animationDelay: `${m.delay}s`,
                  '--mote-opacity': String(m.opacity),
                  '--mote-sway': m.sway,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
