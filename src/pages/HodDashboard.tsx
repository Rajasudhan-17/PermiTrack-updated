import React, { useState, useEffect } from 'react';
import {
  Building,
  Users,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { Card, PageHeader, Badge, Button, ProgressRing, LoadingState } from '../components/ui';
import { studentsApi, StudentRosterItem } from '../api/students';
import { leavesApi } from '../api/leaves';
import { StudentDetailModal } from '../components/StudentDetailModal';

export interface HodDashboardProps {
  onNavigate: (path: string) => void;
}

export const HodDashboard: React.FC<HodDashboardProps> = ({ onNavigate }) => {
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
  const deptName = students.length > 0 ? students[0].department : 'Department';
  const compliantPct = totalStudents > 0 ? Math.round((goodStandingCount / totalStudents) * 100) : 100;

  if (loading) {
    return (
      <div className="p-12">
        <LoadingState message="Loading HOD Executive Dashboard & Department Analytics..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${deptName} Department,`}
        title="HOD Executive Dashboard"
        subtitle="Department-wide academic oversight, final approval sign-offs, and attendance metrics."
        actions={
          <Button
            variant="primary"
            icon={<Clock className="w-4 h-4" />}
            onClick={() => onNavigate('/pending-leaves')}
          >
            Approvals ({pendingCount})
          </Button>
        }
      />

      {/* Row 1: 5 Overlapping KPI Cards */}
      <div className="relative z-10 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-primary-subtle text-primary flex items-center justify-center">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Department Students</span>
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
            <span className="text-2xl sm:text-3xl font-bold text-text-primary font-display">{shortageCount}</span>
          </div>
        </Card>

        <Card hoverable className="p-5 flex flex-col justify-between gap-4">
          <div className="w-11 h-11 rounded-full bg-warning-subtle text-warning flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-medium text-text-muted block mb-1">Executive Queue</span>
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
                <div className="font-bold text-text-primary">{100 - compliantPct}%</div>
                <div className="text-text-muted leading-tight">Shortage</div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Action Shortcuts */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card hoverable className="p-5 cursor-pointer group" onClick={() => onNavigate('/students')}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-primary-subtle text-primary group-hover:scale-105 transition-transform">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-text-primary">Department Student Directory</h4>
                <p className="text-xs text-text-muted mt-0.5">Full student roster with attendance history</p>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-text-muted group-hover:text-primary transition-colors" />
          </div>
        </Card>

        <Card hoverable className="p-5 cursor-pointer group" onClick={() => onNavigate('/pending-leaves')}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-warning-subtle text-warning group-hover:scale-105 transition-transform">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-text-primary">Executive Approval Queue</h4>
                <p className="text-xs text-text-muted mt-0.5">{pendingCount} requests awaiting HOD sign-off</p>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-text-muted group-hover:text-warning transition-colors" />
          </div>
        </Card>
      </div>

      {/* Department Roster Summary + Overview Blocks */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-9 overflow-hidden p-0">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              <h3 className="font-bold text-sm text-text-primary">Department Attendance Overview</h3>
            </div>
            <Badge variant="primary" size="sm">{totalStudents} Total</Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-surface-elevated border-b border-border text-[11px] font-semibold text-text-muted uppercase">
                <tr>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Class Group</th>
                  <th className="py-3 px-4">Standing</th>
                  <th className="py-3 px-4 text-center">Leaves / ODs</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {students.slice(0, 10).map((s) => (
                  <tr key={s.id} className="hover:bg-surface-elevated/60 transition-colors">
                    <td className="py-3 px-4 font-semibold text-text-primary">{s.full_name || s.username}</td>
                    <td className="py-3 px-4 text-text-secondary">{s.class_group}</td>
                    <td className="py-3 px-4">
                      <Badge variant={s.attendance.percentage >= 75 ? 'success' : s.attendance.percentage >= 70 ? 'warning' : 'danger'} size="sm">
                        {s.attendance.percentage}%
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-center text-text-secondary">
                      {s.leaves_count} Leaves • {s.ods_count} ODs
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button variant="primary" size="sm" onClick={() => setViewingStudentId(s.id)}>
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="lg:col-span-3 p-6 flex flex-col justify-between gap-3">
          <h3 className="text-base font-bold text-text-primary">Department Summary</h3>
          <div className="space-y-2.5">
            <div className="p-4 rounded-md bg-primary-subtle">
              <div className="text-xl font-bold text-text-primary font-display">{totalStudents}</div>
              <div className="text-xs text-text-secondary font-medium">Enrolled Students</div>
            </div>
            <div className="p-4 rounded-md bg-success-pastel">
              <div className="text-xl font-bold text-text-primary font-display">{goodStandingCount}</div>
              <div className="text-xs text-text-secondary font-medium">Compliant Cohort</div>
            </div>
            <div className="p-4 rounded-md bg-warning-pastel">
              <div className="text-xl font-bold text-text-primary font-display">{pendingCount}</div>
              <div className="text-xs text-text-secondary font-medium">Executive Queue</div>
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
