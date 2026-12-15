import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const HeroSystemFooter: React.FC = () => {
  return (
    <div className="pt-enter-stagger-4 space-y-2.5 select-none">
      {/* Thin animated aurora progress accent */}
      <div className="relative h-[2px] w-44 overflow-hidden rounded-full bg-white/10">
        <div
          className="pt-shimmer-bar absolute inset-y-0 w-16 rounded-full"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, #9871E8 40%, #E8DCFF 80%, transparent 100%)',
          }}
        />
      </div>

      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
        <span className="pt-font-sora text-[11px] font-bold tracking-[0.2em] text-[#E8DCFF]/90">
          ACADEMIC MANAGEMENT SYSTEM
        </span>
        <span className="hidden sm:inline text-[#777386]">•</span>
        <span className="text-xs font-medium text-[#A9A4B8]">
          Connected. Organized. Secure.
        </span>
      </div>
    </div>
  );
};

export const SecurityFooter: React.FC = () => {
  return (
    <footer className="pt-enter-stagger-4 mt-6 flex flex-col items-center gap-1 border-t border-[#211F26]/[0.07] pt-5 text-center select-none">
      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#211F26]">
        <ShieldCheck className="h-3.5 w-3.5 text-[#9871E8]" />
        <span>Protected Authentication</span>
      </div>
      <p className="text-[11px] font-medium tracking-wide text-[#777386]">
        Encrypted End-to-End · RBAC Protected
      </p>
    </footer>
  );
};
