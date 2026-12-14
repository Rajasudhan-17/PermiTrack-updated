import React, { useState, useEffect } from 'react';
import { 
  Calendar, 
  CheckCircle2, 
  FileText, 
  AlertCircle, 
  ArrowUpRight, 
  CheckCircle, 
  XCircle, 
  ChevronRight, 
  RefreshCw,
  Sparkles,
  TrendingUp,
  User,
  GraduationCap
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
  CardHeader,
  CardTitle,
  CardContent,
  StatusBadge,
  Badge,
  Alert,
  StatCard,
  ProgressRing,
  ProgressBar,
  EmptyState,
  Modal,
  Toast,
  Input,
  Select,
  Textarea,
  FileUpload
} from '../components/ui';

export interface RequestItem {
  id: string | number;
  type: 'leave' | 'od';
  title: string;
  startDate: string;
  endDate?: string;
  appliedOn: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'UNDER_REVIEW' | 'SUBMITTED';
  currentStage: string;
  reason: string;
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
import { useNotifications } from '../context/NotificationsContext';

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
  const [activity, setActivity] = useState<ActivityFeedItem[]>(props.activityData || []);
  const [odSummary, setOdSummary] = useState({ approved: 0, pending: 0, rejected: 0 });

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
  const sharedNotifications = useNotifications();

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

  useEffect(() => {
    if (sharedNotifications) {
      setActivity(
        sharedNotifications.notifications.map((n, idx) => ({
          id: n.id || idx,
          title: n.title,
          timestamp: n.time,
          type: n.type === 'leave' ? 'leave_approved' : 'od_submitted',
        }))
      );
    }
  }, [sharedNotifications]);

