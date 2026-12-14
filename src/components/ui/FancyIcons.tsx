import React from 'react';

export interface FancyIconProps {
  className?: string;
}

/**
 * Fancy layered duotone Calendar + Leaf emblem for Leave navigation and stats.
 */
export const FancyLeaveIcon: React.FC<FancyIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="3.25"
      y="4.75"
      width="17.5"
      height="16"
      rx="4"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.7"
    />
    <path
      d="M3.25 8.75C3.25 6.54 5.04 4.75 7.25 4.75H16.75C18.96 4.75 20.75 6.54 20.75 8.75V9.5H3.25V8.75Z"
      fill="currentColor"
      fillOpacity="0.26"
    />
    <path
      d="M8 2.75V5.75M16 2.75V5.75"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <path
      d="M8.75 17C8.75 13.75 11.4 11.75 15.25 11.75C15.25 15.35 12.6 17.5 8.75 17Z"
      fill="currentColor"
      fillOpacity="0.3"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinejoin="round"
    />
    <path
      d="M8.75 17L12.5 14"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Fancy layered duotone Credential Pass + Spark emblem for On Duty (OD).
 */
export const FancyOdIcon: React.FC<FancyIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="3"
      y="6"
      width="18"
      height="14.5"
      rx="3.75"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.7"
    />
    <path
      d="M9.5 6V4.75C9.5 3.78 10.28 3 11.25 3H12.75C13.72 3 14.5 3.78 14.5 4.75V6"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M9 10.25L9.75 12.5L12 13.25L9.75 14L9 16.25L8.25 14L6 13.25L8.25 12.5L9 10.25Z"
      fill="currentColor"
      fillOpacity="0.34"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M14 11.5H17.5M14 15H16.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Fancy layered duotone Schedule Compose + Plus Badge icon for Apply Leave.
 */
export const FancyApplyLeaveIcon: React.FC<FancyIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M12.25 19.75H6.75C4.82 19.75 3.25 18.18 3.25 16.25V7.75C3.25 5.82 4.82 4.25 6.75 4.25H16.25C18.18 4.25 19.75 5.82 19.75 7.75V11.25"
      fill="currentColor"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M7.75 2.5V5.5M15.25 2.5V5.5M7 9.5H15.5M7 13H11.5"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
    />
    <circle
      cx="17.25"
      cy="17.25"
      r="4.25"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.65"
    />
    <path
      d="M17.25 15.35V19.15M15.35 17.25H19.15"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Fancy layered duotone Dispatch Jet + Sparkle icon for Apply OD.
 */
export const FancyApplyOdIcon: React.FC<FancyIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M20.5 3.5L13.9 20.25L10.35 13.65L3.75 10.1L20.5 3.5Z"
      fill="currentColor"
      fillOpacity="0.2"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path
      d="M20.2 3.8L10.45 13.55"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
    />
    <path
      d="M5.5 16L6.15 17.6L7.75 18.25L6.15 18.9L5.5 20.5L4.85 18.9L3.25 18.25L4.85 17.6L5.5 16Z"
      fill="currentColor"
      fillOpacity="0.35"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
  </svg>
);
