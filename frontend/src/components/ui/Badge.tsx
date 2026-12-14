import React from 'react';

export interface BadgeProps {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  className = '',
}) => {
  const variantClasses = {
    primary: 'bg-primary-subtle text-primary border-primary-pastel',
    secondary: 'bg-surface-elevated text-text-secondary border-border',
    success: 'bg-success-pastel text-success border-[#BED9B8]',
    warning: 'bg-warning-pastel text-warning border-[#F4D0B8]',
    danger: 'bg-danger-pastel text-danger border-[#F4C2BF]',
    info: 'bg-info-pastel text-info border-[#B6DDF5]',
    neutral: 'bg-bg-secondary text-text-secondary border-border',
  };

  const sizeClasses = {
    sm: 'px-2.5 py-0.5 text-[11px] gap-1',
    md: 'px-3 py-1 text-xs gap-1.5',
  };

  return (
    <span
      className={`inline-flex items-center font-semibold rounded-pill border ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
