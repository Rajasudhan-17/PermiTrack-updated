import React from 'react';
import { Card } from './Card';

export interface StatCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  trend?: {
    text: string;
    positive?: boolean;
  };
  subtitle?: string;
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  icon,
  trend,
  subtitle,
  variant = 'neutral',
  className = '',
}) => {
  const iconVariantClasses = {
    primary: 'bg-primary-subtle text-primary',
    success: 'bg-success-subtle text-success',
    warning: 'bg-warning-subtle text-warning',
    danger: 'bg-danger-subtle text-danger',
    info: 'bg-info-subtle text-info',
    neutral: 'bg-surface-elevated text-text-secondary',
  };

  return (
    <Card hoverable className={`flex flex-col gap-3 ${className}`}>
      <div className="flex items-center justify-between">
        {icon && (
          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${iconVariantClasses[variant]}`}>
            {icon}
          </div>
        )}
        {trend && (
          <span
            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-pill ${
              trend.positive
                ? 'bg-success-pastel text-success'
                : 'bg-danger-pastel text-danger'
            }`}
          >
            {trend.text}
          </span>
        )}
      </div>

      <div className="space-y-1">
        <span className="text-xs font-medium text-text-muted block">{label}</span>
        <span className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight font-display block">
          {value}
        </span>
      </div>

      {subtitle && (
        <span className="text-[11px] text-text-muted">{subtitle}</span>
      )}
    </Card>
  );
};
