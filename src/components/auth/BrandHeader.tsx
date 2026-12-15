import React from 'react';

export const BrandHeader: React.FC = () => {
  return (
    <header className="flex items-center gap-3.5 select-none">
      <div className="pt-enter-logo relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white p-1.5 shadow-[0_0_24px_rgba(205,181,250,0.32)] ring-2 ring-[#CDB5FA]/35">
        <img
          src="/static/logo.png"
          alt="Permitrack Institutional Emblem"
          className="h-full w-full object-contain"
        />
      </div>
      <div className="pt-enter-line-1 min-w-0">
        <div className="pt-font-sora text-sm font-bold tracking-[0.16em] text-white sm:text-base">
          PERMITRACK
        </div>
        <p className="text-xs font-medium tracking-wide text-[#CDB5FA]/80">
          Academic Leave &amp; Off-Duty Portal
        </p>
      </div>
    </header>
  );
};
