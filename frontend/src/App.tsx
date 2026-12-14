import React, { Suspense, useState, useEffect } from 'react';
import { AppShell } from './components/layout';
import { Alert, Button, Card } from './components/ui';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { authApi } from './api/auth';
import { getApiToken, clearApiToken } from './api/client';
import { profileApi, ProfileData } from './api/profile';
import { NotificationsProvider } from './context/NotificationsContext';
import { LoginPage } from './pages/LoginPage';

const lazyNamed = <T extends Record<string, React.ComponentType<any>>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K
) => React.lazy(() => loader().then((m) => ({ default: m[exportName] })));

const StudentDashboard = lazyNamed(() => import('./pages/StudentDashboard'), 'StudentDashboard');
const MyLeavesPage = lazyNamed(() => import('./pages/MyLeavesPage'), 'MyLeavesPage');
const ApplyLeavePage = lazyNamed(() => import('./pages/ApplyLeavePage'), 'ApplyLeavePage');
const MyOdsPage = lazyNamed(() => import('./pages/MyOdsPage'), 'MyOdsPage');
const ApplyOdPage = lazyNamed(() => import('./pages/ApplyOdPage'), 'ApplyOdPage');
const FacultyAttendancePage = lazyNamed(() => import('./pages/FacultyAttendancePage'), 'FacultyAttendancePage');
const ProfilePage = lazyNamed(() => import('./pages/ProfilePage'), 'ProfilePage');
const NotificationsPage = lazyNamed(() => import('./pages/NotificationsPage'), 'NotificationsPage');
const PendingApprovalsPage = lazyNamed(() => import('./pages/PendingApprovalsPage'), 'PendingApprovalsPage');
const AdminPage = lazyNamed(() => import('./pages/AdminPage'), 'AdminPage');
const StudentsListPage = lazyNamed(() => import('./pages/StudentsListPage'), 'StudentsListPage');
const FacultyDashboard = lazyNamed(() => import('./pages/FacultyDashboard'), 'FacultyDashboard');
const MentorDashboard = lazyNamed(() => import('./pages/MentorDashboard'), 'MentorDashboard');
const HodDashboard = lazyNamed(() => import('./pages/HodDashboard'), 'HodDashboard');

type RoleType = 'student' | 'faculty' | 'mentor' | 'hod' | 'event_coordinator' | 'admin';