  const loadDashboardData = async () => {
    try {
      const [profileData, leavesData, odsData, dashboardData] = await Promise.all([
        props.userProfile ? Promise.resolve(props.userProfile) : profileApi.getProfile().catch(() => null),
        leavesApi.getLeaves().catch(() => []),
        odApi.getOds().catch(() => []),
        leavesApi.getDashboard().catch(() => null),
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

      applyProfile(profileData);

      let odApp = 0, odPen = 0, odRej = 0;
      const combinedRequests: RequestItem[] = [];

      (leavesData || []).forEach((l: any) => {
        combinedRequests.push({
          id: `L-${l.id}`,
          type: 'leave',
          title: l.is_emergency ? 'Emergency Leave' : 'Academic Leave',
          startDate: l.start_date,
          endDate: l.end_date,
          appliedOn: l.applied_on || 'N/A',
          status: l.status as any,
          currentStage: `Status: ${l.status}`,
          reason: l.reason,
        });
      });

      (odsData || []).forEach((o: any) => {
        if (o.status === 'APPROVED') odApp++;
        else if (o.status === 'REJECTED') odRej++;
        else odPen++;

        combinedRequests.push({
          id: `OD-${o.id}`,
          type: 'od',
          title: o.reason.includes(':') ? o.reason.split(':')[0] : 'Academic On Duty',
          startDate: o.event_date,
          appliedOn: o.applied_on || 'N/A',
          status: o.status as any,
          currentStage: `Status: ${o.status}`,
          reason: o.reason.includes(':') ? o.reason.split(':').slice(1).join(':').trim() : o.reason,
        });
      });

      setRequests(combinedRequests);
      setOdSummary({ approved: odApp, pending: odPen, rejected: odRej });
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
  const odSummaryData = odSummary;
  const requestsData = requests;
  const activityData = activity;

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

  // Calculated OD Total
  const totalOd = odSummaryData.approved + odSummaryData.pending + odSummaryData.rejected;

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

  const totalRequestsCount = requestsData.length;
  const pendingReqCount = requestsData.filter((r) => !['APPROVED', 'REJECTED'].includes(String(r.status).toUpperCase())).length;
  const approvedReqCount = requestsData.filter((r) => String(r.status).toUpperCase() === 'APPROVED').length;
  const absentPct = totalWorkingDays > 0 ? Math.max(0, 100 - attendancePercentage) : 0;

  const [scheduleTab, setScheduleTab] = useState<'all' | 'pending'>('all');
  const filteredSchedule =
    scheduleTab === 'pending'
      ? requestsData.filter((r) => !['APPROVED', 'REJECTED'].includes(String(r.status).toUpperCase()))
      : requestsData;

  const attendanceBars = [
    { label: 'PRE', primary: totalWorkingDays > 0 ? Math.round((presentDays / totalWorkingDays) * 100) : 85, accent: 10 },
    { label: 'OD', primary: totalWorkingDays > 0 ? Math.round(((odDays || 0) / totalWorkingDays) * 100) : 12, accent: 28 },
    { label: 'LVE', primary: totalWorkingDays > 0 ? Math.round(((attendanceData.leaveDays || 0) / totalWorkingDays) * 100) : 8, accent: 22 },
    { label: 'ABS', primary: totalWorkingDays > 0 ? Math.round((absentDays / totalWorkingDays) * 100) : 6, accent: 18 },
    { label: 'ELG', primary: attendancePercentage, accent: Math.max(8, 100 - attendancePercentage) },
    { label: 'MIN', primary: minRequiredPercentage, accent: 100 - minRequiredPercentage },
  ];

  const displayNotices =
    activityData.length > 0
      ? activityData.slice(0, 6).map((act) => ({
          id: act.id,
          badgeTop: act.type === 'leave_approved' ? 'LV' : 'OD',
          badgeSub: 'UPD',
          title: act.title,
          detail: act.timestamp,
        }))
      : [
          { id: 'n1', badgeTop: '80', badgeSub: 'MIN', title: 'Minimum Attendance', detail: `Maintain ${minRequiredPercentage}%+ working days` },
          { id: 'n2', badgeTop: '24', badgeSub: 'HRS', title: 'OD Submission Rule', detail: 'Apply at least 24h before event' },
          { id: 'n3', badgeTop: '2+', badgeSub: 'DAY', title: 'Medical Leave Proof', detail: 'Attach certificate for 2+ days' },
          { id: 'n4', badgeTop: 'OD', badgeSub: 'CRD', title: 'OD Credit Policy', detail: 'Approved ODs add to attendance' },
        ];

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
              <span className="text-base font-normal text-text-muted">/{totalWorkingDays}</span>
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
              <span className="text-base font-normal text-text-muted">/{totalOd}</span>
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

      {/* ROW 2: ATTENDANCE OVERVIEW (CAPSULE BARS) + NOTICES & UPDATES (2-COL TILES) */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* Left (7 cols): Attendance Overview Capsule Chart */}
        <Card className="lg:col-span-7 p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-text-primary">Attendance Overview</h3>
            <div className="flex items-center gap-4 text-[11px] text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-hero" /> Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-primary-pastel" /> Buffer
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-bg-secondary" /> Remaining
              </span>
              <span className="px-3 py-1 rounded-pill border border-border text-text-primary font-semibold">
                {isGoodStanding ? 'Eligible' : 'Alert'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-3 sm:gap-5 items-end h-44 pt-2 px-1">
            {attendanceBars.map((bar) => {
              const pHeight = Math.max(14, Math.min(82, bar.primary));
              const aHeight = Math.max(10, Math.min(100 - pHeight, bar.accent));
              return (
                <div key={bar.label} className="flex flex-col items-center gap-2 h-full justify-end">
                  <div className="w-full max-w-[34px] flex-1 flex flex-col justify-end gap-1 rounded-2xl bg-bg-secondary/70 p-1 overflow-hidden">
                    <div
                      className="w-full rounded-full bg-primary-pastel transition-all duration-500"
                      style={{ height: `${aHeight}%` }}
                    />
                    <div
                      className="w-full rounded-full bg-hero transition-all duration-500"
                      style={{ height: `${pHeight}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-text-muted tracking-wide">{bar.label}</span>
                </div>
              );
            })}
          </div>

          <div className="p-3 bg-surface-elevated rounded-md flex items-center justify-between gap-2 text-xs">
            <span className="text-text-secondary">
              {percentageDifference >= 0 ? (
                <>Currently <strong className="text-success">{percentageDifference}% above</strong> required {minRequiredPercentage}% threshold</>
              ) : (
                <>Currently <strong className="text-danger">{Math.abs(percentageDifference)}% below</strong> required {minRequiredPercentage}% threshold</>
              )}
            </span>
            <Badge variant={isGoodStanding ? 'success' : 'danger'} size="sm">
              {isGoodStanding ? 'Good Standing' : 'Shortage Risk'}
            </Badge>
          </div>
        </Card>

        {/* Right (5 cols): Notices & Policy Tiles (Exact Screenshot 1 News & Events) */}
        <Card className="lg:col-span-5 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-text-primary">Notices & Rules</h3>
            <a href="/notifications" className="text-xs font-semibold text-primary hover:underline">
              View All
            </a>
          </div>

          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3.5">
            {displayNotices.map((item) => (
              <div key={item.id} className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-md bg-surface-elevated flex flex-col items-center justify-center shrink-0 text-center">
                  <span className="text-xs font-bold text-text-primary leading-none">{item.badgeTop}</span>
                  <span className="text-[9px] font-semibold text-text-muted mt-0.5 uppercase">{item.badgeSub}</span>
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-text-primary truncate">{item.title}</h4>
                  <p className="text-[11px] text-text-muted truncate mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* ROW 3: 3-COLUMN BOTTOM GRID (Screenshot 1 Bottom Row) */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* Left (4 cols): Recent Applications */}
        <Card className="lg:col-span-4 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-text-primary">Recent Applications</h3>
            <a href="/my-leaves" className="text-xs font-semibold text-primary hover:underline flex items-center gap-0.5">
              All <ChevronRight className="w-3.5 h-3.5" />
            </a>
          </div>

          {requestsData.length === 0 ? (
            <EmptyState
              title="No Applications"
              description="Submit a leave or OD application to track status here."
              action={{
                label: 'Apply Leave',
                onClick: () => setApplyLeaveModal(true),
                icon: <FancyApplyLeaveIcon className="w-4 h-4" />,
              }}
            />
          ) : (
            <div className="space-y-3">
              {requestsData.slice(0, 4).map((req) => (
                <div key={req.id} className="flex items-center justify-between gap-3 py-1.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      req.type === 'leave' ? 'bg-primary-subtle text-primary' : 'bg-info-pastel text-info'
                    }`}>
                      {req.type === 'leave' ? <FancyLeaveIcon className="w-4 h-4" /> : <FancyOdIcon className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-text-primary truncate">{req.title}</div>
                      <div className="text-[11px] text-text-muted truncate">{req.startDate}</div>
                    </div>
                  </div>
                  <StatusBadge status={req.status} showIcon={false} size="sm" />
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Middle (5 cols): Application Schedule Pills */}
        <Card className="lg:col-span-5 p-6">
          <div className="flex items-center justify-between mb-4 gap-2">
            <h3 className="text-base font-bold text-text-primary">Leave & OD Timeline</h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setScheduleTab('all')}
                className={`px-3 py-1 rounded-pill text-[11px] font-semibold transition-colors ${
                  scheduleTab === 'all' ? 'bg-hero text-white' : 'border border-border text-text-secondary hover:bg-surface-elevated'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setScheduleTab('pending')}
                className={`px-3 py-1 rounded-pill text-[11px] font-semibold transition-colors ${
                  scheduleTab === 'pending' ? 'bg-hero text-white' : 'border border-border text-text-secondary hover:bg-surface-elevated'
                }`}
              >
                Pending
              </button>
            </div>
          </div>

          {filteredSchedule.length === 0 ? (
            <div className="text-xs text-text-muted text-center py-8">
              No requests in this view.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredSchedule.slice(0, 6).map((req) => (
                <div key={req.id} className="p-2.5 rounded-pill border border-border bg-surface-elevated/40 flex items-center justify-between gap-2">
                  <div className="min-w-0 pl-1">
                    <div className="text-xs font-semibold text-text-primary truncate">{req.title}</div>
                    <div className="text-[10px] text-text-muted truncate">{req.reason}</div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-pill text-[10px] font-bold shrink-0 ${
                    req.type === 'leave' ? 'bg-primary-subtle text-primary' : 'bg-info-pastel text-info'
                  }`}>
                    {req.startDate}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Right (3 cols): Request Overview Pastel Blocks (Exact Screenshot 1 Project Overview) */}
        <Card className="lg:col-span-3 p-6 flex flex-col justify-between gap-3">
          <h3 className="text-base font-bold text-text-primary">Request Overview</h3>
          <div className="space-y-2.5">
            <div className="p-4 rounded-md bg-primary-subtle">
              <div className="text-xl font-bold text-text-primary font-display">{totalRequestsCount}</div>
              <div className="text-xs text-text-secondary font-medium">Total Applications</div>
            </div>
            <div className="p-4 rounded-md bg-info-pastel">
              <div className="text-xl font-bold text-text-primary font-display">{pendingReqCount}</div>
              <div className="text-xs text-text-secondary font-medium">Pending Review</div>
            </div>
            <div className="p-4 rounded-md bg-success-pastel">
              <div className="text-xl font-bold text-text-primary font-display">{approvedReqCount}</div>
              <div className="text-xs text-text-secondary font-medium">Approved Requests</div>
            </div>
          </div>
        </Card>

      </div>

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
