import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'mint' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  icon,
  fullWidth = false,
  disabled,
  className = '',
  ...props
}, ref) => {
  const baseClasses =
    "inline-flex items-center justify-center font-semibold rounded-pill transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary-pastel/70 disabled:opacity-50 disabled:cursor-not-allowed select-none min-h-[42px]";

  const variantClasses = {
    primary: "bg-primary-pastel text-hero hover:bg-primary-pastel-hover active:bg-[#B297F4] shadow-sm",
    secondary: "bg-surface-elevated text-text-primary hover:bg-[#EAE7F5] active:bg-[#DFDAF0] border border-border",
    outline: "bg-surface border border-border text-text-primary hover:border-primary/40 hover:bg-surface-elevated active:bg-bg-secondary",
    ghost: "text-text-secondary hover:text-text-primary hover:bg-surface-elevated active:bg-bg-secondary",
    danger: "bg-danger text-white hover:bg-[#AE2723] active:bg-[#96201D] shadow-sm",
    mint: "bg-success-pastel text-success hover:bg-[#C3DEC0] active:bg-[#B4D4B1]",
    dark: "bg-hero-elevated text-white hover:bg-hero-pill active:bg-hero border border-white/15 shadow-sm",
  };

  const sizeClasses = {
    sm: "px-3.5 py-1.5 text-xs gap-1.5 min-h-[36px]",
    md: "px-5 py-2.5 text-sm gap-2 min-h-[42px]",
    lg: "px-6 py-3 text-base gap-2.5 min-h-[48px]",
  };

  const widthClass = fullWidth ? "w-full" : "";

  return (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      className={`${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${widthClass} ${className}`}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : icon ? (
        <span className="shrink-0">{icon}</span>
      ) : null}
      <span>{children}</span>
    </button>
  );
});

Button.displayName = 'Button';
