import React, { useState, useEffect } from 'react';
import { Search, Eye, Paperclip } from 'lucide-react';
import {
  FancyApplyLeaveIcon,
  FancyLeaveIcon,
} from '../components/ui/FancyIcons';
import {
  Button,
  Card,
  Input,
  StatusBadge,
  PageHeader,
  EmptyState,
} from '../components/ui';
import { RequestJourneyModal } from '../components/RequestJourneyModal';
import { RequestStatsRow } from '../components/RequestStatsRow';
import { leavesApi, LeaveApiItem, RequestTimelineStep } from '../api/leaves';

export interface LeaveRecord {
  id: string;
  numericId: number;
  startDate: string;
  endDate: string;
  totalDays: number;
  type: string;
  reason: string;
  appliedOn: string;
  status: string;
  approvalStage: string;
  proofDocument?: string;
  reviewComment?: string | null;
  reviewedOn?: string | null;
  reviewerName?: string | null;
  hasProof?: boolean;
  proofUrl?: string | null;
  timeline?: RequestTimelineStep[];
}

export const MyLeavesPage: React.FC<{
  onApplyLeaveClick?: () => void;
  onViewDetailsClick?: (leave: LeaveRecord) => void;
}> = ({ onApplyLeaveClick, onViewDetailsClick }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedLeave, setSelectedLeave] = useState<LeaveRecord | null>(null);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [leavesTakenDays, setLeavesTakenDays] = useState(0);
  const [, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      leavesApi.getLeaves(),
      leavesApi.getDashboard().catch(() => null),
    ])
      .then(([data, dashboardData]: [LeaveApiItem[], any]) => {
        if (dashboardData?.attendance) {
          setLeavesTakenDays(dashboardData.attendance.leave_days || 0);
        }
        const mapped: LeaveRecord[] = data.map((item) => {
          const s = new Date(item.start_date);
          const e = new Date(item.end_date);
          const diffDays = Math.max(1, Math.ceil(Math.abs(e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
          return {
            id: `L-${item.id}`,
            numericId: item.id,
            startDate: item.start_date,
            endDate: item.end_date,
            totalDays: diffDays,
            type: item.is_emergency ? 'Emergency Leave' : 'Academic Leave',
            reason: item.reason,
            appliedOn: item.applied_on || 'N/A',
            status: item.status || 'PENDING',
            approvalStage: item.current_stage_label || `Stage: ${item.status}`,
            reviewComment: item.review_comment || null,
            reviewedOn: item.reviewed_on || null,
            reviewerName: item.reviewer_name || null,
            hasProof: Boolean(item.has_proof),
            proofUrl: item.proof_url || (item.has_proof ? `/api/v1/leaves/${item.id}/proof` : null),
            timeline: item.timeline,
          };
        });
        setLeaves(mapped);
      })
      .catch((err) => console.error('Failed to load leaves:', err))
      .finally(() => setLoading(false));
  }, []);

  const openLeaveJourney = (leave: LeaveRecord) => {
    setSelectedLeave(leave);
    onViewDetailsClick?.(leave);
  };

  const filteredLeaves = leaves.filter((leave) => {
    const matchesSearch = leave.reason.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          leave.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          leave.type.toLowerCase().includes(searchTerm.toLowerCase());
    const statusUpper = String(leave.status).toUpperCase();
    const matchesStatus =
      statusFilter === 'ALL'
        ? true
        : statusFilter === 'PENDING'
          ? !['APPROVED', 'REJECTED'].includes(statusUpper)
          : statusUpper === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const approvedCount = leaves.filter((l) => l.status === 'APPROVED').length;
  const rejectedCount = leaves.filter((l) => l.status === 'REJECTED').length;
  const pendingCount = leaves.length - approvedCount - rejectedCount;

  return (
    <div className="space-y-6">
      {/* Dark Hero Header (Screenshot 7 MAGIX Style) */}
      <PageHeader
        title="Leaves"
        subtitle={`${leaves.length} Total leave applications submitted`}
        actions={
          <Button
            variant="primary"
            icon={<FancyApplyLeaveIcon className="w-4 h-4" />}
            onClick={onApplyLeaveClick || (() => window.location.href = '/apply-leave')}
          >
            Apply Leave
          </Button>
        }
      />

      {/* Single-Column Full-Width Layout: Single Purple Pie Chart + Leaves Taken Card + Leave Calendar & Logs */}
      <div className="relative z-10 space-y-5">
        <RequestStatsRow
          pieTitle="Leave Status Overview"
          pieSubtitle="Approved, in review, and rejected leave applications"
          approvedCount={approvedCount}
          inReviewCount={pendingCount}
          rejectedCount={rejectedCount}
          takenTitle="Leaves Taken"
          takenCount={leavesTakenDays}
          takenSubtitle="Leave days counted from marked attendance"
          takenIcon={<FancyLeaveIcon className="w-5 h-5" />}
        />

        {/* Single Combined Leave Calendar & Logs Card */}
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-text-primary">Leave Calendar & Logs</h3>
              <p className="text-[11px] text-text-muted mt-0.5">{leaves.length} total leave applications</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { value: 'ALL', label: 'All' },
                { value: 'PENDING', label: 'Pending' },
                { value: 'APPROVED', label: 'Approved' },
                { value: 'REJECTED', label: 'Rejected' },
              ].map((pill) => (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setStatusFilter(pill.value)}
                  className={`px-3 py-1 rounded-pill text-[11px] font-semibold transition-colors ${
                    statusFilter === pill.value
                      ? 'bg-hero text-white'
                      : 'border border-border text-text-secondary hover:bg-surface-elevated'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <Input
            placeholder="Search by reason, ID, or type..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />

          {filteredLeaves.length === 0 ? (
            <EmptyState
              title="No Leave Records Found"
              description="No leave applications match your search or filter criteria."
              action={{
                label: "Apply Leave",
                onClick: onApplyLeaveClick || (() => window.location.href = '/apply-leave'),
                icon: <FancyApplyLeaveIcon className="w-4 h-4" />
              }}
            />
          ) : (
            <div className="space-y-2.5">
              {filteredLeaves.map((leave) => (
                <div
                  key={leave.id}
                  onClick={() => openLeaveJourney(leave)}
                  className="p-3.5 rounded-xl border border-border bg-surface hover:bg-surface-elevated transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-primary-subtle text-primary font-bold text-[11px] flex items-center justify-center shrink-0">
                      {leave.totalDays}d
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-text-primary truncate flex flex-wrap items-center gap-1.5">
                        <span>{leave.type}</span>
                        <span className="font-mono text-primary font-semibold">• {leave.id}</span>
                        {leave.hasProof && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-text-muted">
                            <Paperclip className="w-3 h-3" /> Proof
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-text-muted truncate mt-0.5">{leave.reason} • {leave.approvalStage}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="px-2.5 py-1 rounded-pill bg-primary-subtle text-primary text-[10px] font-semibold">
                      {leave.endDate && leave.endDate !== leave.startDate
                        ? `${leave.startDate} → ${leave.endDate}`
                        : leave.startDate}
                    </span>
                    <StatusBadge status={leave.status} showIcon={false} size="sm" />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Eye className="w-3.5 h-3.5" />}
                      onClick={(e) => {
                        e.stopPropagation();
                        openLeaveJourney(leave);
                      }}
                    >
                      Track Journey
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Legacy Modal Hook Preserved */}
      {false && (
        <div className="hidden" />
      )}

      {/* Leave Journey & Proof Modal */}
      <RequestJourneyModal
        request={
          selectedLeave
            ? {
                id: selectedLeave.id,
                rawId: selectedLeave.numericId,
                type: 'leave',
                title: selectedLeave.type,
                startDate: selectedLeave.startDate,
                endDate: selectedLeave.endDate,
                appliedOn: selectedLeave.appliedOn,
                status: selectedLeave.status,
                currentStage: selectedLeave.approvalStage,
                reason: selectedLeave.reason,
                reviewComment: selectedLeave.reviewComment,
                reviewedOn: selectedLeave.reviewedOn,
                reviewerName: selectedLeave.reviewerName,
                hasProof: selectedLeave.hasProof,
                proofUrl: selectedLeave.proofUrl,
                timeline: selectedLeave.timeline,
              }
            : null
        }
        onClose={() => setSelectedLeave(null)}
        onUploadProof={async (file) => {
          if (!selectedLeave) return;
          try {
            await leavesApi.uploadProof(selectedLeave.numericId, file);
            const proofUrl = `/api/v1/leaves/${selectedLeave.numericId}/proof`;
            setSelectedLeave({
              ...selectedLeave,
              hasProof: true,
              proofUrl,
            });
            setLeaves((prev) =>
              prev.map((l) =>
                l.numericId === selectedLeave.numericId ? { ...l, hasProof: true, proofUrl } : l
              )
            );
          } catch (err: any) {
            alert(err.message || 'Failed to upload proof document');
          }
        }}
      />
    </div>
  );
};
