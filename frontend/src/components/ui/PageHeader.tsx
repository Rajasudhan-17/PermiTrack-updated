import React from 'react';

export interface PageHeaderProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  heroContent?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  eyebrow,
  subtitle,
  badge,
  actions,
  heroContent,
  className = '',
}) => {
  return (
    <div
      className={`relative z-0 bg-hero text-white -mx-4 sm:-mx-6 lg:-mx-8 -mt-4 sm:-mt-6 lg:-mt-8 px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-16 sm:pb-20 mb-[-44px] sm:mb-[-52px] ${className}`}
    >
      {/* Full-bleed dark backdrop extension on ultra-wide monitors */}
      <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-screen bg-hero -z-10" />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          {eyebrow && (
            <span className="text-sm sm:text-base text-[#A6A3B0] font-normal">
              {eyebrow}
            </span>
          )}
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-[28px] md:text-[32px] font-bold text-white tracking-tight font-display">
              {title}
            </h1>
            {badge && <div>{badge}</div>}
          </div>
          {subtitle && (
            <p className="text-xs sm:text-sm text-[#A6A3B0] leading-normal mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            {actions}
          </div>
        )}
      </div>

      {heroContent && (
        <div className="mt-5 pt-4 border-t border-white/10">
          {heroContent}
        </div>
      )}
    </div>
  );
};
