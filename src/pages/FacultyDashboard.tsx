import React, { useState, useEffect } from 'react';
import {
  Users,
  CheckSquare,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { Card, PageHeader, Badge, Button, ProgressRing, LoadingState } from '../components/ui';
import { studentsApi, StudentRosterItem } from '../api/students';
import { leavesApi } from '../api/leaves';
import { StudentDetailModal } from '../components/StudentDetailModal';

export interface FacultyDashboardProps {
  onNavigate: (path: string) => void;
}

export const FacultyDashboard: React.FC<FacultyDashboardProps> = ({ onNavigate }) => {
  const [students, setStudents] = useState<StudentRosterItem[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [viewingStudentId, setViewingStudentId] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      studentsApi.getStudents().catch(() => []),
      leavesApi.getPendingQueue().catch(() => ({ pending_leaves: [], pending_ods: [] })),
    ])
      .then(([rosterData, pendingData]) => {
        setStudents(Array.isArray(rosterData) ? rosterData : []);
        const totalPending = (pendingData.pending_leaves?.length || 0) + (pendingData.pending_ods?.length || 0);
        setPendingCount(totalPending);
      })
      .finally(() => setLoading(false));
  }, []);

  const totalStudents = students.length;
  const goodStandingCount = students.filter((s) => s.attendance.percentage >= 75).length;
  const shortageCount = students.filter((s) => s.attendance.percentage < 70).length;
  const shortageStudents = students.filter((s) => s.attendance.percentage < 75);
  const compliantPct = totalStudents > 0 ? Math.round((goodStandingCount / totalStudents) * 100) : 100;
  const riskPct = Math.max(0, 100 - compliantPct);

  const bands = [
    { label: '90%+', count: students.filter((s) => s.attendance.percentage >= 90).length },
    { label: '80-89', count: students.filter((s) => s.attendance.percentage >= 80 && s.attendance.percentage < 90).length },
    { label: '75-79', count: students.filter((s) => s.attendance.percentage >= 75 && s.attendance.percentage < 80).length },
    { label: '70-74', count: students.filter((s) => s.attendance.percentage >= 70 && s.attendance.percentage < 75).length },
    { label: '<70%', count: shortageCount },
  ];

  if (loading) {
    return (
      <div className="p-12">
        <LoadingState message="Loading Class Advisor Dashboard & Attendance Analytics..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Dark Hero Greeting Header (Screenshot 1 MAGIX Style) */}
      <PageHeader
        eyebrow="Class Advisor Portal,"
        title="Good Morning"
        subtitle="Manage assigned class section attendance, monitor standing, and process workflow requests."
        actions={
          <Button
            variant="primary"
            icon={<CheckSquare className="w-4 h-4" />}
            onClick={() => onNavigate('/attendance')}
          >
            Mark Attendance
          </Button>
        }
      />

      {/* Row 1: 5 Overlapping KPI Cards */}
      <div className="relative z-10 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-primary-subtle text-primary flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Cohort Students</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {totalStudents}
              <span className="text-base font-normal text-text-muted">/{totalStudents}</span>
            </span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-success-subtle text-success flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Good Standing</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {goodStandingCount}
              <span className="text-base font-normal text-text-muted">/{totalStudents}</span>
            </span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-danger-subtle text-danger flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Shortage Risk</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">
              {shortageCount}
              <span className="text-base font-normal text-text-muted">/{totalStudents}</span>
            </span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-warning-subtle text-warning flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Pending Queue</span>
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">{pendingCount}</span>
          </div>
        </Card>

        <Card hoverable className="col-span-2 md:col-span-1 p-4 sm:p-5 flex items-center justify-between gap-3">
          <ProgressRing value={compliantPct} variant="primary" size={84} strokeWidth={9}>
            <span className="text-sm font-bold text-text-primary font-display leading-none">{totalStudents}</span>
            <span className="text-[9px] text-text-muted mt-0.5">Students</span>
          </ProgressRing>
          <div className="space-y-2 text-[11px]">
            <div className="flex items-start gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary-pastel mt-1 shrink-0" />
              <div>
                <div className="font-bold text-text-primary">{compliantPct}%</div>
                <div className="text-text-muted leading-tight">Compliant</div>
              </div>
            </div>
            <div className="flex items-start gap-1.5">
              <span className="w-2 h-2 rounded-full bg-hero mt-1 shrink-0" />
              <div>
                <div className="font-bold text-text-primary">{riskPct}%</div>
                <div className="text-text-muted leading-tight">Watchlist</div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Row 2: Cohort Distribution Chart + Quick Actions */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-text-primary">Cohort Attendance Overview</h3>
            <span className="px-3 py-1 rounded-pill border border-border text-[11px] font-semibold text-text-primary">
              {totalStudents} Enrolled
            </span>
          </div>

          <div className="grid grid-cols-5 gap-3 sm:gap-5 items-end h-40 pt-2">
            {bands.map((b) => {
              const pct = totalStudents > 0 ? Math.max(12, Math.round((b.count / totalStudents) * 100)) : 20;
              return (
                <div key={b.label} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[11px] font-bold text-text-primary">{b.count}</span>
                  <div className="w-full max-w-[38px] flex-1 flex flex-col justify-end rounded-2xl bg-bg-secondary/70 p-1">
                    <div
                      className={`w-full rounded-full transition-all duration-500 ${
                        b.label === '<70%' ? 'bg-danger-pastel' : b.label === '70-74' ? 'bg-primary-pastel' : 'bg-hero'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-text-muted">{b.label}</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="lg:col-span-5 p-6 space-y-3">
          <h3 className="text-base font-bold text-text-primary">Advisor Shortcuts</h3>
          <div className="space-y-2.5">
            {[
              { title: 'Mark Attendance', sub: 'Record daily class roster', path: '/attendance', tone: 'bg-primary-subtle text-primary', icon: <CheckSquare className="w-4 h-4" /> },
              { title: 'My Students Roster', sub: 'Profiles & history', path: '/students', tone: 'bg-info-pastel text-info', icon: <Users className="w-4 h-4" /> },
              { title: 'Pending Queue', sub: `${pendingCount} awaiting review`, path: '/pending-leaves', tone: 'bg-warning-pastel text-warning', icon: <Clock className="w-4 h-4" /> },
            ].map((item) => (
              <div
                key={item.path}
                onClick={() => onNavigate(item.path)}
                className="p-3 rounded-md bg-surface-elevated/60 hover:bg-surface-elevated border border-border/60 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${item.tone}`}>
                    {item.icon}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-text-primary">{item.title}</div>
                    <div className="text-[11px] text-text-muted">{item.sub}</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-text-primary transition-colors" />
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Row 3: Watchlist Table + Pastel Summary Blocks */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-9 overflow-hidden p-0">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-warning" />
              <h3 className="font-bold text-sm text-text-primary">Attendance Shortage & Borderline Watchlist (&lt;75%)</h3>
            </div>
            <Badge variant="warning" size="sm">{shortageStudents.length} Students</Badge>
          </div>

          {shortageStudents.length === 0 ? (
            <div className="p-8 text-center text-xs text-text-muted">
              <ShieldCheck className="w-8 h-8 text-success mx-auto mb-2" />
              Great job! All students in your assigned class cohort are maintaining &ge; 75% attendance.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-surface-elevated border-b border-border text-[11px] font-semibold text-text-muted uppercase">
                  <tr>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4">Roll Number</th>
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4">Attendance</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shortageStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-surface-elevated/60 transition-colors">
                      <td className="py-3 px-4 font-semibold text-text-primary">{s.full_name || s.username}</td>
                      <td className="py-3 px-4 text-text-muted font-mono">{s.register_number}</td>
                      <td className="py-3 px-4 text-text-secondary">{s.class_group}</td>
                      <td className="py-3 px-4">
                        <Badge variant={s.attendance.percentage >= 70 ? 'warning' : 'danger'} size="sm">
                          {s.attendance.percentage}% ({s.attendance.percentage >= 70 ? 'Borderline' : 'Shortage'})
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button variant="primary" size="sm" onClick={() => setViewingStudentId(s.id)}>
                          View Profile
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-3 p-6 flex flex-col justify-between gap-3">
          <h3 className="text-base font-bold text-text-primary">Cohort Overview</h3>
          <div className="space-y-2.5">
            <div className="p-4 rounded-md bg-primary-subtle">
              <div className="text-xl font-bold text-text-primary font-display">{totalStudents}</div>
              <div className="text-xs text-text-secondary font-medium">Total Enrolled</div>
            </div>
            <div className="p-4 rounded-md bg-success-pastel">
              <div className="text-xl font-bold text-text-primary font-display">{goodStandingCount}</div>
              <div className="text-xs text-text-secondary font-medium">Good Standing</div>
            </div>
            <div className="p-4 rounded-md bg-warning-pastel">
              <div className="text-xl font-bold text-text-primary font-display">{pendingCount}</div>
              <div className="text-xs text-text-secondary font-medium">Pending Requests</div>
            </div>
          </div>
        </Card>
      </div>

      <StudentDetailModal
        studentId={viewingStudentId}
        isOpen={viewingStudentId !== null}
        onClose={() => setViewingStudentId(null)}
      />
    </div>
  );
};
