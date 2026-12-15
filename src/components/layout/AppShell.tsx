import React from 'react';
import { Navbar, NavbarProps, Sidebar } from './Navbar';
import { PageContainer } from './PageContainer';

export interface AppShellProps extends NavbarProps {
  children: React.ReactNode;
  containerMaxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  showFooter?: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  userRole = 'student',
  userName = 'Rajasudhan R',
  userEmail = 'rajasudhan@college.edu',
  currentPath = '/',
  onLogout,
  onSwitchRole,
  onNavigate,
  containerMaxWidth = 'xl',
  showFooter: _showFooter = true,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-bg text-text-primary antialiased relative selection:bg-primary-pastel/50 selection:text-text-primary">
      {/* Desktop Left Vertical Sidebar (Fixed Viewport-Pinned) */}
      <Sidebar
        userRole={userRole}
        userName={userName}
        userEmail={userEmail}
        currentPath={currentPath}
        onLogout={onLogout}
        onSwitchRole={onSwitchRole}
        onNavigate={onNavigate}
      />

      {/* Right Content Pane: Sticky Top Utility Header + Main Scrollable Area */}
      <div className="flex-1 min-w-0 flex flex-col lg:pl-64 relative">
        <Navbar
          userRole={userRole}
          userName={userName}
          userEmail={userEmail}
          currentPath={currentPath}
          onLogout={onLogout}
          onSwitchRole={onSwitchRole}
          onNavigate={onNavigate}
        />

        {/* Main Content Area on Soft Off-White Canvas */}
        <main className="relative z-10 flex-1 flex flex-col pb-10 overflow-x-hidden">
          <PageContainer maxWidth={containerMaxWidth}>
            {children}
          </PageContainer>
        </main>
      </div>
    </div>
  );
};
