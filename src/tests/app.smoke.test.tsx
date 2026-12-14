import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NotificationsProvider } from '../context/NotificationsContext';
import { NotificationMenu } from '../components/layout/NotificationMenu';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { StudentsListPage } from '../pages/StudentsListPage';
import { LoginPage } from '../pages/LoginPage';
import { notificationsApi, profileApi } from '../api/profile';
import { studentsApi } from '../api/students';
import { authApi } from '../api/auth';
import { adminApi } from '../api/admin';
import { leavesApi } from '../api/leaves';
import { App } from '../App';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PermiTrack frontend hardening smoke suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('deduplicates NotificationMenu fetches across multiple mounted consumers', async () => {
    const spy = vi.spyOn(notificationsApi, 'getNotifications').mockResolvedValue([
      {
        id: 'leave-1',
        title: 'Leave Approved',
        message: 'Approved by HOD',
        time: '2026-10-01 10:00',
        type: 'leave',
        unread: true,
      },
    ]);

    render(
      <NotificationsProvider enabled={true} authKey="1:student">
        <NotificationMenu />
        <NotificationMenu />
      </NotificationsProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('1')).toHaveLength(2);
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('fetches paginated students and avoids duplicate detail requests on row click', async () => {
    const pageSpy = vi.spyOn(studentsApi, 'getStudentsPage').mockResolvedValue({
      items: [
        {
          id: 42,
          username: 'st_42',
          full_name: 'Student FortyTwo',
          register_number: '3106240042',
          email: 'st42@example.com',
          department: 'IT',
          class_group: 'Year 2 A',
          attendance: {
            total_working_days: 10,
            present_days: 9,
            absent_days: 1,
            leave_days: 0,
            od_days: 0,
            percentage: 90,
          },
          leaves_count: 1,
          ods_count: 0,
        },
      ],
      pagination: { page: 1, per_page: 25, total: 1, pages: 1 },
    });

    const detailSpy = vi.spyOn(studentsApi, 'getStudentDetail').mockResolvedValue({
      student: {
        id: 42,
        full_name: 'Student FortyTwo',
        username: 'st_42',
        register_number: '3106240042',
        email: 'st42@example.com',
        department: 'IT',
        class_group: 'Year 2 A',
        mentor_name: 'Mentor A',
        faculty_name: 'Faculty A',
      },
      attendance: {
        total_working_days: 10,
        present_days: 9,
        absent_days: 1,
        leave_days: 0,
        od_days: 0,
        percentage: 90,
      },
      leaves: [],
      ods: [],
    });

    render(<StudentsListPage />);

    await waitFor(() => {
      expect(screen.getByText('Student FortyTwo')).toBeTruthy();
    });
    expect(pageSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('View Details'));

    await waitFor(() => {
      expect(screen.getByText(/Profile & History/)).toBeTruthy();
    });
    expect(detailSpy).toHaveBeenCalledTimes(1);
  });

  it('renders ErrorBoundary fallback when a child throws unexpectedly', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Crash: React.FC = () => {
      throw new Error('Boom crash');
    };

    render(
      <ErrorBoundary>
        <Crash />
      </ErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByText('Boom crash')).toBeTruthy();
    consoleSpy.mockRestore();
  });

  it('submits LoginPage credentials and surfaces authentication errors safely', async () => {
    const loginSpy = vi.spyOn(authApi, 'login').mockRejectedValue(new Error('Invalid credentials'));
    render(<LoginPage onLoginSuccess={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/310624205188/i), { target: { value: 'student1' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'wrongpass' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByText('Invalid credentials')).toBeTruthy();
    });
    expect(loginSpy).toHaveBeenCalledWith('student1', 'wrongpass');
  });

  it('routes authenticated event_coordinator on / to PendingApprovalsPage instead of StudentDashboard', async () => {
    localStorage.setItem('permitrack_api_token', 'ec-smoke-token');
    window.history.pushState({}, '', '/');

    vi.spyOn(profileApi, 'getProfile').mockResolvedValue({
      id: 77,
      username: 'ec_user',
      full_name: 'Event Coordinator',
      email: 'ec@example.com',
      role: 'event_coordinator',
    });
    vi.spyOn(notificationsApi, 'getNotifications').mockResolvedValue([]);
    const pendingSpy = vi.spyOn(leavesApi, 'getPendingQueue').mockResolvedValue({
      pending_leaves: [],
      pending_ods: [],
    });
    const dashboardSpy = vi.spyOn(leavesApi, 'getDashboard').mockResolvedValue({} as any);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Pending Workflow Approvals')).toBeTruthy();
    });
    expect(pendingSpy).toHaveBeenCalled();
    expect(dashboardSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Apply for Leave/i)).toBeNull();
  });

  it('opens Admin Create User modal and Assign Mentor tab when clicked from sidebar navigation', async () => {
    localStorage.setItem('permitrack_api_token', 'admin-smoke-token');
    window.history.pushState({}, '', '/');

    vi.spyOn(profileApi, 'getProfile').mockResolvedValue({
      id: 1,
      username: 'admin_user',
      full_name: 'System Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    vi.spyOn(notificationsApi, 'getNotifications').mockResolvedValue([]);
    vi.spyOn(adminApi, 'getStats').mockResolvedValue({
      total_users: 1,
      total_students: 0,
      total_faculty: 0,
      total_departments: 0,
      total_classes: 0,
      total_leaves: 0,
      total_ods: 0,
    });
    vi.spyOn(adminApi, 'getUsersPage').mockResolvedValue({
      items: [],
      pagination: { page: 1, per_page: 25, total: 0, pages: 1 },
    });
    vi.spyOn(adminApi, 'getUsers').mockResolvedValue([]);
    vi.spyOn(adminApi, 'getDepartments').mockResolvedValue([]);
    vi.spyOn(adminApi, 'getClasses').mockResolvedValue([]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Administration & Registry')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('link', { name: 'Create User' }));
    await waitFor(() => {
      expect(screen.getByText('Create New User Account')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('link', { name: 'Assign Mentor' }));
    await waitFor(() => {
      expect(screen.getByText('Assign Student Mentor')).toBeTruthy();
    });
    expect(screen.queryByText('Create New User Account')).toBeNull();
  });
});
