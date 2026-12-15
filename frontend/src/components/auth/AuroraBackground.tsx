import React from 'react';

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  dur: string;
  delay: string;
  hideOnMobile?: boolean;
}

const PARTICLES: ParticleSpec[] = [
  { id: 1, left: '12%', top: '24%', size: 3, dur: '6.5s', delay: '0s' },
  { id: 2, left: '22%', top: '68%', size: 4, dur: '8.2s', delay: '1.1s' },
  { id: 3, left: '34%', top: '18%', size: 2.5, dur: '7.4s', delay: '0.6s', hideOnMobile: true },
  { id: 4, left: '46%', top: '76%', size: 3.5, dur: '9s', delay: '2.1s' },
  { id: 5, left: '58%', top: '32%', size: 4, dur: '7.8s', delay: '1.7s', hideOnMobile: true },
  { id: 6, left: '74%', top: '20%', size: 3, dur: '6.9s', delay: '0.4s' },
  { id: 7, left: '82%', top: '58%', size: 3.5, dur: '8.5s', delay: '2.4s', hideOnMobile: true },
  { id: 8, left: '88%', top: '82%', size: 2.5, dur: '7.2s', delay: '0.9s', hideOnMobile: true },
  { id: 9, left: '66%', top: '84%', size: 3, dur: '8.1s', delay: '1.5s', hideOnMobile: true },
  { id: 10, left: '16%', top: '48%', size: 2, dur: '6.4s', delay: '2.8s', hideOnMobile: true },
];

export const AuroraBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background: 'linear-gradient(135deg, #17151D 0%, #211F26 52%, #30263F 100%)',
      }}
    >
      {/* Subtle interactive pointer halo driven via CSS variables (--mx, --my) */}
      <div className="pt-pointer-glow absolute -inset-12 flex items-center justify-center">
        <div
          className="h-[460px] w-[460px] rounded-full blur-[120px] opacity-30"
          style={{
            background: 'radial-gradient(circle, rgba(205, 181, 250, 0.52) 0%, rgba(152, 113, 232, 0.14) 55%, transparent 78%)',
          }}
        />
      </div>

      {/* Deep ambient lavender gradient blob (top-right) */}
      <div
        className="pt-aurora-a absolute -top-28 -right-24 h-[520px] w-[520px] rounded-full blur-[110px] opacity-35"
        style={{
          background: 'radial-gradient(circle at 40% 40%, #9871E8 0%, rgba(152, 113, 232, 0.25) 45%, transparent 75%)',
        }}
      />

      {/* Secondary soft aurora pool (bottom-left) */}
      <div
        className="pt-aurora-b absolute -bottom-32 -left-24 h-[460px] w-[460px] rounded-full blur-[115px] opacity-30"
        style={{
          background: 'radial-gradient(circle at 50% 50%, #CDB5FA 0%, rgba(152, 113, 232, 0.18) 50%, transparent 76%)',
        }}
      />

      {/* Diagonal volumetric aurora ribbon */}
      <div
        className="pt-aurora-wave absolute top-[18%] -left-[12%] h-[220px] w-[124%] blur-[68px]"
        style={{
          background: 'linear-gradient(90deg, transparent 5%, rgba(152, 113, 232, 0.22) 32%, rgba(232, 220, 255, 0.16) 55%, rgba(152, 113, 232, 0.18) 76%, transparent 95%)',
        }}
      />

      {/* Subtle architectural coordinate grid arcs */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.07]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="pt-line-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E8DCFF" stopOpacity="0" />
            <stop offset="50%" stopColor="#CDB5FA" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#9871E8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1="22%" x2="100%" y2="22%" stroke="url(#pt-line-grad)" strokeWidth="1" />
        <line x1="0" y1="78%" x2="100%" y2="78%" stroke="url(#pt-line-grad)" strokeWidth="1" />
        <line x1="20%" y1="0" x2="20%" y2="100%" stroke="url(#pt-line-grad)" strokeWidth="1" />
      </svg>

      {/* Floating ambient particles (reduced automatically on mobile viewports) */}
      {PARTICLES.map((p) => (
        <span
          key={p.id}
          className={`pt-particle absolute rounded-full ${p.hideOnMobile ? 'hidden sm:block' : 'block'}`}
          style={
            {
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              background: 'radial-gradient(circle, #E8DCFF 0%, #CDB5FA 60%, transparent 100%)',
              boxShadow: '0 0 10px rgba(205, 181, 250, 0.55)',
              '--p-dur': p.dur,
              '--p-delay': p.delay,
            } as React.CSSProperties
          }
        />
      ))}

      {/* Subtle film-grain atmospheric depth */}
      <div className="pt-noise-overlay absolute inset-0" />
    </div>
  );
};
