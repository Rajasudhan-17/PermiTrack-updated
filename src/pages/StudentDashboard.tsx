import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Paperclip,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  FancyLeaveIcon,
  FancyOdIcon,
  FancyApplyLeaveIcon,
  FancyApplyOdIcon,
} from '../components/ui/FancyIcons';
import {
  Button,
  Card,
  StatusBadge,
  Badge,
  ProgressRing,
  EmptyState,
  Modal,
  Toast,
  Input,
  Select,
  Textarea,
  FileUpload,
} from '../components/ui';
import { RequestJourneyModal, JourneyRequestItem } from '../components/RequestJourneyModal';
import type { AttendanceCalendarRecord, RequestTimelineStep } from '../api/leaves';

export interface RequestItem {
  id: string | number;
  rawId?: number | string;
  type: 'leave' | 'od';
  title: string;
  startDate: string;
  endDate?: string;
  appliedOn: string;
  status: string;
  currentStage: string;
  reason: string;
  reviewComment?: string | null;
  reviewedOn?: string | null;
  reviewerName?: string | null;
  hasProof?: boolean;
  proofUrl?: string | null;
  timeline?: RequestTimelineStep[];
}

export interface ActivityFeedItem {
  id: string | number;
  title: string;
  timestamp: string;
  type: 'leave_approved' | 'od_approved' | 'leave_submitted' | 'od_submitted' | 'attendance_updated';
}

export interface StudentDashboardProps {
  user?: {
    name: string;
    email: string;
    rollNumber?: string;
    department?: string;
    semester?: string;
    leaveBalance?: number;
  };
  attendanceData?: {
    presentDays: number;
    absentDays: number;
    leaveDays?: number;
    odDays?: number;
    totalWorkingDays: number;
    minRequiredPercentage: number;
  };
  leaveSummaryData?: {
    totalAllowed: number;
    used: number;
    casualUsed: number;
    medicalUsed: number;
  };
  odSummaryData?: {
    approved: number;
    pending: number;
    rejected: number;
  };
  requestsData?: RequestItem[];
  activityData?: ActivityFeedItem[];
  onApplyLeave?: () => void;
  onApplyOd?: () => void;
  userProfile?: ProfileData | null;
}

import { profileApi, ProfileData } from '../api/profile';
import { leavesApi } from '../api/leaves';
import { odApi } from '../api/od';

