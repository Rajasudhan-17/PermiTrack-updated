import React, { useState, useEffect } from 'react';
import {
  Search,
  Eye,
  AlertCircle,
  LayoutGrid,
  List,
  Building,
  GraduationCap,
} from 'lucide-react';
import { FancyLeaveIcon, FancyOdIcon } from '../components/ui/FancyIcons';
import {
  Card,
  PageHeader,
  Badge,
  Button,
  EmptyState,
  LoadingState,
  PaginationBar,
} from '../components/ui';
import { studentsApi, StudentRosterItem, PaginationMeta } from '../api/students';
import { StudentDetailModal } from '../components/StudentDetailModal';

export const StudentsListPage: React.FC = () => {
  const [students, setStudents] = useState<StudentRosterItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({ page: 1, per_page: 25, total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Selected student for modal detail view
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadStudents = async (targetPage = page, search = debouncedSearch, signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await studentsApi.getStudentsPage(
        { page: targetPage, per_page: 25, search },
        signal
      );
      setStudents(res.items || []);
      setPagination(res.pagination || { page: targetPage, per_page: 25, total: res.items?.length || 0, pages: 1 });
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      setErrorMsg(err.message || 'Failed to fetch students list.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadStudents(page, debouncedSearch, controller.signal);
    return () => controller.abort();
  }, [page, debouncedSearch]);

  const openStudentDetail = (studentId: number) => {
    setSelectedStudentId(studentId);
  };

  const closeDetailModal = () => {
    setSelectedStudentId(null);
  };

  const filteredStudents = students;

  return (
    <div className="space-y-6">
      {/* Dark Hero Header with Search & Grid/Table Toggle (MAGIX Style) */}
      <PageHeader
        title="Students"
        subtitle={`${pagination.total} Total students`}
        heroContent={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-lg">
              <Search className="w-4 h-4 text-[#A6A3B0] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by student name, register number, email, or department..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-hero-elevated border border-white/10 rounded-pill text-xs sm:text-sm text-white placeholder:text-[#8F8C9B] focus:outline-none focus:ring-2 focus:ring-primary-pastel/60 transition-colors"
              />
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3">
              <span className="text-xs text-[#A6A3B0] font-medium">
                Showing {filteredStudents.length} of {pagination.total}
              </span>

              {/* Grid / List View Switcher */}
              <div className="inline-flex items-center p-1 rounded-pill bg-hero-elevated border border-white/10">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Card grid view"
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-primary-pastel text-hero shadow-sm'
                      : 'text-[#A6A3B0] hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Table list view"
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                    viewMode === 'table'
                      ? 'bg-primary-pastel text-hero shadow-sm'
                      : 'text-[#A6A3B0] hover:text-white'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        }
      />

      {/* Overlapping Students Surface */}
      <div className="relative z-10">
        {loading ? (
          <Card className="p-12">
            <LoadingState message="Loading students roster and attendance standing..." />
          </Card>
        ) : errorMsg ? (
          <Card className="p-8 text-center text-sm text-danger space-y-2">
            <AlertCircle className="w-8 h-8 text-danger mx-auto" />
            <p className="font-semibold">{errorMsg}</p>
            <Button variant="outline" size="sm" onClick={() => void loadStudents(page, debouncedSearch)}>Retry</Button>
          </Card>
        ) : filteredStudents.length === 0 ? (
          <EmptyState
            title="No Students Found"
            description={searchQuery ? "No student matching your search query was found." : "There are no students assigned to your view."}
          />
        ) : viewMode === 'grid' ? (
          /* Card Grid View (Screenshot 4 Style) */
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredStudents.map((s) => {
                const pct = s.attendance.percentage;
                const isGood = pct >= 80;
                return (
                  <Card
                    key={s.id}
                    hoverable
                    onClick={() => openStudentDetail(s.id)}
                    className="p-4 flex flex-col justify-between gap-3 cursor-pointer"
                  >
                    <div className="text-center space-y-1.5 pt-1">
                      <div className="w-12 h-12 rounded-full bg-primary-subtle text-primary font-bold text-base flex items-center justify-center mx-auto border border-primary-pastel">
                        {s.full_name[0].toUpperCase()}
                      </div>
                      <h3 className="text-sm font-bold text-text-primary truncate">{s.full_name}</h3>
                      <p className="text-[11px] text-text-muted font-mono">Reg: {s.register_number}</p>
                      <div className="pt-0.5">
                        <Badge variant={isGood ? 'success' : 'danger'} size="sm">
                          {pct}% Attendance
                        </Badge>
                      </div>
                    </div>

                    <div className="p-3 rounded-md bg-bg/80 text-xs space-y-1.5">
                      <div className="flex items-center gap-2 text-text-secondary truncate">
                        <Building className="w-3.5 h-3.5 text-text-muted shrink-0" />
                        <span className="truncate">{s.department}</span>
                      </div>
                      <div className="flex items-center gap-2 text-text-secondary truncate">
                        <GraduationCap className="w-3.5 h-3.5 text-text-muted shrink-0" />
                        <span className="truncate">{s.class_group}</span>
                      </div>
                    </div>

                    <div className="p-3 rounded-md bg-primary-subtle text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-text-muted">Leaves Taken</span>
                        <span className="font-bold text-text-primary">{s.leaves_count}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-text-muted">ODs Taken</span>
                        <span className="font-bold text-text-primary">{s.ods_count}</span>
                      </div>
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      fullWidth
                      icon={<Eye className="w-3.5 h-3.5" />}
                      onClick={(e) => {
                        e.stopPropagation();
                        openStudentDetail(s.id);
                      }}
                    >
                      View Details
                    </Button>
                  </Card>
                );
              })}
            </div>

            <div className="rounded-lg overflow-hidden">
              <PaginationBar
                page={pagination.page}
                pages={pagination.pages}
                total={pagination.total}
                itemCount={students.length}
                label="students"
                onPageChange={setPage}
              />
            </div>
          </div>
        ) : (
          /* Table View (Screenshot 5 Style) */
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-elevated text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                    <th className="py-3.5 px-4">Student Name</th>
                    <th className="py-3.5 px-4">Dept & Class</th>
                    <th className="py-3.5 px-4">Attendance</th>
                    <th className="py-3.5 px-4 text-center">Leaves</th>
                    <th className="py-3.5 px-4 text-center">ODs</th>
                    <th className="py-3.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {filteredStudents.map((s) => {
                    const pct = s.attendance.percentage;
                    const isGood = pct >= 80;
                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-surface-elevated/70 transition-colors group cursor-pointer"
                        onClick={() => openStudentDetail(s.id)}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-primary-subtle text-primary font-bold text-sm flex items-center justify-center shrink-0 border border-primary-pastel">
                              {s.full_name[0].toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-text-primary text-sm group-hover:text-primary transition-colors">
                                {s.full_name}
                              </div>
                              <div className="text-[11px] text-text-muted font-mono">Reg: {s.register_number}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-medium text-text-primary">{s.department}</div>
                          <div className="text-[11px] text-text-muted">{s.class_group}</div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <Badge variant={isGood ? 'success' : 'danger'} size="md">
                              {pct}% Attendance
                            </Badge>
                            <span className="text-[11px] text-text-muted">
                              ({s.attendance.present_days + s.attendance.od_days}/{s.attendance.total_working_days} Days)
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-primary bg-primary-subtle px-2.5 py-1 rounded-full text-xs">
                            <FancyLeaveIcon className="w-3.5 h-3.5" />
                            {s.leaves_count}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-info bg-info-pastel px-2.5 py-1 rounded-full text-xs">
                            <FancyOdIcon className="w-3.5 h-3.5" />
                            {s.ods_count}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <Button
                            variant="primary"
                            size="sm"
                            icon={<Eye className="w-3.5 h-3.5" />}
                            onClick={(e) => {
                              e.stopPropagation();
                              openStudentDetail(s.id);
                            }}
                          >
                            View Details
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={pagination.page}
              pages={pagination.pages}
              total={pagination.total}
              itemCount={students.length}
              label="students"
              onPageChange={setPage}
            />
          </Card>
        )}
      </div>

      {/* STUDENT DETAIL MODAL */}
      <StudentDetailModal
        studentId={selectedStudentId}
        isOpen={selectedStudentId !== null}
        onClose={closeDetailModal}
      />
    </div>
  );
};
