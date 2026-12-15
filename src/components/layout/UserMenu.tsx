import React, { useState, useRef, useEffect } from 'react';
import { User, LogOut, RefreshCw, Settings, ChevronDown } from 'lucide-react';
import { Badge } from '../ui/Badge';

export interface UserMenuProps {
  userName: string;
  userRole: 'student' | 'faculty' | 'mentor' | 'hod' | 'admin' | 'event_coordinator' | string;
  userEmail?: string;
  onSwitchRole?: () => void;
  onLogout?: () => void;
  onNavigate?: (path: string) => void;
  className?: string;
}

export const UserMenu: React.FC<UserMenuProps> = ({
  userName = 'Rajasudhan R',
  userRole = 'student',
  userEmail,
  onSwitchRole,
  onLogout = () => {},
  onNavigate,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavigate = (path: string, e: React.MouseEvent) => {
    e.preventDefault();
    setIsOpen(false);
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new Event('popstate'));
    }
  };

  const getInitial = (name: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name[0].toUpperCase();
  };

  const initial = getInitial(userName);

  return (
    <div ref={menuRef} className={`relative inline-flex items-center ${className}`}>
      {/* Trigger Pill */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="h-9 inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-[#2C2A33] hover:bg-[#373440] transition-all outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-pastel/50"
        aria-label="User profile menu"
        aria-expanded={isOpen}
      >
        {/* Avatar Circle (28px inside 36px pill = 4px equal top/left/bottom inset) */}
        <div className="w-7 h-7 rounded-full bg-primary-pastel text-hero font-bold text-[11px] flex items-center justify-center shrink-0">
          {initial}
        </div>

        {/* Single-line User Name (MAGIX Style) */}
        <span className="hidden sm:inline text-xs font-medium text-white max-w-[130px] truncate leading-none">
          {userName}
        </span>

        <ChevronDown className="w-3.5 h-3.5 text-[#A6A3B0] shrink-0" />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute top-full right-0 mt-2.5 w-60 bg-surface border border-border rounded-xl shadow-lg py-2 z-50 animate-fadeIn">
          {/* Menu User Header */}
          <div className="px-4 py-2.5 border-b border-border/60">
            <p className="text-sm font-semibold text-text-primary truncate">{userName}</p>
            {userEmail && <p className="text-xs text-text-muted truncate">{userEmail}</p>}
            <div className="mt-2">
              <Badge variant="primary" size="sm">
                {userRole.toUpperCase()}
              </Badge>
            </div>
          </div>

          {/* Actions */}
          <div className="py-1">
            <a
              href="/profile"
              onClick={(e) => handleNavigate('/profile', e)}
              className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface-elevated transition-colors"
            >
              <User className="w-4 h-4 text-primary" />
              <span>My Profile</span>
            </a>

            {(userRole === 'faculty' || userRole === 'mentor') && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  if (onSwitchRole) onSwitchRole();
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-primary hover:bg-primary-subtle transition-colors text-left"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Switch to {userRole === 'faculty' ? 'MENTOR' : 'FACULTY'}</span>
              </button>
            )}
          </div>

          {/* Logout */}
          <div className="pt-1 border-t border-border/60">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (onLogout) onLogout();
              }}
              className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-danger hover:bg-danger-subtle transition-colors text-left"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
