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
import { odApi } from '../api/od';
import * as apiClient from '../api/client';
import { StudentDashboard } from '../pages/StudentDashboard';
import { MyLeavesPage } from '../pages/MyLeavesPage';
import { MyOdsPage } from '../pages/MyOdsPage';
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

  it('validates empty login submission, toggles password visibility, and supports forgot-password OTP navigation', async () => {
    const onLoginSuccess = vi.fn();
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      message: 'Login successful',
      token: 'tok-123',
      user: { id: 10, username: '310624205188', full_name: 'Pinky M', role: 'student' },
    });
    const forgotSpy = vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({
      message: 'OTP sent',
      masked_email: 'pi***@gmail.com',
    });

    render(<LoginPage onLoginSuccess={onLoginSuccess} />);

    // 1. Empty-field validation
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Permitrack/i }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/Please enter both username and password/i)).toBeTruthy();
    expect(loginSpy).not.toHaveBeenCalled();

    // 2. Password visibility toggle
    const pwdInput = screen.getByPlaceholderText('••••••••') as HTMLInputElement;
    expect(pwdInput.type).toBe('password');
    const toggleBtn = screen.getByRole('button', { name: /Show password/i });
    fireEvent.click(toggleBtn);
    expect(pwdInput.type).toBe('text');
    expect(screen.getByRole('button', { name: /Hide password/i })).toBeTruthy();

    // 3. Forgot-password flow & back to Sign In
    fireEvent.change(screen.getByPlaceholderText(/310624205188/i), { target: { value: '310624205188' } });
    fireEvent.click(screen.getByRole('button', { name: /Forgot Password\?/i }));
    expect(screen.getByRole('heading', { name: /Reset Password/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Send Verification OTP/i }));
    await waitFor(() => {
      expect(forgotSpy).toHaveBeenCalledWith('310624205188');
      expect(screen.getByRole('heading', { name: /Verify & Reset/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Back to Sign In/i }));
    expect(screen.getByRole('heading', { name: /Welcome Back/i })).toBeTruthy();

    // 4. Valid login triggers onLoginSuccess
    fireEvent.change(screen.getByPlaceholderText(/310624205188/i), { target: { value: '310624205188' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Permitrack/i }));
    await waitFor(() => {
      expect(onLoginSuccess).toHaveBeenCalledWith({
        id: 10,
        username: '310624205188',
        full_name: 'Pinky M',
        role: 'student',
      });
    });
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

  it('displays standalone Leave Days and OD Credited counts without denominator fractions on StudentDashboard', async () => {
    vi.spyOn(profileApi, 'getProfile').mockResolvedValue({
      id: 7,
      username: 'stu_7',
      full_name: 'Student Seven',
      email: 'stu7@example.com',
      role: 'student',
      roll_number: '3106240007',
      department: 'IT',
    });
    vi.spyOn(leavesApi, 'getLeaves').mockResolvedValue([
      {
        id: 19,
        start_date: '2026-12-16',
        end_date: '2026-12-17',
        is_emergency: false,
        status: 'MENTOR_APPROVED',
        reason: 'Attending medical consultation',
        applied_on: '2026-12-15 10:00',
        current_stage_label: 'Awaiting Class Faculty Review',
        timeline: [
          {
            key: 'submitted',
            title: 'Application Submitted',
            role: 'Student',
            state: 'completed',
            actor_name: 'Student Seven',
            timestamp: '15 Dec 2026, 10:00 AM IST',
            detail: 'Submitted by Student Seven',
          },
          {
            key: 'mentor',
            title: 'Mentor Review',
            role: 'Mentor',
            state: 'approved',
            actor_name: 'Dr. Siva Sakthi',
            timestamp: '15 Dec 2026, 11:30 AM IST',
            comment: 'Approved by mentor',
            detail: 'Approved by Dr. Siva Sakthi',
          },
          {
            key: 'faculty',
            title: 'Class Faculty Review',
            role: 'Class Faculty',
            state: 'current',
            actor_name: 'Prof. Arun',
            detail: 'Awaiting review from Prof. Arun',
          },
          {
            key: 'hod',
            title: 'HOD Final Approval',
            role: 'HOD',
            state: 'upcoming',
            actor_name: 'Dr. S. Maheshwari',
            detail: 'Pending after earlier stage approval',
          },
        ],
      },
    ]);
    vi.spyOn(odApi, 'getOds').mockResolvedValue([
      { id: 1, event_date: '2026-12-10', reason: 'Hackathon: Tech', status: 'PENDING', applied_on: '2026-12-01' },
      { id: 2, event_date: '2026-12-11', reason: 'Symposium: AI', status: 'APPROVED', applied_on: '2026-12-01' },
      { id: 3, event_date: '2026-12-12', reason: 'Workshop: Cloud', status: 'APPROVED', applied_on: '2026-12-01' },
    ] as any);
    vi.spyOn(leavesApi, 'getDashboard').mockResolvedValue({
      role: 'student',
      attendance: {
        present_days: 15,
        absent_days: 1,
        leave_days: 2,
        od_days: 2,
        total_working_days: 20,
        percentage: 85,
        min_required_percentage: 80,
      },
    } as any);
    vi.spyOn(leavesApi, 'getMyAttendanceCalendar').mockResolvedValue({
      records: [
        { date: '2026-12-10', status: 'PRESENT', reason: '' },
        { date: '2026-12-11', status: 'ABSENT', reason: 'Absent' },
      ],
    });

    render(<StudentDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Present Days')).toBeTruthy();
      expect(screen.getByText('15')).toBeTruthy();
    });

    const leaveCard = screen.getByText('Leave Days').parentElement!;
    expect(leaveCard.textContent).toBe('Leave Days2');
    expect(leaveCard.textContent).not.toContain('/20');

    const odCard = screen.getByText('OD Credited').parentElement!;
    expect(odCard.textContent).toBe('OD Credited2');
    expect(odCard.textContent).not.toContain('/3');

    // Calendar & Purple Pie Chart replace Attendance Overview & Notices & Rules; bottom section has single Recent Applications
    expect(screen.getByText('Attendance Calendar')).toBeTruthy();
    expect(screen.getByText('Attendance Percentage')).toBeTruthy();
    expect(screen.queryByText('Attendance Overview')).toBeNull();
    expect(screen.queryByText('Notices & Rules')).toBeNull();
    expect(screen.queryByText('Leave & OD Timeline')).toBeNull();
    expect(screen.queryByText('Request Overview')).toBeNull();

    // Clicking a detailed application opens the Flipkart-style approval journey timeline modal
    fireEvent.click(screen.getByText('Attending medical consultation'));
    await waitFor(() => {
      expect(screen.getByText('Leave Application Journey')).toBeTruthy();
      expect(screen.getByText('Approval Timeline')).toBeTruthy();
      expect(screen.getByText('Approved by Dr. Siva Sakthi')).toBeTruthy();
      expect(screen.getByText('Awaiting review from Prof. Arun')).toBeTruthy();
    });
  });

  it('shows Flipkart-style approval timeline and proof viewing inside MyLeavesPage and MyOdsPage', async () => {
    const openSpy = vi.spyOn(apiClient, 'openProtectedFile').mockResolvedValue();

    vi.spyOn(leavesApi, 'getLeaves').mockResolvedValue([
      {
        id: 31,
        start_date: '2026-12-18',
        end_date: '2026-12-19',
        is_emergency: false,
        status: 'FACULTY_APPROVED',
        reason: 'Medical leave with certificate',
        applied_on: '2026-12-14 09:30',
        current_stage_label: 'Awaiting HOD Final Approval',
        has_proof: true,
        proof_url: '/api/v1/leaves/31/proof',
        timeline: [
          { key: 'submitted', title: 'Application Submitted', role: 'Student', state: 'completed', detail: 'Submitted by Student' },
          { key: 'mentor', title: 'Mentor Review', role: 'Mentor', state: 'approved', actor_name: 'Dr. Siva Sakthi', detail: 'Approved by Dr. Siva Sakthi' },
          { key: 'faculty', title: 'Class Faculty Review', role: 'Class Faculty', state: 'approved', actor_name: 'Prof. Arun', detail: 'Approved by Prof. Arun' },
          { key: 'hod', title: 'HOD Final Approval', role: 'HOD', state: 'current', detail: 'Awaiting review from Dr. S. Maheshwari' },
        ],
      },
    ]);

    vi.spyOn(leavesApi, 'getDashboard').mockResolvedValue({
      role: 'student',
      attendance: {
        present_days: 15,
        absent_days: 1,
        leave_days: 2,
        od_days: 3,
        total_working_days: 21,
        percentage: 86,
        min_required_percentage: 80,
      },
    } as any);

    const { unmount } = render(<MyLeavesPage />);
    await waitFor(() => {
      expect(screen.getAllByText('Track Journey').length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Leave Status Overview')).toBeTruthy();
    expect(screen.getByText('Leaves Taken')).toBeTruthy();
    expect(screen.getByText('2 marked days recorded')).toBeTruthy();
    expect(screen.getByText('Leave Calendar & Logs')).toBeTruthy();
    expect(screen.queryByText('Applied Leaves')).toBeNull();
    expect(screen.queryByText('Leave Policy & Rules')).toBeNull();
    expect(screen.queryByText('Closed / Rejected')).toBeNull();
    fireEvent.click(screen.getAllByText('Track Journey')[0]);

    await waitFor(() => {
      expect(screen.getByText('Leave Application Journey')).toBeTruthy();
      expect(screen.getByText('Approval Timeline')).toBeTruthy();
      expect(screen.getByText('View Attached Proof')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('View Attached Proof'));
    expect(openSpy).toHaveBeenCalledWith('/api/v1/leaves/31/proof');
    unmount();

    vi.spyOn(odApi, 'getOds').mockResolvedValue([
      {
        id: 44,
        event_date: '2026-12-22',
        reason: 'IEEE Hackathon: Paper Presentation',
        status: 'MENTOR_APPROVED',
        applied_on: '2026-12-15 11:00',
        current_stage_label: 'Awaiting Class Faculty Review',
        has_proof: true,
        proof_url: '/api/v1/ods/44/proof',
        timeline: [
          { key: 'submitted', title: 'Application Submitted', role: 'Student', state: 'completed', detail: 'Submitted by Student' },
          { key: 'mentor', title: 'Mentor Review', role: 'Mentor', state: 'approved', actor_name: 'Dr. Siva Sakthi', detail: 'Approved by Dr. Siva Sakthi' },
          { key: 'faculty', title: 'Class Faculty Review', role: 'Class Faculty', state: 'current', detail: 'Awaiting review from Prof. Arun' },
        ],
      },
    ]);

    render(<MyOdsPage />);
    await waitFor(() => {
      expect(screen.getAllByText('Track Journey').length).toBeGreaterThan(0);
    });
    expect(screen.getByText('OD Status Overview')).toBeTruthy();
    expect(screen.getByText('ODs Taken')).toBeTruthy();
    expect(screen.getByText('3 marked days recorded')).toBeTruthy();
    expect(screen.getByText('OD Calendar & Logs')).toBeTruthy();
    expect(screen.queryByText('Applied ODs')).toBeNull();
    expect(screen.queryByText('OD Approval Stages')).toBeNull();
    expect(screen.queryByText('Rejected ODs')).toBeNull();
    fireEvent.click(screen.getAllByText('Track Journey')[0]);

    await waitFor(() => {
      expect(screen.getByText('On Duty (OD) Journey')).toBeTruthy();
      expect(screen.getByText('Approval Timeline')).toBeTruthy();
      expect(screen.getByText('View Attached Proof')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('View Attached Proof'));
    expect(openSpy).toHaveBeenCalledWith('/api/v1/ods/44/proof');
  });
});
