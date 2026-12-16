import React from 'react';
import {
  Check,
  Clock,
  X,
  FileText,
  Calendar,
  MessageSquare,
  UserCheck,
  Ban,
  Paperclip,
  ExternalLink,
} from 'lucide-react';
import { Modal, StatusBadge, Badge, Button, FileUpload } from './ui';
import { openProtectedFile } from '../api/client';
import type { RequestTimelineStep } from '../api/leaves';

export interface JourneyRequestItem {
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

interface RequestJourneyModalProps {
  request: JourneyRequestItem | null;
  onClose: () => void;
  onUploadProof?: (file: File) => Promise<void>;
}

function buildFallbackTimeline(req: JourneyRequestItem): RequestTimelineStep[] {
  const statusUpper = String(req.status || 'PENDING').toUpperCase();
  const stages =
    req.type === 'od'
      ? [
          { key: 'mentor', title: 'Mentor Review', role: 'Mentor' },
          { key: 'faculty', title: 'Class Faculty Review', role: 'Class Faculty' },
          { key: 'hod', title: 'HOD Final Approval', role: 'HOD' },
        ]
      : [
          { key: 'mentor', title: 'Mentor Review', role: 'Mentor' },
          { key: 'faculty', title: 'Class Faculty Review', role: 'Class Faculty' },
          { key: 'hod', title: 'HOD Final Approval', role: 'HOD' },
        ];

  const steps: RequestTimelineStep[] = [
    {
      key: 'submitted',
      title: 'Application Submitted',
      role: 'Student',
      state: 'completed',
      timestamp: req.appliedOn,
      detail: 'Submitted application for review',
    },
  ];

  const passedMap: Record<string, string[]> = {
    PENDING: [],
    EVENT_COORDINATOR_APPROVED: [],
    MENTOR_APPROVED: ['mentor'],
    FACULTY_APPROVED: ['mentor', 'faculty'],
    APPROVED: ['mentor', 'faculty', 'hod'],
  };
  const currentMap: Record<string, string> = {
    PENDING: 'mentor',
    EVENT_COORDINATOR_APPROVED: 'mentor',
    MENTOR_APPROVED: 'faculty',
    FACULTY_APPROVED: 'hod',
  };

  if (statusUpper === 'REJECTED') {
    steps.push({
      key: 'decision',
      title: 'Application Decision',
      role: 'Reviewer',
      state: 'rejected',
      actor_name: req.reviewerName || 'Reviewer',
      timestamp: req.reviewedOn || undefined,
      comment: req.reviewComment || undefined,
      detail: req.reviewerName ? `Rejected by ${req.reviewerName}` : 'Application rejected',
    });
    return steps;
  }

  const passed = passedMap[statusUpper] || [];
  const current = currentMap[statusUpper];
  for (const s of stages) {
    if (passed.includes(s.key)) {
      steps.push({
        key: s.key,
        title: s.title,
        role: s.role,
        state: 'approved',
        actor_name: s.key === 'hod' && req.reviewerName ? req.reviewerName : undefined,
        timestamp: s.key === 'hod' ? req.reviewedOn : undefined,
        comment: s.key === 'hod' ? req.reviewComment : undefined,
        detail: `${s.role} approved`,
      });
    } else if (s.key === current) {
      steps.push({
        key: s.key,
        title: s.title,
        role: s.role,
        state: 'current',
        detail: `Currently awaiting ${s.role} review`,
      });
    } else {
      steps.push({
        key: s.key,
        title: s.title,
        role: s.role,
        state: 'upcoming',
        detail: `Pending earlier approval`,
      });
    }
  }
  return steps;
}

export const RequestJourneyModal: React.FC<RequestJourneyModalProps> = ({
  request,
  onClose,
  onUploadProof,
}) => {
  if (!request) return null;

  const steps = request.timeline && request.timeline.length > 0 ? request.timeline : buildFallbackTimeline(request);
  const dateDisplay =
    request.endDate && request.endDate !== request.startDate
      ? `${request.startDate} to ${request.endDate}`
      : request.startDate;

  const isRejected = String(request.status).toUpperCase() === 'REJECTED';
  const isApproved = String(request.status).toUpperCase() === 'APPROVED';
  const fallbackProofPath =
    request.rawId !== undefined
      ? `/api/v1/${request.type === 'leave' ? 'leaves' : 'ods'}/${request.rawId}/proof`
      : null;
  const resolvedProofUrl = request.proofUrl || (request.hasProof ? fallbackProofPath : null);

  return (
    <Modal
      isOpen={!!request}
      onClose={onClose}
      title={request.type === 'leave' ? 'Leave Application Journey' : 'On Duty (OD) Journey'}
      description={`Application #${request.rawId ?? request.id} • Live Approval Tracking`}
      size="md"
    >
      <div className="space-y-5">
        {/* Summary Header Card */}
        <div className="p-4 rounded-xl bg-surface-elevated border border-border space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-text-primary">{request.title}</h4>
                <Badge variant={request.type === 'leave' ? 'primary' : 'info'} size="sm">
                  {request.type === 'leave' ? 'LEAVE' : 'ON DUTY'}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted mt-1.5">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-primary" />
                  {dateDisplay}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-text-muted" />
                  Applied {request.appliedOn}
                </span>
              </div>
            </div>
            <StatusBadge status={request.status} size="sm" />
          </div>

          <div className="pt-2 border-t border-border/70 flex items-start gap-2 text-xs text-text-secondary">
            <FileText className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
            <span>{request.reason}</span>
          </div>

          {/* Proof Viewing / Upload */}
          {resolvedProofUrl ? (
            <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                <Paperclip className="w-3.5 h-3.5 text-primary" />
                Supporting Proof Attached
              </span>
              <Button
                variant="outline"
                size="sm"
                icon={<ExternalLink className="w-3.5 h-3.5 text-primary" />}
                onClick={() =>
                  void openProtectedFile(resolvedProofUrl).catch((err) =>
                    alert(err.message || 'Unable to open proof document')
                  )
                }
              >
                View Attached Proof
              </Button>
            </div>
          ) : onUploadProof ? (
            <div className="pt-2 border-t border-border/70 space-y-1.5">
              <span className="text-xs font-medium text-text-secondary block">
                Supporting Proof Document
              </span>
              <FileUpload
                label={
                  request.type === 'leave'
                    ? 'Attach medical proof or supporting document'
                    : 'Attach event pass, invitation, or proof document'
                }
                helperText="Accepted formats: PNG, JPG, PDF up to 10MB"
                onFileSelect={async (file) => {
                  if (!file) return;
                  await onUploadProof(file);
                }}
              />
            </div>
          ) : (
            <div className="pt-2 border-t border-border/70 flex items-center gap-1.5 text-xs text-text-muted">
              <Paperclip className="w-3.5 h-3.5" />
              <span>No proof document attached</span>
            </div>
          )}

          {/* Current Location Callout */}
          <div
            className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 ${
              isApproved
                ? 'bg-success-subtle text-success'
                : isRejected
                  ? 'bg-danger-subtle text-danger'
                  : 'bg-primary-subtle text-primary'
            }`}
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>{request.currentStage}</span>
          </div>
        </div>

        {/* Flipkart-Style Vertical Stepper */}
        <div className="px-1">
          <h5 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-4">
            Approval Timeline
          </h5>
          <div className="space-y-0">
            {steps.map((step, index) => {
              const isLast = index === steps.length - 1;
              const isDone = step.state === 'completed' || step.state === 'approved';
              const isCurrent = step.state === 'current';
              const isStepRejected = step.state === 'rejected';
              const isCancelled = step.state === 'cancelled';

              const lineColor = isDone
                ? 'bg-primary'
                : isStepRejected
                  ? 'bg-danger/40'
                  : 'bg-border';

              return (
                <div key={step.key} className="relative flex gap-3.5 pb-6 last:pb-1">
                  {/* Connector Line */}
                  {!isLast && (
                    <div
                      className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${lineColor}`}
                      aria-hidden="true"
                    />
                  )}

                  {/* Checkpoint Node */}
                  <div className="relative z-10 shrink-0 mt-0.5">
                    {isDone && (
                      <div className="w-7 h-7 rounded-full bg-primary text-white flex items-center justify-center shadow-sm">
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      </div>
                    )}
                    {isCurrent && (
                      <div className="w-7 h-7 rounded-full bg-primary-subtle border-2 border-primary text-primary flex items-center justify-center ring-4 ring-primary/15">
                        <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
                      </div>
                    )}
                    {isStepRejected && (
                      <div className="w-7 h-7 rounded-full bg-danger text-white flex items-center justify-center shadow-sm">
                        <X className="w-3.5 h-3.5 stroke-[2.5]" />
                      </div>
                    )}
                    {isCancelled && (
                      <div className="w-7 h-7 rounded-full bg-bg-secondary border border-border text-text-muted flex items-center justify-center">
                        <Ban className="w-3.5 h-3.5" />
                      </div>
                    )}
                    {!isDone && !isCurrent && !isStepRejected && !isCancelled && (
                      <div className="w-7 h-7 rounded-full bg-surface border-2 border-border text-text-muted flex items-center justify-center">
                        <Clock className="w-3 h-3" />
                      </div>
                    )}
                  </div>

                  {/* Step Details */}
                  <div className="flex-1 min-w-0 pt-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs sm:text-sm font-bold ${
                          isCancelled
                            ? 'text-text-muted line-through'
                            : isStepRejected
                              ? 'text-danger'
                              : isCurrent
                                ? 'text-primary'
                                : 'text-text-primary'
                        }`}
                      >
                        {step.title}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-pill ${
                          isDone
                            ? 'bg-primary-subtle text-primary'
                            : isCurrent
                              ? 'bg-primary text-white'
                              : isStepRejected
                                ? 'bg-danger-subtle text-danger'
                                : 'bg-bg-secondary text-text-muted'
                        }`}
                      >
                        {step.state === 'completed'
                          ? 'Submitted'
                          : step.state === 'approved'
                            ? 'Approved'
                            : step.state === 'current'
                              ? 'In Progress'
                              : step.state === 'rejected'
                                ? 'Rejected'
                                : step.state === 'cancelled'
                                  ? 'Closed'
                                  : 'Pending'}
                      </span>
                    </div>

                    <p className="text-xs text-text-secondary mt-0.5">
                      {step.detail || (step.actor_name ? `${step.role}: ${step.actor_name}` : step.role)}
                    </p>

                    {step.timestamp && (
                      <div className="text-[11px] text-text-muted mt-1">{step.timestamp}</div>
                    )}

                    {step.comment && (
                      <div
                        className={`mt-2 px-3 py-2 rounded-lg text-xs flex items-start gap-2 border ${
                          isStepRejected
                            ? 'bg-danger-subtle/50 border-danger/20 text-danger'
                            : 'bg-surface-elevated border-border text-text-secondary'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>&ldquo;{step.comment}&rdquo;</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
};
