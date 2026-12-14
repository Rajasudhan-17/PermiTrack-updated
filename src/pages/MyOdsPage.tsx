import React, { useState, useEffect } from 'react';
import { Search, Filter, Eye, FileText } from 'lucide-react';
import { FancyApplyOdIcon } from '../components/ui/FancyIcons';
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
  FileUpload
} from '../components/ui';
import { openProtectedFile } from '../api/client';
import { odApi, OdApiItem } from '../api/od';

export interface OdRecord {
  id: string;
  numericId: number;
  eventTitle: string;
  eventDate: string;
  purpose: string;
  appliedOn: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'UNDER_REVIEW';
  approvalStage: string;
  proofDocument?: string;
  reviewComment?: string;
  hasProof?: boolean;
  proofUrl?: string | null;
}

export const MyOdsPage: React.FC<{
  onApplyOdClick?: () => void;
}> = ({ onApplyOdClick }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedOd, setSelectedOd] = useState<OdRecord | null>(null);
  const [ods, setOds] = useState<OdRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    odApi.getOds()
      .then((data: OdApiItem[]) => {
        const mapped: OdRecord[] = data.map((item) => ({
          id: `OD-${item.id}`,
          numericId: item.id,
          eventTitle: item.reason.includes(':') ? item.reason.split(':')[0] : 'Academic On Duty',
          eventDate: item.event_date,
          purpose: item.reason.includes(':') ? item.reason.split(':').slice(1).join(':').trim() : item.reason,
          appliedOn: item.applied_on || 'N/A',
          status: (item.status as any) || 'PENDING',
          approvalStage: `Stage: ${item.status}`,
          reviewComment: item.review_comment,
          hasProof: item.has_proof,
          proofUrl: item.proof_url,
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
    const matchesStatus = statusFilter === 'ALL' || od.status === statusFilter;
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

      {/* Asymmetric Screenshot 7 Grid */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-9 space-y-5">
          {/* Top 3 Donut Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card hoverable className="p-5">
              <h3 className="text-sm font-bold text-text-primary mb-4">Approved ODs</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={approvedCount} max={Math.max(1, ods.length)} size={82} strokeWidth={9} variant="info">
                  <span className="text-base font-bold text-text-primary font-display leading-none">{ods.length}</span>
                  <span className="text-[10px] text-text-muted mt-0.5">Total</span>
                </ProgressRing>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#9AD6F5] mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{approvedCount}</div>
                      <div className="text-[11px] text-text-muted">Credited</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-hero mt-1 shrink-0" />
                    <div>
                      <div className="font-bold text-text-primary">{Math.max(0, ods.length - approvedCount)}</div>
                      <div className="text-[11px] text-text-muted">Other</div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            <Card hoverable className="p-5">
              <h3 className="text-sm font-bold text-text-primary mb-4">In Review</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={pendingCount} max={Math.max(1, ods.length)} size={82} strokeWidth={9} variant="primary">
                  <span className="text-base font-bold text-text-primary font-display leading-none">{ods.length}</span>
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
              <h3 className="text-sm font-bold text-text-primary mb-4">Rejected ODs</h3>
              <div className="flex items-center gap-4">
                <ProgressRing value={rejectedCount} max={Math.max(1, ods.length)} size={82} strokeWidth={9} variant="danger">
                  <span className="text-base font-bold text-text-primary font-display leading-none">{ods.length}</span>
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

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <Card className="xl:col-span-5 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-text-primary">Applied ODs</h3>
                <span className="text-[11px] text-text-muted font-medium">{ods.length} items</span>
              </div>
              {ods.length === 0 ? (
                <p className="text-xs text-text-muted py-6 text-center">No ODs submitted yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {ods.slice(0, 8).map((od) => (
                    <div
                      key={od.id}
                      onClick={() => setSelectedOd(od)}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 cursor-pointer hover:bg-surface-elevated/60 -mx-2 px-2 rounded-md transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-text-primary truncate">{od.eventDate}</div>
                        <div className="text-[11px] text-text-muted truncate mt-0.5">{od.eventTitle}</div>
                      </div>
                      <StatusBadge status={od.status} showIcon={false} size="sm" />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="xl:col-span-7 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-base font-bold text-text-primary">OD Schedule & Events</h3>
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
                      className="p-3 rounded-pill border border-border bg-surface hover:bg-surface-elevated transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 pl-1">
                        <div className="w-8 h-8 rounded-full bg-info-pastel text-info font-bold text-[10px] flex items-center justify-center shrink-0">
                          OD
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-text-primary truncate">
                            {od.eventTitle} <span className="font-mono text-info font-semibold">• {od.id}</span>
                          </div>
                          <div className="text-[11px] text-text-muted truncate">{od.purpose}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="hidden sm:inline-block px-2.5 py-1 rounded-pill bg-info-pastel text-info text-[10px] font-semibold">
                          {od.eventDate}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Eye className="w-3.5 h-3.5" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedOd(od);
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

        {/* Right 3 Columns: OD Policy Card */}
        <Card className="lg:col-span-3 p-5 space-y-4">
          <h3 className="text-base font-bold text-text-primary">OD Approval Stages</h3>
          <div className="space-y-3.5">
            {[
              { code: '24h', unit: 'PRE', title: 'Prior Submission', sub: 'Apply before event date' },
              { code: 'EC', unit: 'REV', title: 'Event Coordinator', sub: 'Verifies event participation' },
              { code: 'MTR', unit: 'REV', title: 'Mentor Review', sub: 'Checks attendance eligibility' },
              { code: 'FAC', unit: 'REV', title: 'Class Advisor', sub: 'Validates class schedule' },
              { code: 'HOD', unit: 'FIN', title: 'HOD Sign-Off', sub: 'Credits attendance automatically' },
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

      {/* OD Detail Modal */}
      {selectedOd && (
        <Modal
          isOpen={Boolean(selectedOd)}
          onClose={() => setSelectedOd(null)}
          title={`OD Request Details — ${selectedOd.id}`}
          description={`Applied on ${selectedOd.appliedOn}`}
          footer={
            <Button variant="secondary" onClick={() => setSelectedOd(null)}>
              Close
            </Button>
          }
        >
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="grid grid-cols-2 gap-4 p-3 bg-bg-secondary rounded-lg border border-border">
              <div>
                <span className="text-text-muted block text-xs">Status:</span>
                <StatusBadge status={selectedOd.status} size="sm" className="mt-1" />
              </div>
              <div>
                <span className="text-text-muted block text-xs">Event Date:</span>
                <span className="font-semibold text-text-primary">{selectedOd.eventDate}</span>
              </div>
            </div>

            <div>
              <span className="text-text-muted block text-xs font-medium mb-1">Event Title:</span>
              <p className="font-semibold text-text-primary text-sm">{selectedOd.eventTitle}</p>
            </div>

            <div>
              <span className="text-text-muted block text-xs font-medium mb-1">Purpose / Role:</span>
              <p className="p-3 bg-surface-elevated rounded-lg border border-border text-text-primary leading-relaxed">
                {selectedOd.purpose}
              </p>
            </div>

            <div>
              <span className="text-text-muted block text-xs font-medium mb-1">Approval Stage:</span>
              <div className="p-2.5 bg-info-subtle text-info rounded-lg border border-info/20 font-medium">
                {selectedOd.approvalStage}
              </div>
            </div>

            {selectedOd.hasProof ? (
              <div>
                <span className="text-text-muted block text-xs font-medium mb-1">Supporting Proof Document:</span>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<FileText className="w-4 h-4 text-info" />}
                  onClick={() =>
                    void openProtectedFile(
                      selectedOd.proofUrl || `/api/v1/ods/${selectedOd.numericId}/proof`
                    ).catch((err) => alert(err.message || 'Unable to open proof document'))
                  }
                >
                  View Attached Event Pass / Proof
                </Button>
              </div>
            ) : (
              <div>
                <span className="text-text-muted block text-xs font-medium mb-1">Upload Event Pass / Supporting Proof:</span>
                <FileUpload
                  label="Attach event pass, invitation, or proof brochure"
                  helperText="Accepted formats: PNG, JPG, PDF up to 10MB"
                  onFileSelect={async (file) => {
                    if (!file) return;
                    try {
                      await odApi.uploadProof(selectedOd.numericId, file);
                      const proofUrl = `/api/v1/ods/${selectedOd.numericId}/proof`;
                      setSelectedOd({
                        ...selectedOd,
                        hasProof: true,
                        proofUrl,
                      });
                      setOds((prev) =>
                        prev.map((o) =>
                          o.numericId === selectedOd.numericId ? { ...o, hasProof: true, proofUrl } : o
                        )
                      );
                    } catch (err: any) {
                      alert(err.message || 'Failed to upload proof document');
                    }
                  }}
                />
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
