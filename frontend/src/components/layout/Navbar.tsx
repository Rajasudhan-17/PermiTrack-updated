import React, { useState } from 'react';
import {
  LayoutDashboard,
  PlusCircle,
  FileCheck,
  CheckSquare,
  Clock,
  Users,
  Shield,
  Search,
  Menu,
  Bell,
  User,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import {
  FancyLeaveIcon,
  FancyOdIcon,
  FancyApplyLeaveIcon,
  FancyApplyOdIcon,
} from '../ui/FancyIcons';
import { NotificationMenu } from './NotificationMenu';
import { UserMenu } from './UserMenu';
import { MobileDrawer } from './MobileDrawer';

export interface NavbarProps {
  userRole?: 'student' | 'faculty' | 'mentor' | 'hod' | 'admin' | 'event_coordinator' | string;
  userName?: string;
  userEmail?: string;
  currentPath?: string;
  onLogout?: () => void;
  onSwitchRole?: () => void;
  onNavigate?: (path: string) => void;
}

interface SidebarNavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: boolean;
}

const getInitials = (name: string) => {
  const parts = (name || 'U').trim().split(/\s+/);
  return parts.length >= 2
    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    : (parts[0]?.[0] || 'U').toUpperCase();
};

const formatRoleLabel = (role: string) =>
  (role || 'student').replace(/_/g, ' ');

