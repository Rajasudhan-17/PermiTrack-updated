import React from 'react';

export interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info';
  children?: React.ReactNode;
  className?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  value,
  max = 100,
  size = 80,
  strokeWidth = 10,
  variant = 'primary',
  children,
  className = '',
}) => {
  const percentage = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  const strokeColors = {
    primary: '#CBB6F8',
    success: '#9ED298',
    warning: '#F5C49F',
    danger: '#F29D9A',
    info: '#9AD6F5',
  };

  return (
    <div className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        {/* Charcoal Base Ring Track (MAGIX Donut Look) */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#232128"
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        {/* Pastel Progress Arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColors[variant]}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="transparent"
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <div className="absolute flex flex-col items-center justify-center text-center">
        {children || (
          <span className="text-sm font-bold text-text-primary font-display">{Math.round(percentage)}%</span>
        )}
      </div>
    </div>
  );
};
