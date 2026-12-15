import React from 'react';

export const OrbitalScene: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pt-enter-orbital relative flex w-full items-center justify-center py-4 lg:py-6 select-none pointer-events-none"
    >
      {/* 3D Perspective Container driven by mouse parallax CSS vars */}
      <div className="pt-orbital-parallax relative flex h-[270px] w-[270px] items-center justify-center sm:h-[310px] sm:w-[310px] xl:h-[340px] xl:w-[340px]">
        {/* Soft Volumetric Lavender Light Halo */}
        <div
          className="pt-glow-pulse absolute h-[240px] w-[240px] rounded-full blur-[54px] sm:h-[280px] sm:w-[280px]"
          style={{
            background:
              'radial-gradient(circle, rgba(205, 181, 250, 0.36) 0%, rgba(152, 113, 232, 0.18) 48%, transparent 74%)',
          }}
        />

        {/* Ring 1: Outer Wide Tilted Elliptical Orbit + Translucent Geometric Nodes */}
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ transform: 'rotateX(68deg) rotateY(-18deg) rotateZ(-14deg)', transformStyle: 'preserve-3d' }}
        >
          <div className="pt-orbit-spin-outer relative h-full w-full rounded-full border border-[#CDB5FA]/25 shadow-[0_0_24px_rgba(152,113,232,0.12)]">
            <svg viewBox="0 0 320 320" className="absolute inset-0 h-full w-full opacity-55">
              <circle
                cx="160"
                cy="160"
                r="158"
                fill="none"
                stroke="#E8DCFF"
                strokeWidth="1"
                strokeDasharray="4 10"
              />
            </svg>
            {/* Glowing Orbiting Node A (Leave Flow) */}
            <span
              className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full"
              style={{
                background: 'radial-gradient(circle at 30% 30%, #FFFFFF 0%, #CDB5FA 55%, #9871E8 100%)',
                boxShadow: '0 0 18px rgba(205, 181, 250, 0.9)',
              }}
            />
            {/* Translucent Rotating Diamond Node B (On-Duty Flow) */}
            <span
              className="absolute bottom-3 right-8 h-3.5 w-3.5 rotate-45 rounded-[3px] border border-[#E8DCFF]/70 bg-[#CDB5FA]/35 backdrop-blur-sm shadow-[0_0_12px_rgba(205,181,250,0.65)]"
            />
          </div>
        </div>

        {/* Ring 2: Mid Counter-Rotating Tilted Orbit */}
        <div
          className="absolute inset-4 flex items-center justify-center sm:inset-5"
          style={{ transform: 'rotateX(64deg) rotateY(24deg) rotateZ(22deg)', transformStyle: 'preserve-3d' }}
        >
          <div className="pt-orbit-spin-medium relative h-full w-full rounded-full border border-[#E8DCFF]/30">
            {/* Glowing Particle */}
            <span
              className="absolute top-1/2 -left-1.5 h-3 w-3 -translate-y-1/2 rounded-full bg-[#E8DCFF]"
              style={{ boxShadow: '0 0 14px rgba(232, 220, 255, 0.95)' }}
            />
            {/* Secondary Accent Node */}
            <span
              className="absolute top-6 right-5 h-2.5 w-2.5 rounded-full bg-[#9871E8]"
              style={{ boxShadow: '0 0 12px rgba(152, 113, 232, 0.9)' }}
            />
          </div>
        </div>

        {/* Ring 3: Inner Precision Orbit Ring */}
        <div
          className="hidden sm:flex absolute inset-11 items-center justify-center"
          style={{ transform: 'rotateX(72deg) rotateY(-6deg) rotateZ(8deg)', transformStyle: 'preserve-3d' }}
        >
          <div className="pt-orbit-spin-slow relative h-full w-full rounded-full border border-dashed border-[#CDB5FA]/40">
            <span
              className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#CDB5FA]"
              style={{ boxShadow: '0 0 10px rgba(205, 181, 250, 0.85)' }}
            />
          </div>
        </div>

        {/* Floating Translucent Geometric Crystals (Foreground Depth) */}
        <div
          className="pt-particle absolute top-8 left-5 h-7 w-7 rotate-12 rounded-lg border border-white/25 bg-gradient-to-br from-[#E8DCFF]/25 to-[#9871E8]/10 backdrop-blur-md shadow-[0_8px_20px_rgba(15,12,24,0.35)]"
          style={{ '--p-dur': '6.8s', '--p-delay': '0.3s' } as React.CSSProperties}
        />
        <div
          className="pt-particle hidden sm:block absolute bottom-10 right-6 h-6 w-6 -rotate-12 rounded-md border border-[#CDB5FA]/35 bg-gradient-to-tr from-[#9871E8]/25 to-white/15 backdrop-blur-md shadow-[0_8px_18px_rgba(15,12,24,0.35)]"
          style={{ '--p-dur': '7.6s', '--p-delay': '1.2s' } as React.CSSProperties}
        />

        {/* Central Floating Glass Sphere with Institutional Core */}
        <div className="pt-sphere-float relative z-10 flex h-32 w-32 items-center justify-center rounded-full sm:h-36 sm:w-36 xl:h-40 xl:w-40">
          {/* Outer Rim Refraction Glow */}
          <div
            className="absolute -inset-1.5 rounded-full opacity-75 blur-[6px]"
            style={{
              background: 'linear-gradient(135deg, rgba(232,220,255,0.45), rgba(152,113,232,0.18), rgba(205,181,250,0.4))',
            }}
          />

          {/* Main Frosted Glass Orb Surface */}
          <div
            className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-white/30 backdrop-blur-md"
            style={{
              background:
                'radial-gradient(circle at 30% 26%, rgba(255, 255, 255, 0.36) 0%, rgba(205, 181, 250, 0.16) 36%, rgba(48, 38, 63, 0.58) 72%, rgba(23, 21, 29, 0.88) 100%)',
              boxShadow:
                'inset -12px -14px 28px rgba(152, 113, 232, 0.28), inset 10px 10px 22px rgba(255, 255, 255, 0.22), 0 22px 48px rgba(12, 10, 20, 0.65)',
            }}
          >
            {/* Top-left Specular Crescent Reflection */}
            <div
              className="absolute top-2.5 left-4 h-10 w-16 -rotate-[28deg] rounded-full opacity-55 blur-[2px]"
              style={{
                background: 'linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 100%)',
              }}
            />

            {/* Suspended Institutional Emblem inside Glass Sphere */}
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-white/95 p-2.5 shadow-[0_6px_22px_rgba(23,21,29,0.45)] ring-4 ring-[#CDB5FA]/35 sm:h-[70px] sm:w-[70px]">
              <img
                src="/static/logo.png"
                alt=""
                className="h-full w-full object-contain"
              />
            </div>

            {/* Bottom Internal Rim Reflection */}
            <div
              className="absolute bottom-2 inset-x-6 h-3 rounded-full opacity-50 blur-[3px]"
              style={{
                background: 'linear-gradient(90deg, transparent, rgba(205, 181, 250, 0.8), transparent)',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