export const Sidebar: React.FC<NavbarProps> = ({
  userRole = 'student',
  userName = 'Rajasudhan R',
  userEmail = 'rajasudhan@college.edu',
  currentPath = '/',
  onLogout,
  onSwitchRole,
  onNavigate,
}) => {
  const isActive = (path: string, matchPrefix = false) => {
    if (path === '/') return currentPath === '/' || currentPath === '/dashboard';
    return matchPrefix ? currentPath.startsWith(path) : currentPath === path;
  };

  const handleNavigate = (path: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new Event('popstate'));
    }
  };

  const navItems: SidebarNavItem[] = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  ];

  if (userRole === 'student') {
    navItems.push(
      { label: 'Leaves', path: '/my-leaves', icon: FancyLeaveIcon },
      { label: 'On Duty', path: '/my-ods', icon: FancyOdIcon },
      { label: 'Apply Leave', path: '/apply-leave', icon: FancyApplyLeaveIcon },
      { label: 'Apply OD', path: '/apply-od', icon: FancyApplyOdIcon }
    );
  }

  if (
    userRole === 'faculty' ||
    userRole === 'mentor' ||
    userRole === 'hod' ||
    userRole === 'admin'
  ) {
    navItems.push({ label: 'Students', path: '/students', icon: Users });
  }

  if (
    userRole === 'faculty' ||
    userRole === 'mentor' ||
    userRole === 'hod' ||
    userRole === 'event_coordinator'
  ) {
    navItems.push(
      { label: 'Pending Leaves', path: '/pending-leaves', icon: Clock },
      { label: 'Pending ODs', path: '/pending-ods', icon: FileCheck }
    );
  }

  if (userRole === 'faculty') {
    navItems.push(
      { label: 'Attendance', path: '/attendance', icon: CheckSquare },
      { label: 'Leaves', path: '/my-leaves', icon: FancyLeaveIcon }
    );
  }

  if (userRole === 'admin') {
    navItems.push(
      { label: 'Admin Control Center', path: '/admin', icon: Shield },
      { label: 'Assign Mentor', path: '/admin/assign-mentor', icon: Users },
      { label: 'Create User', path: '/admin/create-user', icon: PlusCircle }
    );
  }

  const accountItems: SidebarNavItem[] = [
    { label: 'Notifications', path: '/notifications', icon: Bell },
    { label: 'My Profile', path: '/profile', icon: User },
  ];

  const renderLink = (item: SidebarNavItem) => {
    const active = isActive(item.path, item.matchPrefix);
    const Icon = item.icon;
    return (
      <a
        key={item.path}
        href={item.path}
        onClick={(e) => handleNavigate(item.path, e)}
        className={`group w-full px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all flex items-center gap-3 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-pastel/60 ${
          active
            ? 'bg-[#312F38] text-white shadow-sm'
            : 'text-[#9C99A6] hover:text-white hover:bg-[#2A2831]'
        }`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 transition-colors ${
            active ? 'text-primary-pastel' : 'text-[#8C8996] group-hover:text-white'
          }`}
        />
        <span className="truncate">{item.label}</span>
        {active && (
          <span
            aria-hidden="true"
            className="ml-auto w-1.5 h-1.5 rounded-full bg-primary-pastel shrink-0"
          />
        )}
      </a>
    );
  };

  return (
    <aside
      aria-label="Primary Sidebar Navigation"
      className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 sticky top-0 h-screen bg-hero border-r border-white/[0.07] z-30 select-none"
    >
      {/* Sidebar Top Brand */}
      <div className="h-16 px-5 flex items-center gap-3 border-b border-white/[0.07] shrink-0">
        <a
          href="/"
          onClick={(e) => handleNavigate('/', e)}
          className="flex items-center gap-3 group min-w-0 outline-none focus:outline-none"
        >
          <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center p-1 shadow-sm group-hover:scale-105 transition-transform shrink-0">
            <img
              src="/static/logo.png"
              alt="Permitrack Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-bold text-[15px] text-white tracking-[0.09em] font-display whitespace-nowrap">
            PERMITRACK
          </span>
        </a>
      </div>

      {/* Scrollable Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-5 space-y-6">
        <div className="space-y-1">
          <div className="px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7D7A87]">
            Navigation
          </div>
          {navItems.map(renderLink)}
        </div>

        <div className="space-y-1 pt-2 border-t border-white/[0.06]">
          <div className="px-3.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7D7A87]">
            Account
          </div>
          {accountItems.map(renderLink)}
        </div>
      </nav>

      {/* Bottom User Card & Session Actions */}
      <div className="p-3.5 border-t border-white/[0.07] shrink-0 space-y-2.5 bg-[#1D1B22]">
        <a
          href="/profile"
          onClick={(e) => handleNavigate('/profile', e)}
          className="flex items-center gap-3 px-2.5 py-2 rounded-xl bg-[#27252E] hover:bg-[#302E38] border border-white/[0.06] transition-colors outline-none"
        >
          <div className="w-8 h-8 rounded-full bg-primary-pastel text-text-primary flex items-center justify-center text-xs font-bold shrink-0">
            {getInitials(userName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <div className="text-xs font-semibold text-white truncate">{userName}</div>
              <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-[#312F38] text-primary-pastel shrink-0">
                {formatRoleLabel(userRole)}
              </span>
            </div>
            <div className="text-[11px] text-[#9C99A6] truncate">{userEmail}</div>
          </div>
        </a>

        <div className="flex items-center gap-2">
          {(userRole === 'faculty' || userRole === 'mentor') && onSwitchRole && (
            <button
              type="button"
              onClick={onSwitchRole}
              className="flex-1 px-2.5 py-2 rounded-xl bg-[#2C2A33] hover:bg-[#373440] text-[11px] font-semibold text-[#D6D3DF] hover:text-white flex items-center justify-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-primary-pastel" />
              <span>Switch</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="flex-1 px-2.5 py-2 rounded-xl bg-[#31262B] hover:bg-[#3F2D33] text-[11px] font-semibold text-[#FBDAD8] flex items-center justify-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

export const Navbar: React.FC<NavbarProps> = ({
  userRole = 'student',
  userName = 'Rajasudhan R',
  userEmail = 'rajasudhan@college.edu',
  onLogout,
  onSwitchRole,
  onNavigate,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavigate = (path: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new Event('popstate'));
    }
  };

  const quickSearchTarget =
    userRole === 'student'
      ? '/my-leaves'
      : userRole === 'event_coordinator'
      ? '/pending-ods'
      : '/students';

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-white/[0.07] bg-hero transition-colors">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between lg:justify-end gap-4">
          {/* Mobile Brand */}
          <a
            href="/"
            onClick={(e) => handleNavigate('/', e)}
            className="flex lg:hidden items-center gap-2.5 group shrink-0 outline-none focus:outline-none"
          >
            <div className="w-7 h-7 rounded-full bg-white flex items-center justify-center p-1 shadow-sm group-hover:scale-105 transition-transform">
              <img
                src="/static/logo.png"
                alt="Permitrack Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-bold text-sm text-white tracking-[0.08em] font-display">
              PERMITRACK
            </span>
          </a>

          {/* Right Utility Actions (shared NotificationMenu + Desktop Search/UserMenu + Mobile Menu Toggler) */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={(e) => handleNavigate(quickSearchTarget, e)}
              aria-label="Quick search directory"
              className="hidden lg:inline-flex w-9 h-9 rounded-full bg-[#2C2A33] hover:bg-[#373440] text-[#C8C5D2] hover:text-white items-center justify-center transition-colors outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-pastel/60 shrink-0"
            >
              <Search className="w-4 h-4" />
            </button>

            <NotificationMenu />

            <div className="hidden lg:inline-flex items-center">
              <UserMenu
                userName={userName}
                userRole={userRole}
                userEmail={userEmail}
                onLogout={onLogout}
                onSwitchRole={onSwitchRole}
                onNavigate={onNavigate}
              />
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2.5 rounded-full bg-[#2C2A33] text-white/85 hover:text-white hover:bg-[#373440] transition-colors outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-pastel/50 min-h-[42px] min-w-[42px] flex items-center justify-center"
              aria-label="Open Mobile Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      <MobileDrawer
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        userRole={userRole}
        userName={userName}
        userEmail={userEmail}
        onLogout={onLogout}
        onSwitchRole={onSwitchRole}
        onNavigate={onNavigate}
      />
    </>
  );
};