export function App() {
  const [currentPath, setCurrentPath] = useState<string>(window.location.pathname || '/');
  const [userRole, setUserRole] = useState<RoleType>('student');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<ProfileData | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);

  // Restore user session on startup
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', handlePopState);

    const initAuth = async () => {
      const token = getApiToken();
      if (!token) {
        setIsAuthenticated(false);
        setIsInitialLoading(false);
        return;
      }

      try {
        const profile = await profileApi.getProfile();
        setUserProfile(profile);
        const normalizedRole = (profile.role || 'student').toLowerCase() as RoleType;
        setUserRole(normalizedRole);
        setIsAuthenticated(true);
      } catch (err) {
        clearApiToken();
        setIsAuthenticated(false);
      } finally {
        setIsInitialLoading(false);
      }
    };

    initAuth();

    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
  };

  const handleLoginSuccess = async (loginUser: { id: number; username: string; full_name: string; role: string }) => {
    try {
      const profile = await profileApi.getProfile();
      setUserProfile(profile);
      const normalizedRole = (profile.role || loginUser.role || 'student').toLowerCase() as RoleType;
      setUserRole(normalizedRole);
    } catch {
      setUserProfile({
        id: loginUser.id,
        username: loginUser.username,
        full_name: loginUser.full_name,
        email: `${loginUser.username}@permitrack.edu`,
        role: loginUser.role
      });
      setUserRole((loginUser.role || 'student').toLowerCase() as RoleType);
    } finally {
      setIsAuthenticated(true);
      navigate('/');
    }
  };

  const handleRoleSwitch = async () => {
    const targetRole = userRole === 'faculty' ? 'mentor' : 'faculty';
    try {
      await authApi.switchRole(targetRole);
    } catch (err) {
      console.error('Role switch error', err);
    }
    setUserRole(targetRole as RoleType);
    if (userProfile) {
      setUserProfile({ ...userProfile, role: targetRole });
    }
    navigate('/');
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Fallback
    } finally {
      clearApiToken();
      setUserProfile(null);
      setIsAuthenticated(false);
      navigate('/login');
    }
  };

  const renderContent = () => {
    switch (currentPath) {
      case '/my-leaves':
        return <MyLeavesPage onApplyLeaveClick={() => navigate('/apply-leave')} />;
      case '/apply-leave':
        return <ApplyLeavePage onBack={() => navigate('/my-leaves')} onSuccess={() => navigate('/my-leaves')} />;
      case '/my-ods':
        return <MyOdsPage onApplyOdClick={() => navigate('/apply-od')} />;
      case '/apply-od':
        return <ApplyOdPage onBack={() => navigate('/my-ods')} onSuccess={() => navigate('/my-ods')} />;
      case '/attendance':
        if (userRole !== 'faculty' && userRole !== 'hod') {
          return (
            <div className="max-w-2xl mx-auto py-12 space-y-4">
              <Alert type="danger" title="403 Forbidden: Access Restricted">
                Attendance marking functionality is restricted exclusively to Class Faculty members for their assigned class cohort.
              </Alert>
              <Card className="p-8 text-center space-y-4">
                <ShieldAlert className="w-12 h-12 text-danger mx-auto" />
                <h3 className="text-lg font-bold text-text-primary">Unauthorized Page Access</h3>
                <p className="text-xs text-text-muted leading-relaxed max-w-md mx-auto">
                  Administrator and Student accounts do not have permission to mark class attendance.
                </p>
                <Button variant="primary" onClick={() => navigate('/')}>
                  Return to Main Dashboard
                </Button>
              </Card>
            </div>
          );
        }
        return <FacultyAttendancePage />;
      case '/students':
        if (userRole !== 'faculty' && userRole !== 'mentor' && userRole !== 'hod' && userRole !== 'admin') {
          return (
            <div className="max-w-2xl mx-auto py-12 space-y-4">
              <Alert type="danger" title="403 Forbidden: Access Restricted">
                Student directory access is restricted to Faculty, Mentor, HOD, and Administrator accounts.
              </Alert>
              <Card className="p-8 text-center space-y-4">
                <ShieldAlert className="w-12 h-12 text-danger mx-auto" />
                <h3 className="text-lg font-bold text-text-primary">Unauthorized Page Access</h3>
                <Button variant="primary" onClick={() => navigate('/')}>
                  Return to Main Dashboard
                </Button>
              </Card>
            </div>
          );
        }
        return <StudentsListPage />;
      case '/profile':
        return <ProfilePage />;
      case '/notifications':
        return <NotificationsPage />;
      case '/pending-leaves':
        return <PendingApprovalsPage initialTab="leaves" />;
      case '/pending-ods':
        return <PendingApprovalsPage initialTab="ods" />;
      case '/admin':
      case '/admin/assign-mentor':
      case '/admin/create-user':
        if (userRole !== 'admin') {
          return (
            <div className="max-w-2xl mx-auto py-12 space-y-4">
              <Alert type="danger" title="403 Forbidden: Access Restricted">
                Administrative tools and system registry access are restricted exclusively to System Administrators.
              </Alert>
              <Card className="p-8 text-center space-y-4">
                <ShieldAlert className="w-12 h-12 text-danger mx-auto" />
                <h3 className="text-lg font-bold text-text-primary">Unauthorized Admin Page Access</h3>
                <p className="text-xs text-text-muted leading-relaxed max-w-md mx-auto">
                  Your current account role ({userRole.toUpperCase()}) does not have permission to view or use System Administrative Tools.
                </p>
                <Button variant="primary" onClick={() => navigate('/')}>
                  Return to Main Dashboard
                </Button>
              </Card>
            </div>
          );
        }
        return <AdminPage routePath={currentPath} onNavigate={navigate} />;
      default:
        if (userRole === 'admin') {
          return <AdminPage routePath={currentPath} onNavigate={navigate} />;
        }
        if (userRole === 'faculty') {
          return <FacultyDashboard onNavigate={navigate} />;
        }
        if (userRole === 'mentor') {
          return <MentorDashboard onNavigate={navigate} />;
        }
        if (userRole === 'hod') {
          return <HodDashboard onNavigate={navigate} />;
        }
        if (userRole === 'event_coordinator') {
          return <PendingApprovalsPage initialTab="ods" />;
        }
        return (
          <StudentDashboard
            userProfile={userProfile}
            onApplyLeave={() => navigate('/my-leaves')}
            onApplyOd={() => navigate('/my-ods')}
          />
        );
    }
  };

  if (isInitialLoading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="w-10 h-10 text-primary animate-spin mx-auto" />
          <p className="text-xs text-text-muted font-medium">Loading Permitrack Workspace...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <NotificationsProvider enabled={isAuthenticated} authKey={`${userProfile?.id || 0}:${userRole}`}>
      <AppShell
        userRole={userRole}
        userName={userProfile?.full_name || userProfile?.username || 'User'}
        userEmail={userProfile?.email || `${userProfile?.username || 'user'}@permitrack.edu`}
        currentPath={currentPath}
        onSwitchRole={handleRoleSwitch}
        onLogout={handleLogout}
        onNavigate={navigate}
      >
        <Suspense
          fallback={
            <div className="min-h-[40vh] flex items-center justify-center">
              <div className="text-center space-y-2">
                <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto" />
                <p className="text-xs text-text-muted font-medium">Loading view...</p>
              </div>
            </div>
          }
        >
          {renderContent()}
        </Suspense>
      </AppShell>
    </NotificationsProvider>
  );
}

export default App;