export const StudentDashboard: React.FC<StudentDashboardProps> = (props) => {
  const [userState, setUserState] = useState({
    name: props.user?.name || '',
    email: props.user?.email || '',
    rollNumber: props.user?.rollNumber || '',
    department: props.user?.department || '',
    semester: props.user?.semester || 'Semester 6',
  });

  const [fetchedAttendance, setFetchedAttendance] = useState<{
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    odDays: number;
    totalWorkingDays: number;
    minRequiredPercentage: number;
  } | null>(
    props.attendanceData
      ? {
          presentDays: props.attendanceData.presentDays,
          absentDays: props.attendanceData.absentDays,
          leaveDays: props.attendanceData.leaveDays || 0,
          odDays: props.attendanceData.odDays || 0,
          totalWorkingDays: props.attendanceData.totalWorkingDays,
          minRequiredPercentage: props.attendanceData.minRequiredPercentage,
        }
      : null
  );

  const [requests, setRequests] = useState<RequestItem[]>(props.requestsData || []);
  const [calendarRecords, setCalendarRecords] = useState<AttendanceCalendarRecord[]>([]);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);
  const [applicationFilter, setApplicationFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [selectedJourneyRequest, setSelectedJourneyRequest] = useState<JourneyRequestItem | null>(null);

  const [applyLeaveModal, setApplyLeaveModal] = useState(false);
  const [applyOdModal, setApplyOdModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Form fields
  const [leaveStartDate, setLeaveStartDate] = useState('');
  const [leaveEndDate, setLeaveEndDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveCategory, setLeaveCategory] = useState('casual');
  const [leaveProofFile, setLeaveProofFile] = useState<File | null>(null);

  const [odTitle, setOdTitle] = useState('');
  const [odDate, setOdDate] = useState('');
  const [odPurpose, setOdPurpose] = useState('');
  const [odProofFile, setOdProofFile] = useState<File | null>(null);

  const applyProfile = (profileData: ProfileData | null | undefined) => {
    if (!profileData) return;
    setUserState({
      name: profileData.full_name || profileData.username,
      email: profileData.email,
      rollNumber: profileData.roll_number || profileData.username,
      department: profileData.department || 'Academic Department',
      semester: 'Semester 6',
    });
  };

  useEffect(() => {
    if (props.userProfile) {
      applyProfile(props.userProfile);
    }
  }, [props.userProfile]);

  const loadDashboardData = async () => {
    try {
      const [profileData, leavesData, odsData, dashboardData, calendarData] = await Promise.all([
        props.userProfile ? Promise.resolve(props.userProfile) : profileApi.getProfile().catch(() => null),
        leavesApi.getLeaves().catch(() => []),
        odApi.getOds().catch(() => []),
        leavesApi.getDashboard().catch(() => null),
        leavesApi.getMyAttendanceCalendar().catch(() => ({ records: [] })),
      ]);

      if (dashboardData?.attendance) {
        setFetchedAttendance({
          presentDays: dashboardData.attendance.present_days,
          absentDays: dashboardData.attendance.absent_days,
          leaveDays: dashboardData.attendance.leave_days || 0,
          odDays: dashboardData.attendance.od_days || 0,
          totalWorkingDays: dashboardData.attendance.total_working_days,
          minRequiredPercentage: dashboardData.attendance.min_required_percentage ?? 80,
        });
      }

      const calList = calendarData?.records || [];
      setCalendarRecords(calList);
      if (calList.length > 0) {
        const now = new Date();
        const curPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const hasCurrentMonth = calList.some((r) => r.date.startsWith(curPrefix));
        if (!hasCurrentMonth) {
          const latest = calList[calList.length - 1].date;
          const [y, m] = latest.split('-').map(Number);
          if (y && m) {
            setCalendarMonth(new Date(y, m - 1, 1));
          }
        }
      }

      applyProfile(profileData);

      const combinedRequests: RequestItem[] = [];

      (leavesData || []).forEach((l: any) => {
        combinedRequests.push({
          id: `L-${l.id}`,
          rawId: l.id,
          type: 'leave',
          title: l.is_emergency ? 'Emergency Leave' : 'Academic Leave',
          startDate: l.start_date,
          endDate: l.end_date,
          appliedOn: l.applied_on || 'N/A',
          status: l.status,
          currentStage: l.current_stage_label || `Status: ${l.status}`,
          reason: l.reason,
          reviewComment: l.review_comment || null,
          reviewedOn: l.reviewed_on || null,
          reviewerName: l.reviewer_name || null,
          hasProof: Boolean(l.has_proof),
          proofUrl: l.proof_url || (l.has_proof ? `/api/v1/leaves/${l.id}/proof` : null),
          timeline: l.timeline,
        });
      });

      (odsData || []).forEach((o: any) => {
        combinedRequests.push({
          id: `OD-${o.id}`,
          rawId: o.id,
          type: 'od',
          title: o.reason.includes(':') ? o.reason.split(':')[0] : 'Academic On Duty',
          startDate: o.event_date,
          appliedOn: o.applied_on || 'N/A',
          status: o.status,
          currentStage: o.current_stage_label || `Status: ${o.status}`,
          reason: o.reason.includes(':') ? o.reason.split(':').slice(1).join(':').trim() : o.reason,
          reviewComment: o.review_comment || null,
          reviewedOn: o.reviewed_on || null,
          reviewerName: o.reviewer_name || null,
          hasProof: Boolean(o.has_proof),
          proofUrl: o.proof_url || (o.has_proof ? `/api/v1/ods/${o.id}/proof` : null),
          timeline: o.timeline,
        });
      });

      combinedRequests.sort((a, b) => (b.appliedOn || '').localeCompare(a.appliedOn || ''));
      setRequests(combinedRequests);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const user = userState;
  const attendanceData = fetchedAttendance || props.attendanceData || {
    presentDays: 0,
    absentDays: 0,
    leaveDays: 0,
    odDays: 0,
    totalWorkingDays: 0,
    minRequiredPercentage: 80,
  };
  const requestsData = requests;

  // Time Greeting
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Calculated Attendance Metrics (Present + OD counts towards percentage)
  const { presentDays, absentDays, odDays, totalWorkingDays, minRequiredPercentage } = attendanceData;
  const effectivePresentDays = presentDays + (odDays || 0);
  const attendancePercentage = totalWorkingDays > 0 ? Math.round((effectivePresentDays / totalWorkingDays) * 100) : 100;
  const percentageDifference = attendancePercentage - minRequiredPercentage;
  const isGoodStanding = attendancePercentage >= minRequiredPercentage;

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveStartDate || !leaveEndDate || !leaveReason) return;
    try {
      await leavesApi.createLeave({
        start_date: leaveStartDate,
        end_date: leaveEndDate,
        reason: leaveReason,
        is_emergency: leaveCategory === 'emergency',
        proof: leaveProofFile,
      });
      setApplyLeaveModal(false);
      setToastMessage('Your leave application has been submitted successfully.');
      setLeaveStartDate('');
      setLeaveEndDate('');
      setLeaveReason('');
      setLeaveProofFile(null);
      if (props.onApplyLeave) {
        props.onApplyLeave();
      } else {
        void loadDashboardData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to submit leave');
    }
  };

  const handleOdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!odDate || !odPurpose) return;
    try {
      await odApi.createOd({
        event_date: odDate,
        reason: odTitle ? `${odTitle}: ${odPurpose}` : odPurpose,
        proof: odProofFile,
      });
      setApplyOdModal(false);
      setToastMessage('Your OD request has been submitted successfully.');
      setOdTitle('');
      setOdDate('');
      setOdPurpose('');
      setOdProofFile(null);
      if (props.onApplyOd) {
        props.onApplyOd();
      } else {
        void loadDashboardData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to submit OD');
    }
  };

  const absentPct = totalWorkingDays > 0 ? Math.max(0, 100 - attendancePercentage) : 0;

  const filteredRequests = useMemo(() => {
    if (applicationFilter === 'pending') {
      return requestsData.filter((r) => !['APPROVED', 'REJECTED'].includes(String(r.status).toUpperCase()));
    }
    if (applicationFilter === 'approved') {
      return requestsData.filter((r) => String(r.status).toUpperCase() === 'APPROVED');
    }
    if (applicationFilter === 'rejected') {
      return requestsData.filter((r) => String(r.status).toUpperCase() === 'REJECTED');
    }
    return requestsData;
  }, [requestsData, applicationFilter]);

  const calendarByDate = useMemo(() => {
    const map: Record<string, AttendanceCalendarRecord> = {};
    for (const rec of calendarRecords) {
      map[rec.date] = rec;
    }
    return map;
  }, [calendarRecords]);

  const calendarMeta = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel = calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

    let presentCount = 0;
    let absentCount = 0;
    let odCount = 0;
    let leaveCount = 0;
    for (const rec of calendarRecords) {
      if (!rec.date.startsWith(monthPrefix)) continue;
      if (rec.status === 'PRESENT') presentCount++;
      else if (rec.status === 'ABSENT') absentCount++;
      else if (rec.status === 'OD') odCount++;
      else if (rec.status === 'LEAVE') leaveCount++;
    }

    const cells: Array<{ day: number | null; dateStr?: string; record?: AttendanceCalendarRecord }> = [];
    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push({ day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateStr, record: calendarByDate[dateStr] });
    }
    return { monthLabel, cells, presentCount, absentCount, odCount, leaveCount };
  }, [calendarMonth, calendarRecords, calendarByDate]);

  const todayDateStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  const pieSlices = useMemo(() => {
    const leaveCount = attendanceData.leaveDays || 0;
    const odCount = odDays || 0;
    const raw = [
      { key: 'present', label: 'Present', count: presentDays, color: '#5D3EC1' },
      { key: 'od', label: 'On Duty', count: odCount, color: '#9871E8' },
      { key: 'leave', label: 'Leave', count: leaveCount, color: '#CBB6F8' },
      { key: 'absent', label: 'Absent', count: absentDays, color: '#2F2C36' },
    ];
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;
    return {
      radius,
      circumference,
      items: raw.map((slice) => {
        const ratio = totalWorkingDays > 0 ? slice.count / totalWorkingDays : 0;
        const pct = totalWorkingDays > 0 ? Math.round(ratio * 100) : 0;
        const length = ratio * circumference;
        const offset = -cumulative;
        cumulative += length;
        return { ...slice, pct, length, offset };
      }),
    };
  }, [presentDays, absentDays, odDays, attendanceData.leaveDays, totalWorkingDays]);

  const formatDurationDays = (startDate: string, endDate?: string) => {
    if (!endDate || endDate === startDate) return '1 Day';
    const s = new Date(startDate);
    const e = new Date(endDate);
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? `${diff} Days` : '1 Day';
  };

  return (
    <div className="space-y-6">

      {/* 1. DARK HERO GREETING HEADER (Screenshot 1 MAGIX Style) */}
      <div className="relative z-0 bg-hero text-white -mx-4 sm:-mx-6 lg:-mx-8 -mt-4 sm:-mt-6 lg:-mt-8 px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-20 sm:pb-24 mb-[-48px] sm:mb-[-56px]">
        <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-screen bg-hero -z-10" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm sm:text-base text-[#A6A3B0] font-normal">
              Hello {user.name},
            </p>
            <h1 className="text-2xl sm:text-[32px] font-bold text-white font-display tracking-tight capitalize">
              {getGreeting()}
            </h1>
            <p className="text-xs text-[#A6A3B0] pt-1">
              {user.department} • Roll No: {user.rollNumber}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              variant="primary"
              size="md"
              icon={<FancyApplyLeaveIcon className="w-4 h-4" />}
              onClick={() => setApplyLeaveModal(true)}
            >
              Apply Leave
            </Button>
            <Button
              variant="dark"
              size="md"
              icon={<FancyApplyOdIcon className="w-4 h-4 text-info-pastel" />}
              onClick={() => setApplyOdModal(true)}
            >
              Apply OD
            </Button>
          </div>
        </div>
      </div>

      {/* ROW 1: 5 OVERLAPPING KPI CARDS (Screenshot 1 Layout) */}
      <div className="relative z-10 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-primary-subtle text-primary flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Present Days</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {presentDays}
              <span className="text-base font-normal text-text-muted">/{totalWorkingDays}</span>
            </span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-info-subtle text-info flex items-center justify-center">
            <FancyLeaveIcon className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Leave Days</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {attendanceData.leaveDays || 0}
            </span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-success-subtle text-success flex items-center justify-center">
            <FancyOdIcon className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">OD Credited</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {odDays || 0}
            </span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-warning-subtle text-warning flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Attendance Rate</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {attendancePercentage}%
            </span>
          </div>
        </Card>

        {/* 5th Card: Donut Ring + 2-Dot Legend (Exact Screenshot 1 Card 5) */}
        <Card hoverable className="col-span-2 md:col-span-1 p-4 sm:p-5 flex items-center justify-between gap-3">
          <ProgressRing
            value={attendancePercentage}
            variant={isGoodStanding ? 'primary' : 'danger'}
            size={84}
            strokeWidth={9}
          >
            <span className="text-sm font-bold text-text-primary font-display leading-none">{totalWorkingDays}</span>
            <span className="text-[9px] text-text-muted mt-0.5">Days</span>
          </ProgressRing>
          <div className="space-y-2 text-[11px]">
            <div className="flex items-start gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary-pastel mt-1 shrink-0" />
              <div>
                <div className="font-bold text-text-primary">{attendancePercentage}%</div>
                <div className="text-text-muted leading-tight">Present</div>
              </div>
            </div>
            <div className="flex items-start gap-1.5">
              <span className="w-2 h-2 rounded-full bg-hero mt-1 shrink-0" />
              <div>
                <div className="font-bold text-text-primary">{absentPct}%</div>
                <div className="text-text-muted leading-tight">Absent</div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* ROW 2: ATTENDANCE CALENDAR + PURPLE ATTENDANCE PIE CHART */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* Left (7 cols): Monthly Attendance Calendar (Present / Absent / OD / Leave) */}
        <Card className="lg:col-span-7 p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-text-primary">Attendance Calendar</h3>
              <p className="text-[11px] text-text-muted mt-0.5">{calendarMeta.monthLabel}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                }
                className="p-1.5 rounded-lg border border-border text-text-secondary hover:bg-surface-elevated transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedCalendarDate(todayDateStr);
                }}
                className="px-2.5 py-1 rounded-pill border border-border text-[11px] font-semibold text-text-primary hover:bg-surface-elevated transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                }
                className="p-1.5 rounded-lg border border-border text-text-secondary hover:bg-surface-elevated transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Calendar Legend */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-success" /> Present ({calendarMeta.presentCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-danger" /> Absent ({calendarMeta.absentCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-primary" /> OD ({calendarMeta.odCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-warning" /> Leave ({calendarMeta.leaveCount})
            </span>
          </div>

          {/* Calendar Grid */}
          <div>
            <div className="grid grid-cols-7 gap-1.5 mb-1.5">
              {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((wd) => (
                <div key={wd} className="text-center text-[10px] font-bold text-text-muted py-1">
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarMeta.cells.map((cell, idx) => {
                if (!cell.day || !cell.dateStr) {
                  return <div key={`empty-${idx}`} className="h-10 sm:h-11 rounded-lg" />;
                }
                const status = cell.record?.status;
                const isToday = cell.dateStr === todayDateStr;
                const isSelected = cell.dateStr === selectedCalendarDate;

                const statusStyles =
                  status === 'PRESENT'
                    ? 'bg-success-pastel/85 text-success border-success/35 font-bold'
                    : status === 'ABSENT'
                      ? 'bg-danger-pastel/85 text-danger border-danger/35 font-bold'
                      : status === 'OD'
                        ? 'bg-primary-subtle text-primary border-primary/35 font-bold'
                        : status === 'LEAVE'
                          ? 'bg-warning-pastel/85 text-warning border-warning/35 font-bold'
                          : 'bg-bg/70 text-text-secondary border-transparent hover:bg-surface-elevated';

                const shortCode =
                  status === 'PRESENT'
                    ? 'P'
                    : status === 'ABSENT'
                      ? 'A'
                      : status === 'OD'
                        ? 'OD'
                        : status === 'LEAVE'
                          ? 'L'
                          : null;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedCalendarDate(cell.dateStr!)}
                    className={`h-10 sm:h-11 rounded-lg border text-xs flex flex-col items-center justify-center leading-tight transition-all ${statusStyles} ${
                      isToday ? 'ring-2 ring-primary/40' : ''
                    } ${isSelected ? 'ring-2 ring-hero scale-[1.03]' : ''}`}
                    title={cell.record ? `${cell.dateStr}: ${cell.record.status}` : `${cell.dateStr}: Not marked`}
                  >
                    <span>{cell.day}</span>
                    {shortCode && <span className="text-[9px] font-bold leading-none mt-0.5">{shortCode}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Info Strip */}
          <div className="p-3 bg-surface-elevated rounded-md flex flex-wrap items-center justify-between gap-2 text-xs">
            {selectedCalendarDate ? (
              calendarByDate[selectedCalendarDate] ? (
                <span className="text-text-secondary">
                  <strong className="text-text-primary">{selectedCalendarDate}</strong>:{' '}
                  <strong
                    className={
                      calendarByDate[selectedCalendarDate].status === 'PRESENT'
                        ? 'text-success'
                        : calendarByDate[selectedCalendarDate].status === 'ABSENT'
                          ? 'text-danger'
                          : calendarByDate[selectedCalendarDate].status === 'OD'
                            ? 'text-primary'
                            : 'text-warning'
                    }
                  >
                    {calendarByDate[selectedCalendarDate].status}
                  </strong>
                  {calendarByDate[selectedCalendarDate].reason
                    ? ` — ${calendarByDate[selectedCalendarDate].reason}`
                    : ''}
                </span>
              ) : (
                <span className="text-text-muted">
                  <strong className="text-text-primary">{selectedCalendarDate}</strong>: Attendance not marked for this day
                </span>
              )
            ) : (
              <span className="text-text-muted">
                Click any date to inspect marked attendance status
              </span>
            )}
            <Badge variant={isGoodStanding ? 'success' : 'danger'} size="sm">
              {totalWorkingDays} Working Days
            </Badge>
          </div>
        </Card>

        {/* Right (5 cols): Attendance Percentage Pie Chart (Website Purple Theme) */}
        <Card className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-text-primary">Attendance Percentage</h3>
              <p className="text-[11px] text-text-muted mt-0.5">Distribution across marked working days</p>
            </div>
            <Badge variant={isGoodStanding ? 'primary' : 'danger'} size="sm">
              {isGoodStanding ? 'Eligible' : 'Alert'}
            </Badge>
          </div>

          {/* Purple Theme Pie / Donut Chart */}
          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-4 py-1">
            <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90" role="img" aria-label={`Attendance pie chart ${attendancePercentage}%`}>
                <circle
                  cx="75"
                  cy="75"
                  r={pieSlices.radius}
                  fill="none"
                  stroke="#EFEAFE"
                  strokeWidth="22"
                />
                {totalWorkingDays > 0 ? (
                  pieSlices.items
                    .filter((s) => s.length > 0)
                    .map((s) => (
                      <circle
                        key={s.key}
                        cx="75"
                        cy="75"
                        r={pieSlices.radius}
                        fill="none"
                        stroke={s.color}
                        strokeWidth="22"
                        strokeDasharray={`${s.length} ${pieSlices.circumference}`}
                        strokeDashoffset={s.offset}
                      />
                    ))
                ) : (
                  <circle
                    cx="75"
                    cy="75"
                    r={pieSlices.radius}
                    fill="none"
                    stroke="#CBB6F8"
                    strokeWidth="22"
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-bold text-text-primary font-display leading-none">
                  {attendancePercentage}%
                </span>
                <span className="text-[10px] font-semibold text-primary mt-1">
                  {totalWorkingDays > 0 ? `${effectivePresentDays}/${totalWorkingDays} Days` : 'No Marked Days'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-1 lg:grid-cols-2 xl:grid-cols-1 gap-2.5 w-full">
              {pieSlices.items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-elevated border border-border/60"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs font-medium text-text-secondary truncate">{item.label}</span>
                  </div>
                  <div className="text-xs font-bold text-text-primary shrink-0">
                    {item.count} <span className="text-[10px] font-normal text-text-muted">({item.pct}%)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 bg-primary-subtle/70 rounded-md flex items-center justify-between gap-2 text-xs">
            <span className="text-text-secondary">
              {percentageDifference >= 0 ? (
                <>
                  Currently <strong className="text-primary">{percentageDifference}% above</strong> {minRequiredPercentage}% requirement
                </>
              ) : (
                <>
                  Currently <strong className="text-danger">{Math.abs(percentageDifference)}% below</strong> {minRequiredPercentage}% requirement
                </>
              )}
            </span>
            <Badge variant={isGoodStanding ? 'primary' : 'danger'} size="sm" className="shrink-0 whitespace-nowrap">
              {isGoodStanding ? 'Good Standing' : 'Shortage Risk'}
            </Badge>
          </div>
        </Card>
      </div>

      {/* ROW 3: SINGLE DETAILED RECENT APPLICATIONS CARD (CLICK FOR JOURNEY) */}
      <div className="relative z-10">
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-bold text-text-primary">Recent Applications</h3>
              <p className="text-xs text-text-muted mt-0.5">
                Click any leave or OD request to view its full approval journey and timeline
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-surface-elevated p-1 rounded-pill border border-border">
                {(['all', 'pending', 'approved', 'rejected'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setApplicationFilter(tab)}
                    className={`px-3 py-1 rounded-pill text-[11px] font-semibold capitalize transition-colors ${
                      applicationFilter === tab
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <a
                href="/my-leaves"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-0.5 pl-1"
              >
                All Requests <ChevronRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <EmptyState
              title="No Applications Found"
              description={
                requestsData.length === 0
                  ? 'Submit a leave or OD application to track its approval journey here.'
                  : `No ${applicationFilter} applications found.`
              }
              action={
                requestsData.length === 0
                  ? {
                      label: 'Apply Leave',
                      onClick: () => setApplyLeaveModal(true),
                      icon: <FancyApplyLeaveIcon className="w-4 h-4" />,
                    }
                  : undefined
              }
            />
          ) : (
            <div className="divide-y divide-border">
              {filteredRequests.slice(0, 8).map((req) => {
                const dateRangeText =
                  req.endDate && req.endDate !== req.startDate
                    ? `${req.startDate} → ${req.endDate}`
                    : req.startDate;
                const durationLabel = formatDurationDays(req.startDate, req.endDate);

                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => setSelectedJourneyRequest(req)}
                    className="w-full text-left py-4 px-3 -mx-3 rounded-xl hover:bg-surface-elevated/80 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 group"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          req.type === 'leave'
                            ? 'bg-primary-subtle text-primary'
                            : 'bg-info-pastel text-info'
                        }`}
                      >
                        {req.type === 'leave' ? (
                          <FancyLeaveIcon className="w-5 h-5" />
                        ) : (
                          <FancyOdIcon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-text-primary group-hover:text-primary transition-colors">
                            {req.title}
                          </span>
                          <Badge variant={req.type === 'leave' ? 'primary' : 'info'} size="sm">
                            {req.type === 'leave' ? 'Leave' : 'OD'} • #{req.rawId ?? req.id}
                          </Badge>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-pill bg-surface-elevated text-text-secondary border border-border">
                            {durationLabel}
                          </span>
                          {req.hasProof && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                              <Paperclip className="w-3 h-3" /> Proof
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-text-secondary line-clamp-1">
                          <FileText className="w-3 h-3 inline mr-1 text-text-muted -mt-0.5" />
                          {req.reason}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-primary" />
                            {dateRangeText}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Applied {req.appliedOn}
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-text-secondary">
                            <UserCheck className="w-3 h-3 text-primary" />
                            {req.currentStage}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pl-13 md:pl-0">
                      <StatusBadge status={req.status} size="sm" />
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
                        Track Journey <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* REQUEST JOURNEY MODAL (FLIPKART-STYLE TRACKER) */}
      <RequestJourneyModal
        request={selectedJourneyRequest}
        onClose={() => setSelectedJourneyRequest(null)}
      />

      {/* APPLY LEAVE MODAL */}
      <Modal
        isOpen={applyLeaveModal}
        onClose={() => setApplyLeaveModal(false)}
        title="Apply for Academic Leave"
        description="Submit your leave application for mentor and faculty review."
      >
        <form onSubmit={handleLeaveSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Start Date"
              type="date"
              value={leaveStartDate}
              onChange={(e) => setLeaveStartDate(e.target.value)}
              required
            />
            <Input
              label="End Date"
              type="date"
              value={leaveEndDate}
              onChange={(e) => setLeaveEndDate(e.target.value)}
              required
            />
          </div>
          <Select
            label="Leave Category"
            value={leaveCategory}
            onChange={(e) => setLeaveCategory(e.target.value)}
            options={[
              { value: 'casual', label: 'Casual Leave' },
              { value: 'medical', label: 'Medical Leave' },
              { value: 'emergency', label: 'Emergency Leave' },
            ]}
          />
          <Textarea
            label="Detailed Reason"
            placeholder="Describe explanation for mentor approval..."
            rows={3}
            value={leaveReason}
            onChange={(e) => setLeaveReason(e.target.value)}
            required
          />
          <FileUpload
            label="Upload Proof / Medical Certificate (Optional)"
            onFileSelect={setLeaveProofFile}
          />
          <div className="flex justify-end gap-3 pt-3 border-t border-border">
            <Button variant="ghost" type="button" onClick={() => setApplyLeaveModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Submit Leave Request</Button>
          </div>
        </form>
      </Modal>

      {/* APPLY OD MODAL */}
      <Modal
        isOpen={applyOdModal}
        onClose={() => setApplyOdModal(false)}
        title="Apply for On Duty (OD)"
        description="Submit OD application for event coordinator and mentor verification."
      >
        <form onSubmit={handleOdSubmit} className="space-y-4">
          <Input
            label="Event Name / Title"
            placeholder="e.g. State Level Hackathon 2026"
            value={odTitle}
            onChange={(e) => setOdTitle(e.target.value)}
            required
          />
          <Input
            label="Event Date"
            type="date"
            value={odDate}
            onChange={(e) => setOdDate(e.target.value)}
            required
          />
          <Textarea
            label="Event Description & Role"
            placeholder="Detail participation details..."
            rows={3}
            value={odPurpose}
            onChange={(e) => setOdPurpose(e.target.value)}
            required
          />
          <FileUpload
            label="Upload Event Pass / Invitation Letter (Proof)"
            onFileSelect={setOdProofFile}
          />
          <div className="flex justify-end gap-3 pt-3 border-t border-border">
            <Button variant="ghost" type="button" onClick={() => setApplyOdModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Submit OD Request</Button>
          </div>
        </form>
      </Modal>

      {/* Toast Notification Container */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50">
          <Toast
            type="success"
            title="Request Submitted"
            message={toastMessage}
            onDismiss={() => setToastMessage(null)}
          />
        </div>
      )}

    </div>
  );
};
