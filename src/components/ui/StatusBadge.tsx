import React from 'react';
import { CheckCircle2, Clock, XCircle, RefreshCw, MinusCircle, FileText } from 'lucide-react';

export type StatusType =
  | 'APPROVED'
  | 'PENDING'
  | 'REJECTED'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'MENTOR_APPROVED'
  | 'FACULTY_APPROVED'
  | 'EVENT_COORDINATOR_APPROVED'
  | 'CANCELLED'
  | 'COMPLETED'
  | string;

export interface StatusBadgeProps {
  status: StatusType;
  showIcon?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  showIcon = true,
  size = 'md',
  className = '',
}) => {
  const normalizedStatus = (status || '').toUpperCase().trim();

  let config = {
    label: normalizedStatus.replace(/_/g, ' '),
    bg: 'bg-surface-elevated',
    text: 'text-text-secondary',
    border: 'border-border',
    icon: <Clock className="w-3.5 h-3.5" />,
  };

  switch (normalizedStatus) {
    case 'APPROVED':
    case 'COMPLETED':
      config = {
        label: normalizedStatus === 'COMPLETED' ? 'COMPLETED' : 'APPROVED',
        bg: 'bg-success-pastel',
        text: 'text-success',
        border: 'border-[#BED9B8]',
        icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      };
      break;
    case 'PENDING':
      config = {
        label: 'PENDING',
        bg: 'bg-warning-pastel',
        text: 'text-warning',
        border: 'border-[#F4D0B8]',
        icon: <Clock className="w-3.5 h-3.5" />,
      };
      break;
    case 'REJECTED':
      config = {
        label: 'REJECTED',
        bg: 'bg-danger-pastel',
        text: 'text-danger',
        border: 'border-[#F4C2BF]',
        icon: <XCircle className="w-3.5 h-3.5" />,
      };
      break;
    case 'MENTOR_APPROVED':
    case 'FACULTY_APPROVED':
    case 'UNDER_REVIEW':
      config = {
        label: normalizedStatus.replace(/_/g, ' '),
        bg: 'bg-primary-subtle',
        text: 'text-primary',
        border: 'border-primary-pastel',
        icon: <RefreshCw className="w-3.5 h-3.5" />,
      };
      break;
    case 'EVENT_COORDINATOR_APPROVED':
    case 'SUBMITTED':
      config = {
        label: normalizedStatus === 'SUBMITTED' ? 'SUBMITTED' : 'EC APPROVED',
        bg: 'bg-info-pastel',
        text: 'text-info',
        border: 'border-[#B6DDF5]',
        icon: <FileText className="w-3.5 h-3.5" />,
      };
      break;
    case 'CANCELLED':
      config = {
        label: 'CANCELLED',
        bg: 'bg-bg-secondary',
        text: 'text-text-muted',
        border: 'border-border',
        icon: <MinusCircle className="w-3.5 h-3.5" />,
      };
      break;
  }

  const sizeClasses = {
    sm: 'px-2.5 py-0.5 text-[10px] gap-1 tracking-wide',
    md: 'px-3 py-1 text-[11px] gap-1.5 tracking-wide',
    lg: 'px-3.5 py-1.5 text-xs gap-2 tracking-wide',
  };

  return (
    <span
      className={`inline-flex items-center font-bold rounded-pill border ${config.bg} ${config.text} ${config.border} ${sizeClasses[size]} ${className}`}
    >
      {showIcon && <span className="shrink-0">{config.icon}</span>}
      <span>{config.label}</span>
    </span>
  );
};
