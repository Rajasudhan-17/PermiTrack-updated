import React, { useState, useEffect } from 'react';
import { Search, Eye, Paperclip } from 'lucide-react';
import { FancyApplyOdIcon, FancyOdIcon } from '../components/ui/FancyIcons';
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
import { leavesApi, RequestTimelineStep } from '../api/leaves';
import { odApi, OdApiItem } from '../api/od';

export interface OdRecord {
  id: string;
  numericId: number | string;
  eventTitle: string;
  eventDate: string;
  purpose: string;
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

export const MyOdsPage: React.FC<{
  onApplyOdClick?: () => void;
}> = ({ onApplyOdClick }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedOd, setSelectedOd] = useState<OdRecord | null>(null);
  const [ods, setOds] = useState<OdRecord[]>([]);
  const [odsTakenDays, setOdsTakenDays] = useState(0);
  const [, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      odApi.getOds(),
      leavesApi.getDashboard().catch(() => null),
    ])
      .then(([data, dashboardData]: [OdApiItem[], any]) => {
        if (dashboardData?.attendance) {
          setOdsTakenDays(dashboardData.attendance.od_days || 0);
        }
        const mapped: OdRecord[] = data.map((item) => ({
          id: `OD-${item.id}`,
          numericId: item.id,
          eventTitle: item.reason.includes(':') ? item.reason.split(':')[0] : 'Academic On Duty',
          eventDate: item.event_date,
          purpose: item.reason.includes(':') ? item.reason.split(':').slice(1).join(':').trim() : item.reason,
          appliedOn: item.applied_on || 'N/A',
          status: item.status || 'PENDING',
          approvalStage: item.current_stage_label || `Stage: ${item.status}`,
          reviewComment: item.review_comment || null,
          reviewedOn: item.reviewed_on || null,
          reviewerName: item.reviewer_name || null,
          hasProof: Boolean(item.has_proof),
          proofUrl: item.proof_url || (item.has_proof ? `/api/v1/ods/${item.id}/proof` : null),
          timeline: item.timeline,
        }));
        setOds(mapped);
      })
      .catch((err) => console.error('Failed to load ODs:', err))
      .finally(() => setLoading(false));
  }, []);

  const filteredOds = ods.filter((od) => {
    const matchesSearch = od.eventTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          od.purpose.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          od.id.toLowerCase().includes(searchTerm.toLowerCase());
    const statusUpper = String(od.status).toUpperCase();
    const matchesStatus =
      statusFilter === 'ALL'
        ? true
        : statusFilter === 'PENDING'
          ? !['APPROVED', 'REJECTED'].includes(statusUpper)
          : statusUpper === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const approvedCount = ods.filter((o) => o.status === 'APPROVED').length;
  const rejectedCount = ods.filter((o) => o.status === 'REJECTED').length;
  const pendingCount = ods.length - approvedCount - rejectedCount;

  return (
    <div className="space-y-6">
      {/* Dark Hero Header (Screenshot 7 MAGIX Style) */}
      <PageHeader
        title="On Duty (OD)"
        subtitle={`${ods.length} Total On Duty applications`}
        actions={
          <Button
            variant="primary"
            icon={<FancyApplyOdIcon className="w-4 h-4" />}
            onClick={onApplyOdClick || (() => window.location.href = '/apply-od')}
          >
            Apply OD
          </Button>
        }
      />

      {/* Single-Column Full-Width Layout: Single Purple Pie Chart + ODs Taken Card + OD Calendar & Logs */}
      <div className="relative z-10 space-y-5">
        <RequestStatsRow
          pieTitle="OD Status Overview"
          pieSubtitle="Approved, in review, and rejected On Duty applications"
          approvedCount={approvedCount}
          inReviewCount={pendingCount}
          rejectedCount={rejectedCount}
          takenTitle="ODs Taken"
          takenCount={odsTakenDays}
          takenSubtitle="On Duty days credited from marked attendance"
          takenIcon={<FancyOdIcon className="w-5 h-5" />}
        />

        {/* Single Combined OD Calendar & Logs Card */}
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-text-primary">OD Calendar & Logs</h3>
              <p className="text-[11px] text-text-muted mt-0.5">{ods.length} total On Duty applications</p>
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
            placeholder="Search by event title, purpose, ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />

          {filteredOds.length === 0 ? (
            <EmptyState
              title="No OD Records Found"
              description="No On Duty requests match your search or filter criteria."
              action={{
                label: "Apply OD",
                onClick: onApplyOdClick || (() => window.location.href = '/apply-od'),
                icon: <FancyApplyOdIcon className="w-4 h-4" />
              }}
            />
          ) : (
            <div className="space-y-2.5">
              {filteredOds.map((od) => (
                <div
                  key={od.id}
                  onClick={() => setSelectedOd(od)}
                  className="p-3.5 rounded-xl border border-border bg-surface hover:bg-surface-elevated transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-info-pastel text-info font-bold text-[10px] flex items-center justify-center shrink-0">
                      OD
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-text-primary truncate flex flex-wrap items-center gap-1.5">
                        <span>{od.eventTitle}</span>
                        <span className="font-mono text-info font-semibold">• {od.id}</span>
                        {od.hasProof && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-text-muted">
                            <Paperclip className="w-3 h-3" /> Proof
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-text-muted truncate mt-0.5">{od.purpose} • {od.approvalStage}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="px-2.5 py-1 rounded-pill bg-info-pastel text-info text-[10px] font-semibold">
                      {od.eventDate}
                    </span>
                    <StatusBadge status={od.status} showIcon={false} size="sm" />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Eye className="w-3.5 h-3.5" />}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOd(od);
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

      {/* OD Journey & Proof Modal */}
      <RequestJourneyModal
        request={
          selectedOd
            ? {
                id: selectedOd.id,
                rawId: selectedOd.numericId,
                type: 'od',
                title: selectedOd.eventTitle,
                startDate: selectedOd.eventDate,
                appliedOn: selectedOd.appliedOn,
                status: selectedOd.status,
                currentStage: selectedOd.approvalStage,
                reason: selectedOd.purpose,
                reviewComment: selectedOd.reviewComment,
                reviewedOn: selectedOd.reviewedOn,
                reviewerName: selectedOd.reviewerName,
                hasProof: selectedOd.hasProof,
                proofUrl: selectedOd.proofUrl,
                timeline: selectedOd.timeline,
              }
            : null
        }
        onClose={() => setSelectedOd(null)}
        onUploadProof={
          selectedOd && typeof selectedOd.numericId === 'number'
            ? async (file) => {
                const numericId = selectedOd.numericId as number;
                try {
                  await odApi.uploadProof(numericId, file);
                  const proofUrl = `/api/v1/ods/${numericId}/proof`;
                  setSelectedOd({
                    ...selectedOd,
                    hasProof: true,
                    proofUrl,
                  });
                  setOds((prev) =>
                    prev.map((o) =>
                      o.numericId === numericId ? { ...o, hasProof: true, proofUrl } : o
                    )
                  );
                } catch (err: any) {
                  alert(err.message || 'Failed to upload proof document');
                }
              }
            : undefined
        }
      />
    </div>
  );
};
