import React, { useState, useEffect } from 'react';
import { Search, Filter, Eye, Clock, FileText } from 'lucide-react';
import {
  FancyApplyLeaveIcon,
} from '../components/ui/FancyIcons';
import {
  Button,
  Card,
  Input,
  Select,
  StatusBadge,
  Badge,
  PageHeader,
  ProgressRing,
  EmptyState,
  Modal,
  Toast,
  FileUpload
} from '../components/ui';
import { openProtectedFile } from '../api/client';
import { leavesApi, LeaveApiItem } from '../api/leaves';

export interface LeaveRecord {
  id: string;
  numericId: number;
  startDate: string;
  endDate: string;
  totalDays: number;
  type: string;
  reason: string;
  appliedOn: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'UNDER_REVIEW';
  approvalStage: string;
  proofDocument?: string;
  reviewComment?: string;
  hasProof?: boolean;
  proofUrl?: string | null;
}

export const MyLeavesPage: React.FC<{
  onApplyLeaveClick?: () => void;
  onViewDetailsClick?: (leave: LeaveRecord) => void;
}> = ({ onApplyLeaveClick, onViewDetailsClick }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedLeave, setSelectedLeave] = useState<LeaveRecord | null>(null);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    leavesApi.getLeaves()
      .then((data: LeaveApiItem[]) => {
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
            status: (item.status as any) || 'PENDING',
            approvalStage: `Stage: ${item.status}`,
            reviewComment: item.review_comment,
            hasProof: item.has_proof,
            proofUrl: item.proof_url,
          };
        });
        setLeaves(mapped);
      })
      .catch((err) => console.error('Failed to load leaves:', err))
      .finally(() => setLoading(false));
  }, []);

  const filteredLeaves = leaves.filter((leave) => {
    const matchesSearch = leave.reason.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          leave.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          leave.type.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || leave.status === statusFilter;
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

      {/* Screenshot 7 Asymmetric Layout: Left 9 cols (3 Donuts + 2 Cards) + Right 3 cols Tall Card */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">

        {/* Left 9 Columns */}
        <div className="lg:col-span-9 space-y-5">
          {/* Top 3 Donut Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card hoverable className="p-5">
              <h3 className="text-sm font-bold text-text-primary mb-4">Approved Leave</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={approvedCount} max={Math.max(1, leaves.length)} size={82} strokeWidth={9} variant="success">
                  <span className="text-base font-bold text-text-primary font-display leading-none">{leaves.length}</span>
                  <span className="text-[10px] text-text-muted mt-0.5">Total</span>
                </ProgressRing>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#9ED298] mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{approvedCount}</div>
                      <div className="text-[11px] text-text-muted">Approved</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-hero mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{Math.max(0, leaves.length - approvedCount)}</div>
                      <div className="text-[11px] text-text-muted">Other</div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            <Card hoverable className="p-5">
              <h3 className="text-sm font-bold text-text-primary mb-4">In Review</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={pendingCount} max={Math.max(1, leaves.length)} size={82} strokeWidth={9} variant="primary">
                  <span className="text-base font-bold text-text-primary font-display leading-none">{leaves.length}</span>
                  <span className="text-[10px] text-text-muted mt-0.5">Total</span>
                </ProgressRing>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary-pastel mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{pendingCount}</div>
                      <div className="text-[11px] text-text-muted">Pending</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-hero mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{approvedCount + rejectedCount}</div>
                      <div className="text-[11px] text-text-muted">Reviewed</div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            <Card hoverable className="p-5">
              <h3 className="text-sm font-bold text-text-primary mb-4">Closed / Rejected</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={rejectedCount} max={Math.max(1, leaves.length)} size={82} strokeWidth={9} variant="danger">
                  <span className="text-base font-bold text-text-primary font-display leading-none">{leaves.length}</span>
                  <span className="text-[10px] text-text-muted mt-0.5">Total</span>
                </ProgressRing>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#F29D9A] mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{rejectedCount}</div>
                      <div className="text-[11px] text-text-muted">Rejected</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-hero mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{approvedCount}</div>
                      <div className="text-[11px] text-text-muted">Approved</div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* Bottom 2-Column Split: Applied Leaves + Searchable History */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left (5 cols): Applied Leaves List (Exact Screenshot 7 Card) */}
            <Card className="xl:col-span-5 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-text-primary">Applied Leaves</h3>
                <span className="text-[11px] text-text-muted font-medium">{leaves.length} items</span>
              </div>

              {leaves.length === 0 ? (
                <p className="text-xs text-text-muted py-6 text-center">No leaves submitted yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {leaves.slice(0, 8).map((leave) => (
                    <div
                      key={leave.id}
                      onClick={() => setSelectedLeave(leave)}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 cursor-pointer hover:bg-surface-elevated/60 -mx-2 px-2 rounded-md transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-text-primary truncate">{leave.startDate}</div>
                        <div className="text-[11px] text-text-muted truncate mt-0.5">{leave.reason}</div>
                      </div>
                      <StatusBadge status={leave.status} showIcon={false} size="sm" />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Right (7 cols): Leave Requests Directory & Filters */}
            <Card className="xl:col-span-7 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-base font-bold text-text-primary">Leave Calendar & Logs</h3>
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
                      onClick={() => setSelectedLeave(leave)}
                      className="p-3 rounded-pill border border-border bg-surface hover:bg-surface-elevated transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 pl-1">
                        <div className="w-8 h-8 rounded-full bg-primary-subtle text-primary font-bold text-[11px] flex items-center justify-center shrink-0">
                          {leave.totalDays}d
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-text-primary truncate">
                            {leave.type} <span className="font-mono text-primary font-semibold">• {leave.id}</span>
                          </div>
                          <div className="text-[11px] text-text-muted truncate">{leave.reason}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="hidden sm:inline-block px-2.5 py-1 rounded-pill bg-primary-subtle text-primary text-[10px] font-semibold">
                          {leave.startDate}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Eye className="w-3.5 h-3.5" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLeave(leave);
                          }}
                        >
                          View
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>

        {/* Right 3 Columns: Tall Policy & Calendar Card (Screenshot 7 Holidays Card) */}
        <Card className="lg:col-span-3 p-5 space-y-4">
          <h3 className="text-base font-bold text-text-primary">Leave Policy & Rules</h3>
          <div className="space-y-3.5">
            {[
              { code: '01', unit: 'DAY', title: 'Single Day Leave', sub: 'Mentor + Faculty sign-off' },
              { code: '02+', unit: 'MED', title: 'Medical Certificate', sub: 'Proof required for 2+ days' },
              { code: '80%', unit: 'MIN', title: 'Attendance Floor', sub: 'Maintain semester eligibility' },
              { code: 'EMG', unit: 'FAST', title: 'Emergency Leave', sub: 'Priority review routing' },
              { code: 'HOD', unit: 'SIGN', title: 'Final Executive', sub: 'HOD approval completes flow' },
              { code: 'PDF', unit: 'DOC', title: 'Protected Proof', sub: 'PNG, JPG, PDF up to 10MB' },
            ].map((rule) => (
              <div key={rule.title} className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-md bg-bg-secondary flex flex-col items-center justify-center shrink-0">
                  <span className="text-xs font-bold text-text-primary leading-none">{rule.code}</span>
                  <span className="text-[9px] font-semibold text-text-muted mt-0.5">{rule.unit}</span>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-text-primary truncate">{rule.title}</div>
                  <div className="text-[11px] text-text-muted truncate">{rule.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Legacy Modal Hook Preserved */}
      {false && (
        <div className="hidden" />
      )}

      {/* Leave Detail Modal */}
      {selectedLeave && (
        <Modal
          isOpen={Boolean(selectedLeave)}
          onClose={() => setSelectedLeave(null)}
          title={`Leave Request Details — ${selectedLeave.id}`}
          description={`Applied on ${selectedLeave.appliedOn}`}
          footer={
            <Button variant="secondary" onClick={() => setSelectedLeave(null)}>
              Close
            </Button>
          }
        >
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="grid grid-cols-2 gap-4 p-3 bg-bg-secondary rounded-lg border border-border">
              <div>
                <span className="text-text-muted block text-xs">Status:</span>
                <StatusBadge status={selectedLeave.status} size="sm" className="mt-1" />
              </div>
              <div>
                <span className="text-text-muted block text-xs">Category:</span>
                <span className="font-semibold text-text-primary">{selectedLeave.type}</span>
              </div>
              <div>
                <span className="text-text-muted block text-xs">Start Date:</span>
                <span className="font-medium text-text-primary">{selectedLeave.startDate}</span>
              </div>
              <div>
                <span className="text-text-muted block text-xs">End Date:</span>
                <span className="font-medium text-text-primary">{selectedLeave.endDate}</span>
              </div>
            </div>

            <div>
              <span className="text-text-muted block text-xs font-medium mb-1">Reason Description:</span>
              <p className="p-3 bg-surface-elevated rounded-lg border border-border text-text-primary leading-relaxed">
                {selectedLeave.reason}
              </p>
            </div>

            <div>
              <span className="text-text-muted block text-xs font-medium mb-1">Approval Stage:</span>
              <div className="p-2.5 bg-primary-subtle text-primary rounded-lg border border-primary/20 font-medium">
                {selectedLeave.approvalStage}
              </div>
            </div>

            {selectedLeave.hasProof ? (
              <div>
                <span className="text-text-muted block text-xs font-medium mb-1">Supporting Proof Document:</span>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<FileText className="w-4 h-4 text-primary" />}
                  onClick={() =>
                    void openProtectedFile(
                      selectedLeave.proofUrl || `/api/v1/leaves/${selectedLeave.numericId}/proof`
                    ).catch((err) => alert(err.message || 'Unable to open proof document'))
                  }
                >
                  View Attached Proof Document
                </Button>
              </div>
            ) : (
              <div>
                <span className="text-text-muted block text-xs font-medium mb-1">Upload Supporting Proof Document:</span>
                <FileUpload
                  label="Attach medical proof or supporting document"
                  helperText="Accepted formats: PNG, JPG, PDF up to 10MB"
                  onFileSelect={async (file) => {
                    if (!file) return;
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
            )}

            {selectedLeave.reviewComment && (
              <div>
                <span className="text-text-muted block text-xs font-medium mb-1">Faculty / Mentor Review Comment:</span>
                <div className="p-3 bg-bg-secondary rounded-lg border border-border text-text-secondary italic">
                  "{selectedLeave.reviewComment}"
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
