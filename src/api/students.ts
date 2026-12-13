import { client } from './client';

export interface StudentRosterItem {
  id: number;
  username: string;
  full_name: string;
  register_number: string;
  email: string;
  department: string;
  class_group: string;
  attendance: {
    total_working_days: number;
    present_days: number;
    absent_days: number;
    leave_days: number;
    od_days: number;
    percentage: number;
  };
  leaves_count: number;
  ods_count: number;
}

export interface StudentDetailPayload {
  student: {
    id: number;
    full_name: string;
    username: string;
    register_number: string;
    email: string;
    department: string;
    class_group: string;
    mentor_name: string;
    faculty_name: string;
    father_name?: string | null;
  };
  attendance: {
    total_working_days: number;
    present_days: number;
    absent_days: number;
    leave_days: number;
    od_days: number;
    percentage: number;
  };
  leaves: Array<{
    id: number;
    start_date: string;
    end_date: string;
    is_emergency: boolean;
    status: string;
    reason: string;
    applied_on: string;
    review_comment?: string | null;
  }>;
  ods: Array<{
    id: number | string;
    event_date: string;
    status: string;
    reason: string;
    applied_on: string;
    review_comment?: string | null;
  }>;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  pages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export const studentsApi = {
  getStudents: () => client.get<StudentRosterItem[]>('/students'),
  getStudentsPage: (params: { page?: number; per_page?: number; search?: string }, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    qs.set('page', String(params.page || 1));
    qs.set('per_page', String(params.per_page || 25));
    if (params.search && params.search.trim()) {
      qs.set('search', params.search.trim());
    }
    return client.get<PaginatedResponse<StudentRosterItem>>(`/students?${qs.toString()}`, undefined, signal);
  },
  getStudentDetail: (studentId: number, signal?: AbortSignal) =>
    client.get<StudentDetailPayload>(`/students/${studentId}/detail`, undefined, signal),
};
