import { studentPhotoValidationMessage } from './student-photo';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

export type SessionUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  mustChangePassword?: boolean;
  roles?: Array<{ name: string; permissions: string[] }>;
  officeModes?: string[];
  officeRoles?: Array<{ name: string; permissions: string[] }>;
  officeMode?: string;
};

export type ManagedUser = {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  loginCode?: string;
  status: 'active' | 'suspended' | 'archived';
  mustChangePassword: boolean;
  lastLoginAt?: string;
  roleIds: Array<{ _id: string; name: string }>;
};

export type ManagedRole = { _id: string; name: string; permissions: string[] };
export type AuditLogRecord = {
  previous?: string; current?: string;
  _id: string;
  actorId?: { _id: string; firstName: string; lastName: string } | string | null;
  action: string;
  entityType: string;
  entityId?: string;
  createdAt: string;
};

export type AdminDashboard = {
  students: number;
  attendance: Array<{ _id: string; count: number }>;
  invoices: Array<{ _id: string; count: number; balance: number }>;
  finance: { billed: number; collected: number; outstanding: number };
  cbt: { attempts: number; averagePercentage: number };
  support: { openTickets: number };
  maintenance: { openRequests: number };
  staff: { currentlyClockedIn: number };
  admissions: { newInquiries: number };
};

export type AttendanceRecord = {
  _id: string;
  studentId: { _id: string; admissionNumber: string; userId: { firstName: string; lastName: string } } | string;
  classId: string;
  date: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  remarks?: string;
};

export type AttendancePoint = {classId:string;present:number;late:number;absent:number};
export type AttendanceCommand = {
  insights?: {
    threshold:number;
    daily:Array<AttendancePoint & {date:string}>;
    terms:Array<AttendancePoint & {name:string;start:string}>;
    followUps:Array<{studentId:string;classId:string;name:string;admissionNumber:string;absent:string[];late:string[];guardianContacts:AttendanceCommand['absenceAlerts'][number]['guardianContacts']}>;
  };
  years?:Array<Pick<SchoolYear,'_id'|'name'|'status'>>;
  roster?:Array<{studentId:string;name:string;admissionNumber:string;status:AttendanceRecord['status']|'unmarked'}>;
  date: string;
  classes: Array<{
    _id: string;
    name: string;
    level: string;
    section?:string;
    arm?:string;
    schoolYearId?:string;
    enrolled: number;
    counts: { present: number; absent: number; late: number; excused: number; unmarked: number };
  }>;
  absenceAlerts: Array<{
    studentId: string;
    admissionNumber: string;
    studentName: string;
    classId: string;
    consecutiveRecordedAbsences: number;
    guardianContacts: Array<{ name: string; email: string; phoneNumber?: string; relationship: string; isPrimaryContact: boolean }>;
  }>;
  absentStudents: Array<{
    studentId: string;
    admissionNumber: string;
    studentName: string;
    classId: string;
    className: string;
    guardianContacts: Array<{ name: string; email: string; phoneNumber?: string; relationship: string; isPrimaryContact: boolean }>;
  }>;
};

export type AttendanceReportStatus = 'all' | 'present' | 'absent' | 'late' | 'excused';
export type AttendanceReportRow = {
  id: string;
  studentName: string;
  admissionNumber: string;
  date: string;
  recordedAt: string;
  status: Exclude<AttendanceReportStatus, 'all'>;
  className: string;
  subjectName: string;
};

export type AssignmentPrompt=Pick<CbtQuestionRecord,'type'|'options'|'points'|'questionText'> & {topic?:string};
export type AssignmentItem=AssignmentPrompt & {correctAnswer:string};
export type AssignmentResponse={status:string;submittedAt?:string;answers?:string[];answerText?:string};
export type AssignmentRecord = {
  questions?:AssignmentPrompt[];
  submission?:AssignmentResponse;
  _id: string;
  title: string;
  description: string;
  subjectId: { _id: string; name: string; code: string } | string;
  classId: string;
  dueAt: string;
  status: 'draft' | 'published' | 'closed';
};

export type AssessmentRecord = {
  cbtExamId?:string;
  _id: string;
  title: string;
  type: 'test' | 'exam' | 'project' | 'assignment';
  subjectId: { _id: string; name: string; code: string } | string;
  classId: string;
  schoolYearId: string;
  term: string;
  maxScore: number;
  published: boolean;
  createdAt?: string;
};

export type GradeRecord = {
  _id: string;
  assessmentId: AssessmentRecord | string;
  studentId: string;
  score: number;
  grade?: string;
  remarks?: string;
  createdAt?: string;
};

export type SchoolYear = { weekdays?:number[]; _id: string; name: string; startsAt: string; endsAt: string; status: 'planned' | 'active' | 'closed' };
export type SchoolTerm = { events?: CalendarEvent[]; updatedAt?:string; _id: string; schoolYearId: string; name: string; order: number; startsAt?: string; endsAt?: string };
export type SchoolSubject = { _id: string; name: string; code: string; description?: string };
export type ClassSection = { name: string; levels: string[] };
export type SchoolClass = { plannedSubjects?:string[]; section?: string; arm?: string; _id: string; name: string; level: string; schoolYearId: string; classTeacherId?: string | { _id: string; userId?: { firstName: string; lastName: string } } | null };
export type TeacherStaff = { _id: string; employeeNumber: string; userId: { firstName: string; lastName: string } };
export type TeachingAssignmentRecord = {
  _id: string;
  staffId: { _id: string; employeeNumber: string; userId: { firstName: string; lastName: string } };
  classId: { _id: string; name: string; level: string };
  subjectId: { _id: string; name: string; code: string };
};
export type StaffRecord = { _id: string; employeeNumber: string; department?: string; jobTitle: string; phoneNumber?: string; nationalId?: string; employmentStatus: 'active' | 'on_leave' | 'ended'; hireDate?: string; userId: { _id: string; firstName: string; lastName: string; email: string } };
export type SchoolStudent = {
  _id: string;
  admissionNumber: string;
  userId: { firstName: string; lastName: string; email?: string };
  classId?: { _id: string; name: string; level: string };
  photoUrl?: string;
};
export type StudentDirectoryRecord = SchoolStudent & {
  admissionDate?: string;
  dateOfBirth?: string;
  gender?: 'female' | 'male' | 'other' | 'undisclosed';
  address?: string;
  enrollmentStatus?: 'active' | 'withdrawn' | 'graduated';
  userId: SchoolStudent['userId'] & { middleName?: string; loginCode?: string };
};
export type StudentDirectoryPage = {
  students: StudentDirectoryRecord[];
  pagination: { page: number; limit: number; total: number; pages: number };
};
export type GuardianRelationshipRecord = {
  _id: string;
  studentId: { _id: string; admissionNumber: string; userId: { firstName: string; lastName: string }; classId?: { name: string; level: string } };
  guardianId: { _id: string; firstName: string; lastName: string; email: string; status: string; phoneNumber?: string; whatsappNumber?: string; whatsappSameAsPhone?: boolean; householdAddress?: string };
  relationship: string;
  phoneNumber?: string;
  isPrimaryContact: boolean;
  updatedAt: string;
};
export type GuardianOptionStudent = {
  _id: string;
  admissionNumber: string;
  userId: { firstName: string; lastName: string };
  classId?: { name: string; level: string };
};
export type GuardianOptionUser = { _id: string; firstName: string; lastName: string; email: string };
export type ManagedReportCard = { _id: string; studentId: SchoolStudent; classId?: string | { _id: string; name: string; level: string; section?: string; arm?: string } | null; classResolution?: 'snapshot' | 'enrollment' | 'unresolved'; schoolYearId: { _id: string; name: string }; term: string; subjects: Array<{ subjectName: string; average: number; grade: string; gradeRemark?: string }>; average: number; position?: number; teacherComment?: string; principalComment?: string; publishedAt?: string };
export type ResultGateRule =
  | { scope: 'global'; minimumPaidPercent: number }
  | { scope: 'class'; classId: string; minimumPaidPercent: number }
  | { scope: 'category'; category: string; minimumPaidPercent: number }
  | { scope: 'class_category'; classId: string; category: string; minimumPaidPercent: number };
export type ResultGateExceptionRecord = {
  _id: string;
  studentId: { _id: string; admissionNumber: string; userId: { firstName: string; lastName: string } };
  schoolYearId: { _id: string; name: string };
  term: string;
  reason: string;
  grantedBy: { firstName: string; lastName: string };
  createdAt: string;
  revokedAt?: string;
};
export type SupportPerson = { _id: string; firstName: string; lastName: string };
export type SupportTicketEvent = {
  _id: string;
  type: 'submitted' | 'assigned' | 'status_changed' | 'note';
  actorId?: SupportPerson | null;
  status?: 'new' | 'under_review' | 'resolved';
  assigneeId?: SupportPerson | null;
  message?: string;
  createdAt: string;
};
export type SupportTicketRecord = {
  _id: string;
  ticketNumber: string;
  anonymous: boolean;
  category: 'suggestion' | 'complaint' | 'incident';
  subject: string;
  description: string;
  status: 'new' | 'under_review' | 'resolved';
  submitterId?: SupportPerson | null;
  assignedTo?: SupportPerson | null;
  events: SupportTicketEvent[];
  createdAt: string;
  updatedAt: string;
};
export type HelpChatResponse = {
  answer: string;
  sources: Array<{ title: string; href: string }>;
  kind: 'verified' | 'data' | 'support' | 'ai-limited' | 'ai-unavailable';
  aiAssisted?: boolean;
};
export type InventoryItemRecord = {
  _id: string;
  name: string;
  assetTag?: string;
  category: string;
  itemType: 'asset' | 'supply';
  quantity: number;
  unit: string;
  location: string;
  condition: 'excellent' | 'good' | 'fair' | 'poor' | 'needs_repair';
  reorderLevel: number;
  notes?: string;
  active: boolean;
  movements: Array<{ _id: string; quantityChange: number; reason: string; actorId: string; createdAt: string }>;
  updatedAt: string;
};
export type MaintenanceStatus = 'submitted' | 'approved' | 'in_progress' | 'completed' | 'rejected';
export type MaintenanceRequestRecord = {
  _id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status: MaintenanceStatus;
  assetId?: Pick<InventoryItemRecord, '_id' | 'name' | 'assetTag' | 'category' | 'location'> | null;
  requestedBy: SupportPerson;
  assignedTo?: SupportPerson | null;
  approvedBy?: SupportPerson | null;
  estimatedCost?: number;
  actualCost?: number;
  events: Array<{ _id: string; action: 'submitted' | 'status_changed' | 'assigned' | 'updated'; actorId: SupportPerson; status?: MaintenanceStatus; assigneeId?: SupportPerson | null; note?: string; estimatedCost?: number; actualCost?: number; createdAt: string }>;
  createdAt: string;
  updatedAt: string;
};
export type StaffClockRecord = {
  _id: string;
  userId: (SupportPerson & { email?: string }) | string;
  staffId?: { employeeNumber: string; jobTitle: string; department?: string } | string | null;
  clockInAt: string;
  clockOutAt?: string;
  isActive: boolean;
  createdAt: string;
};
export type StaffClockSettings = { enabled: boolean; autoClockOutTime: string; timeZone: string };
export type WelfareStudent = {
  _id: string;
  admissionNumber: string;
  userId: { firstName: string; lastName: string };
  classId?: { _id: string; name: string; level: string } | null;
};
export type StudentHealthRecord = {
  _id: string;
  studentId: WelfareStudent;
  visitedAt: string;
  visitReason: string;
  medication?: string;
  allergyNote?: string;
  guardianSummary: string;
  internalNotes?: string;
  loggedBy?: SupportPerson;
  createdAt: string;
};
export type StudentConductRecord = {
  _id: string;
  studentId: WelfareStudent;
  classId?: string;
  recordType: 'discipline' | 'commendation';
  category: string;
  occurredAt: string;
  description: string;
  actionTaken?: string;
  guardianSummary: string;
  internalNotes?: string;
  recordedBy?: SupportPerson;
  createdAt: string;
};
export type MyWelfareRecords = {
  students: WelfareStudent[];
  healthRecords: Array<Pick<StudentHealthRecord, '_id' | 'studentId' | 'visitedAt' | 'visitReason' | 'medication' | 'allergyNote' | 'guardianSummary'>>;
  conductRecords: Array<Pick<StudentConductRecord, '_id' | 'studentId' | 'recordType' | 'category' | 'occurredAt' | 'guardianSummary'>>;
};
export type EnrollmentClass = { teachingSubjects?:string[]; _id: string; name: string; level: string; section?: string; arm?: string; plannedSubjects?: string[]; schoolYearId: { _id: string; name: string; startsAt: string; endsAt: string; status: SchoolYear['status'] } };
export type ClassEnrollment = { _id: string; additionalTerms?:string[]; studentId: { classId?:string; enrollmentStatus?:string; _id: string; admissionNumber: string; userId: { firstName: string; middleName?: string; lastName: string; loginCode: string } }; termId: string };
export type FinanceClass = { _id: string; name: string; level: string; section?: string; arm?: string; schoolYearId: { _id: string; name: string; status: SchoolYear['status'] } };
export type FinanceStudent = { _id: string; admissionNumber: string; userId: { firstName: string; lastName: string }; classId?: { _id: string; name: string; level: string } };
export type FeeStructureRecord = { updatedAt?:string; _id: string; name: string; category: string; schoolYearId: { _id: string; name: string; status: SchoolYear['status'] }; termId?: { _id: string; name: string; order: number } | null; classId: { _id: string; name: string; level: string; section?: string; arm?: string }; items: Array<{ name: string; amount: number }>; totalAmount: number; dueDate: string };
export type MissingTechnology=TechnologyFee & {revision:number;invoiceIds:string[]};
export type TechnologyFee = { amount: number; frequency: "term" | "session" };
export type FinanceInvoice = { pendingAdjustment?:{amount:number;revision:number}; technologyFee?: number; _id: string; studentId: FinanceStudent; feeStructureId: { _id: string; name: string; totalAmount: number; termId?: string | { _id: string; name: string } }; amount: number; amountPaid: number; balance: number; status: 'unpaid' | 'partial' | 'paid' | 'overdue'; approvalStatus?: 'pending' | 'approved' | 'rejected'; createdBy?: { firstName: string; lastName: string }; reviewedBy?: { firstName: string; lastName: string }; dueDate: string };
export type StudentInvoice = { technologyFee?: number; _id: string; feeStructureId: { _id: string; name: string; totalAmount: number }; amount: number; amountPaid: number; balance: number; status: 'unpaid' | 'partial' | 'paid' | 'overdue'; dueDate: string };
export type PaymentTransaction = { _id: string; studentId: FinanceStudent | null; invoiceId: { _id: string; amount: number; amountPaid: number; balance: number; status: string; dueDate: string; feeStructureId?: { name: string } } | null; amount: number; provider: string; transactionReference: string; status: 'pending' | 'successful' | 'failed' | 'refunded'; approvalStatus?: 'not_required' | 'pending' | 'approved' | 'rejected'; paidAt?: string; createdAt: string };
export type InvoiceOptionEnrollment = { _id: string; studentId: { _id: string; admissionNumber: string; userId: { firstName: string; lastName: string } }; classId: { _id: string; name: string; level: string }; schoolYearId: { _id: string; name: string; status: SchoolYear['status'] }; termId: { _id: string; name: string; order: number } };
export type StudentReportCard = {
  _id: string;
  studentId: { _id: string; userId?: { firstName: string; lastName: string }; admissionNumber?: string; photoUrl?: string };
  classId?: { _id: string; name: string; level: string } | null;
  schoolYearId: { _id: string; name: string };
  term: string;
  subjects: Array<{ subjectName: string; average: number; grade: string; gradeRemark?: string; cbt?: Array<{title:string;score:number;maxScore:number;type:string}>; components?: Array<{type:string;weight:number;earned:number}> }>;
  average: number;
  position?: number;
  teacherComment?: string;
  principalComment?: string;
  publishedAt: string;
};
export type BlockedReportCard = { studentId: string; studentName: string; schoolYearId: string; schoolYear: string; term: string };

export type ManagedPage = {
  _id: string;
  slug: string;
  title: string;
  sections: Array<{ key: string; heading?: string; body?: string; mediaKey?: string; order?: number }>;
  status: 'draft' | 'published';
};

export type NoticeRecord = { pinned?:boolean; urgent?:boolean; requireAcknowledgement?:boolean;
  files?: NoticeFile[];
  _id: string;
  title: string;
  body: string;
  category: string;
  audience: 'public' | 'students' | 'parents' | 'staff' | 'alumni' | 'classes';
  classIds?: string[];
  classNames?: string[];
  classTarget?: 'both' | 'parents' | 'students';
  publishAt: string;
  expiresAt?: string;
  status: 'draft' | 'published' | 'archived';
  createdAt?: string;
  updatedAt?: string;
};

export type ThemePresetId = 'sacred-ivory-emerald' | 'marthington-slate-indigo' | 'warm-parchment-burgundy';
export type SchoolSettings = {
  themePreset: ThemePresetId;
  schoolName: string;
  tagline: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    text: string;
    muted: string;
  };
};

export const themePresets: Record<ThemePresetId, { name: string; palette: SchoolSettings['palette'] }> = {
  'sacred-ivory-emerald': { name: 'Sacred Ivory & Emerald', palette: { primary: '#14532D', secondary: '#FFFFFF', accent: '#92400E', background: '#F8F9F7', text: '#0F172A', muted: '#475569' } },
  'marthington-slate-indigo': { name: 'Marthington Slate & Indigo', palette: { primary: '#1E3A8A', secondary: '#FFFFFF', accent: '#2563EB', background: '#F8FAFC', text: '#0F172A', muted: '#64748B' } },
  'warm-parchment-burgundy': { name: 'Warm Parchment & Burgundy', palette: { primary: '#7F1D1D', secondary: '#FFFFFF', accent: '#9A3412', background: '#FAF7F5', text: '#1C1917', muted: '#57534E' } }
};

export type ManagedMedia = {
  _id: string;
  key: string;
  url: string;
  altText: string;
  section?: string;
  version: number;
  isActive: boolean;
};

export type SchoolLogo = Pick<ManagedMedia, 'url' | 'altText'>;

export type AdmissionsInquiryRecord = {
  _id: string;
  parentName: string;
  email?: string;
  phone?: string;
  yearOfEntry?: string;
  message: string;
  status: 'new' | 'contacted' | 'closed';
  events: Array<{
    _id: string;
    type: 'submitted' | 'status_changed' | 'note';
    actorId?: { firstName: string; lastName: string } | string | null;
    status?: AdmissionsInquiryRecord['status'];
    note?: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
};

export async function request<T>(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem('sapienza.token');
  const officeMode = localStorage.getItem('sapienza.officeMode');
  if (officeMode && !['GET', 'HEAD', 'OPTIONS'].includes((options.method ?? 'GET').toUpperCase())) {
    throw new Error('Changes are unavailable while previewing an office. Switch to your own access to continue.');
  }
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(officeMode && path !== '/auth/me' ? { 'X-Office-Mode': officeMode } : {}), ...options.headers }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong');
  return data as T;
}

export function resultGatingPolicy() {
  return request<{ rules: ResultGateRule[] }>('/finance/result-gating');
}

export function saveResultGatingPolicy(rules: ResultGateRule[]) {
  return request<{ rules: ResultGateRule[] }>('/finance/result-gating', { method: 'PUT', body: JSON.stringify({ rules }) });
}

export type AbsenceNotificationPolicy = { enabled: boolean; channels: { inApp: boolean; email: boolean; sms: boolean } };
export type AbsenceNotificationDelivery = {
  studentId: string;
  recipientId: string;
  channel: 'in_app' | 'email' | 'sms';
  status: 'attempting' | 'delivered' | 'accepted' | 'failed' | 'skipped';
  outcome?: string;
  attemptedAt?: string;
  createdAt: string;
};

export function absenceNotificationSettings() {
  return request<{ policy: AbsenceNotificationPolicy }>('/operations/absence-notifications');
}

export function saveAbsenceNotificationSettings(policy: AbsenceNotificationPolicy) {
  return request<{ policy: AbsenceNotificationPolicy }>('/operations/absence-notifications', { method: 'PUT', body: JSON.stringify(policy) });
}

export function absenceNotificationDeliveries() {
  return request<{ deliveries: AbsenceNotificationDelivery[] }>('/operations/absence-notifications/deliveries');
}

export function resultGatingExceptions() {
  return request<{ exceptions: ResultGateExceptionRecord[] }>('/finance/result-gating/exceptions');
}

export function grantResultGatingException(input: { studentId: string; schoolYearId: string; term: string; reason: string }) {
  return request<{ exception: ResultGateExceptionRecord }>('/finance/result-gating/exceptions', { method: 'POST', body: JSON.stringify(input) });
}

export function revokeResultGatingException(id: string) {
  return request<{ exception: ResultGateExceptionRecord }>(`/finance/result-gating/exceptions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function createSupportTicket(input: { category: SupportTicketRecord['category']; subject: string; description: string; anonymous: boolean }) {
  return request<{ ticket: SupportTicketRecord }>('/support/tickets', { method: 'POST', body: JSON.stringify(input) });
}

export function mySupportTickets() {
  return request<{ tickets: SupportTicketRecord[] }>('/support/my-tickets');
}

export function supportTickets(status?: SupportTicketRecord['status']) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return request<{ tickets: SupportTicketRecord[] }>(`/support/tickets${query}`);
}

export function assignedSupportTickets() {
  return request<{ tickets: SupportTicketRecord[] }>('/support/assigned-tickets');
}

export function supportAssignees() {
  return request<{ assignees: SupportPerson[] }>('/support/assignees');
}

export function helpChat(question: string, currentPath: string) {
  return request<HelpChatResponse>('/help/chat', {
    method: 'POST',
    body: JSON.stringify({ question, currentPath })
  });
}

export function updateSupportTicket(id: string, input: { status?: SupportTicketRecord['status']; assignedTo?: string | null; note?: string }) {
  return request<{ ticket: SupportTicketRecord }>(`/support/tickets/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function inventoryItems() {
  return request<{ items: InventoryItemRecord[] }>('/facilities/inventory/items');
}

export function createInventoryItem(input: Omit<InventoryItemRecord, '_id' | 'active' | 'movements' | 'updatedAt'>) {
  return request<{ item: InventoryItemRecord }>('/facilities/inventory/items', { method: 'POST', body: JSON.stringify(input) });
}

export function updateInventoryItem(id: string, input: Partial<Pick<InventoryItemRecord, 'name' | 'assetTag' | 'category' | 'itemType' | 'unit' | 'location' | 'condition' | 'reorderLevel' | 'notes' | 'active'>>) {
  return request<{ item: InventoryItemRecord }>(`/facilities/inventory/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function adjustInventoryItem(id: string, input: { quantityChange: number; reason: string }) {
  return request<{ item: InventoryItemRecord }>(`/facilities/inventory/items/${encodeURIComponent(id)}/adjust`, { method: 'POST', body: JSON.stringify(input) });
}

export function createMaintenanceRequest(input: { title: string; category: string; location: string; description: string; priority: MaintenanceRequestRecord['priority']; assetId?: string; estimatedCost?: number }) {
  return request<{ request: MaintenanceRequestRecord }>('/facilities/maintenance/requests', { method: 'POST', body: JSON.stringify(input) });
}

export function myMaintenanceRequests() {
  return request<{ requests: MaintenanceRequestRecord[] }>('/facilities/maintenance/requests/mine');
}

export function maintenanceRequests() {
  return request<{ requests: MaintenanceRequestRecord[] }>('/facilities/maintenance/requests');
}

export function maintenanceAssignees() {
  return request<{ assignees: SupportPerson[] }>('/facilities/maintenance/assignees');
}

export function updateMaintenanceRequest(id: string, input: { status?: MaintenanceStatus; assignedTo?: string | null; estimatedCost?: number; actualCost?: number; note?: string }) {
  return request<{ request: MaintenanceRequestRecord }>(`/facilities/maintenance/requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function myStaffClock() {
  return request<{ activeShift: StaffClockRecord | null; recentShifts: StaffClockRecord[] }>('/staff-attendance/me');
}

export function staffClockSettings() {
  return request<{ settings: StaffClockSettings }>('/staff-attendance/settings');
}

export function saveStaffClockSettings(settings: StaffClockSettings) {
  return request<{ settings: StaffClockSettings }>('/staff-attendance/settings', { method: 'PUT', body: JSON.stringify(settings) });
}

export function staffClockIn() {
  return request<{ record: StaffClockRecord }>('/staff-attendance/clock-in', { method: 'POST' });
}

export function staffClockOut() {
  return request<{ record: StaffClockRecord }>('/staff-attendance/clock-out', { method: 'POST' });
}

export function recentStaffAttendance(hours = 24) {
  return request<{ since: string; records: StaffClockRecord[]; currentlyClockedIn: number }>(`/staff-attendance/recent?hours=${encodeURIComponent(hours)}`);
}

export function welfareStudents(type: 'health' | 'conduct') {
  return request<{ students: WelfareStudent[] }>(`/welfare/students?type=${encodeURIComponent(type)}`);
}

export function studentHealthRecords(studentId?: string) {
  const query = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
  return request<{ records: StudentHealthRecord[] }>(`/welfare/health${query}`);
}

export function createStudentHealthRecord(input: { studentId: string; visitReason: string; medication?: string; allergyNote?: string; guardianSummary: string; internalNotes?: string }) {
  return request<{ record: StudentHealthRecord }>('/welfare/health', { method: 'POST', body: JSON.stringify(input) });
}

export function studentConductRecords(filters: { studentId?: string; recordType?: StudentConductRecord['recordType'] } = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return request<{ records: StudentConductRecord[] }>(`/welfare/conduct${query.toString() ? `?${query}` : ''}`);
}

export function createStudentConductRecord(input: { studentId: string; recordType: StudentConductRecord['recordType']; category: string; occurredAt?: string; description: string; actionTaken?: string; guardianSummary: string; internalNotes?: string }) {
  return request<{ record: StudentConductRecord }>('/welfare/conduct', { method: 'POST', body: JSON.stringify(input) });
}

export function myWelfareRecords() {
  return request<MyWelfareRecords>('/welfare/mine');
}

export function login(identifier: string, password: string, schoolCode?: string) {
  return request<{ token: string; user: SessionUser }>('/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password, schoolCode }) });
}

export function changePassword(currentPassword: string, newPassword: string) {
  return request<{ success: boolean; token: string }>('/auth/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) });
}

export function register(firstName: string, lastName: string, email: string, password: string, setupKey: string) {
  return request<{ token: string; user: SessionUser }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ firstName, lastName, email, password, setupKey })
  });
}

export function enrollmentClasses(teaching=false) {
  return request<{ classes: EnrollmentClass[] }>('/academics/enrollment-classes'+(teaching?'?teaching=1':''));
}

export function classEnrollments(classId: string, schoolYearId: string,teaching=false) {
  const query = new URLSearchParams({ classId, schoolYearId });
  if(teaching)query.set('teaching','1');
  return request<{ enrollments: ClassEnrollment[] }>(`/academics/enrollments?${query}`);
}

export function applyStudentProgression(input: {
  sourceClassId: string;
  sourceSchoolYearId: string;
  nextSchoolYearId?: string;
  termId?: string;
  decisions: Array<{ studentId: string; decision: 'promoted' | 'retained' | 'withdrawn' | 'graduated'; nextClassId?: string; alumniVisibility?: 'members' | 'public' }>;
}) {
  return request<{ results: Array<{ studentId: string; decision: 'promoted' | 'retained' | 'withdrawn' | 'graduated'; outcome: 'created' | 'unchanged'; invoiceGeneration?: EnrollmentInvoiceGeneration }> }>('/academics/students/progression', { method: 'POST', body: JSON.stringify(input) });
}

export function updateStudentPhoto(studentId: string, input: { url: string; publicId: string }) {
  return request<{ student: { _id: string; photoUrl: string } }>(`/academics/students/${encodeURIComponent(studentId)}/photo`, { method: 'PATCH', body: JSON.stringify(input) });
}

export type EnrollmentInvoiceGeneration = { createdCount: number; existingCount: number; needsFeeSetup: boolean; failed?: true };

export function enrollStudent(input: { firstName: string; middleName?: string; lastName: string; password: string; admissionDate: string; schoolYearId: string; termId: string; classId: string; dateOfBirth?: string; gender?: 'female' | 'male' | 'other' | 'undisclosed'; address?: string; guardian?: { firstName?: string; lastName?: string; email: string; phoneNumber?: string; relationship: string } }) {
  return request<{ student: { id: string; firstName: string; lastName: string; loginCode: string }; invoiceGeneration: EnrollmentInvoiceGeneration; guardian?: { email: string; accountCreated: boolean; temporaryPassword?: string } }>('/academics/enrollments', { method: 'POST', body: JSON.stringify(input) });
}

export function updateStudentByLoginCode(loginCode: string, input: { firstName: string; middleName?: string; lastName: string; admissionDate?: string; dateOfBirth?: string | null; gender?: 'female' | 'male' | 'other' | 'undisclosed' | null; address?: string; guardian?: { firstName?: string; lastName?: string; email: string; phoneNumber?: string; relationship: string } }) {
  return request<{ student: { id: string; firstName: string; middleName?: string; lastName: string; loginCode?: string }; guardian?: { email: string; accountCreated: boolean; temporaryPassword?: string } }>(`/academics/students/by-login-code/${encodeURIComponent(loginCode)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function reenrollStudent(input: { loginCode: string; schoolYearId: string; termId: string; classId: string }) {
  return request<{ student: { id: string; firstName: string; lastName: string; loginCode: string }; invoiceGeneration: EnrollmentInvoiceGeneration }>('/academics/enrollments/returning', { method: 'POST', body: JSON.stringify(input) });
}

export function updateStudentPassword(studentId: string, password: string) {
  return request<{ success: boolean }>(`/academics/students/${encodeURIComponent(studentId)}/password`, { method: 'PATCH', body: JSON.stringify({ password }) });
}

export function currentUser() {
  return request<{ user: SessionUser }>('/auth/me');
}

export function adminDashboard() {
  return request<AdminDashboard>('/operations/dashboard');
}

export type AdminSearchResults = {
  students: Array<{ _id: string; admissionNumber: string; userId: { firstName: string; lastName: string }; classId?: { name: string; level: string } }>;
  staff: Array<{ _id: string; employeeNumber: string; jobTitle: string; department?: string; userId: { _id: string; firstName: string; lastName: string; email: string } }>;
  classes: Array<{ _id: string; name: string; level: string }>;
};

export function adminSearch(query: string) {
  return request<AdminSearchResults>(`/admin/search?q=${encodeURIComponent(query)}`);
}

export function recordsAttendance(filters: { studentId?: string; classId?: string; date?: string; rollCall?: boolean } = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])).map(([key, value]) => [key, String(value)]));
  return request<{ attendance: AttendanceRecord[] }>(`/records/attendance${query ? `?${query}` : ''}`);
}

export function saveAttendance(input: { studentId: string; classId: string; date: string; status: AttendanceRecord['status']; remarks?: string }) {
  return request<{ attendance: AttendanceRecord }>('/records/attendance', { method: 'POST', body: JSON.stringify(input) });
}

export function attendanceCommand(date: string, classId?:string, insights=false) {
  return request<AttendanceCommand>(`/records/attendance/command?date=${encodeURIComponent(date)}${insights?"&insights=1":""}${classId?"&classId="+encodeURIComponent(classId):""}`);
}

export function saveAttendanceRollCall(input: { classId: string; date: string; entries: Array<{ studentId: string; status: AttendanceRecord['status']; remarks?: string }> }) {
  return request<{ saved: number; date: string; classId: string }>('/records/attendance/roll-call', { method: 'POST', body: JSON.stringify(input) });
}

export function recordsAssignments(classId?: string) {
  const query = classId ? `?classId=${encodeURIComponent(classId)}` : '';
  return request<{ assignments: AssignmentRecord[] }>(`/records/assignments${query}`);
}

export function createRecordAssignment(input: { questions?:AssignmentItem[]; title: string; description: string; subjectId: string; classId: string; dueAt: string; status: AssignmentRecord['status'] }) {
  return request<{ assignment: AssignmentRecord }>('/records/assignments', { method: 'POST', body: JSON.stringify(input) });
}

export function submitRecordAssignment(input: { assignmentId: string; answerText?: string; answers?:string[] }) {
  return request<{ submission: { _id: string; status: string; submittedAt?: string } }>('/records/assignment-submissions', { method: 'POST', body: JSON.stringify({ ...input, status: 'submitted' }) });
}

export function recordsAssessments(classId?: string) {
  const query = classId ? `?classId=${encodeURIComponent(classId)}` : '';
  return request<{ assessments: AssessmentRecord[] }>(`/records/assessments${query}`);
}

export function createRecordAssessment(input: { cbtExamId?:string; title: string; type: AssessmentRecord['type']; subjectId: string; classId: string; schoolYearId: string; term: string; maxScore: number; published: boolean }) {
  return request<{ assessment: AssessmentRecord }>('/records/assessments', { method: 'POST', body: JSON.stringify(input) });
}

export function recordsGrades(studentId?: string,classId?:string) {
  const query = studentId ? `?studentId=${encodeURIComponent(studentId)}` : classId ? '?classId='+encodeURIComponent(classId) : '';
  return request<{ grades: GradeRecord[] }>(`/records/grades${query}`);
}

export function saveRecordGrade(input: { assessmentId: string; studentId: string; score: number; grade?: string; remarks?: string }) {
  return request<{ grade: GradeRecord }>('/records/grades', { method: 'POST', body: JSON.stringify(input) });
}

export function attendanceClasses() {
  return request<{ classes: FinanceClass[] }>('/operations/attendance-classes');
}

export function operationsAttendanceReport(date: string, status: AttendanceReportStatus, scope: {section?: string; classId?: string} = {}) {
  const query = new URLSearchParams({ date, status, ...scope });
  return request<{ filters: { date?: string; status: AttendanceReportStatus }; records: AttendanceReportRow[]; truncated: boolean }>(`/operations/attendance-report?${query}`);
}

export async function downloadOperationsReport(
  report: 'attendance' | 'invoices' | 'cbt-results',
  filters?: { date: string; status: AttendanceReportStatus; section?: string; classId?: string }
) {
  const token = localStorage.getItem('sapienza.token');
  const officeMode = localStorage.getItem('sapienza.officeMode');
  const query = report === 'attendance' && filters ? `?${new URLSearchParams(filters)}` : '';
  const response = await fetch(`${API_URL}/operations/exports/${report}.csv${query}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(officeMode ? { 'X-Office-Mode': officeMode } : {}) }
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(data.error ?? 'Unable to download report');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function financeClasses() {
  return request<{ classes: FinanceClass[] }>('/finance/classes');
}

export function financeStudents() {
  return request<{ students: FinanceStudent[] }>('/finance/students');
}

export function feeStructures() {
  return request<{ feeStructures: FeeStructureRecord[] }>('/finance/fee-structures');
}

export function financeInvoices(filters: { studentId?: string; classId?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.studentId) query.set('studentId', filters.studentId);
  if (filters.classId) query.set('classId', filters.classId);
  if(!filters.studentId&&!filters.classId)query.set('balances','1');
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<{ invoices: FinanceInvoice[];technologyBalances?:MissingTechnology }>(`/finance/invoices${suffix}`);
}

export function financePayments(studentId?: string) {
  const query = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
  return request<{ payments: PaymentTransaction[] }>(`/finance/payments${query}`);
}

export function financeInvoiceOptions() {
  return request<{ technologyFee?: TechnologyFee; supplements?:FeeStructureRecord[]; classes: FinanceClass[]; terms: SchoolTerm[]; feeStructures: FeeStructureRecord[]; enrollments: InvoiceOptionEnrollment[] }>('/finance/invoice-options');
}

export function myInvoiceSubmissions() {
  return request<{ invoices: FinanceInvoice[] }>('/finance/my-invoice-submissions');
}

export function createFeeStructure(input: { name: string; category: string; schoolYearId: string; termId: string; classId: string; items: Array<{ name: string; amount: number }>; dueDate: string }) {
  return request<{ feeStructure: FeeStructureRecord }>('/finance/fee-structures', { method: 'POST', body: JSON.stringify(input) });
}

export function createFinanceInvoice(studentId: string, feeStructureId: string) {
  return request<{ invoice: FinanceInvoice }>('/finance/invoices', { method: 'POST', body: JSON.stringify({ studentId, feeStructureId }) });
}

export function createBulkFinanceInvoices(feeStructureId: string) {
  return request<{ createdCount: number; skippedCount: number; totalStudents: number }>('/finance/invoices/bulk', { method: 'POST', body: JSON.stringify({ feeStructureId }) });
}

export function reviewFinanceInvoice(invoiceId: string, status: 'approved' | 'rejected', reviewNote?: string) {
  return request<{ invoice: FinanceInvoice }>(`/finance/invoices/${encodeURIComponent(invoiceId)}/approval`, { method: 'PATCH', body: JSON.stringify({ status, reviewNote }) });
}

export function recordOfflinePayment(input: { invoiceId: string; amount: number; provider: 'cash' | 'bank_transfer' | 'other' }) {
  return request<{ payment: PaymentTransaction }>('/finance/payments/offline', { method: 'POST', body: JSON.stringify(input) });
}

export function recordProfileFeePayment(input: { invoiceId: string; amount: number; provider: 'cash' | 'bank_transfer' | 'other'; paidAt: string; transactionReference?: string; notes?: string }) {
  return request<{ invoice: Pick<FinanceInvoice, '_id' | 'amountPaid' | 'balance' | 'status'>; payment: { _id: string; amount: number; provider: string; transactionReference: string; paidAt: string } }>('/finance/payments/profile', { method: 'POST', body: JSON.stringify(input) });
}

export function reviewOfflinePayment(paymentId: string, status: 'approved' | 'rejected', reviewNote?: string) {
  return request<{ payment: PaymentTransaction }>(`/finance/payments/${encodeURIComponent(paymentId)}/approval`, { method: 'PATCH', body: JSON.stringify({ status, reviewNote }) });
}

export function myInvoices() {
  return request<{ invoices: StudentInvoice[];pendingByInvoice?:Record<string,number>;pendingTechnology?:number }>('/finance/my-invoices');
}

export function initializeInvoicePayment(invoiceId: string, amount?: number) {
  return request<{ payment: PaymentTransaction; authorizationUrl?: string | null; publicKey?: string | null; email?: string; reference: string; message?: string }>('/finance/payments/initialize', {
    method: 'POST',
    body: JSON.stringify({ invoiceId, amount })
  });
}

export function verifyInvoicePayment(reference: string) {
  return request<{ payment: PaymentTransaction; verified: boolean; status: string }>('/finance/payments/verify', {
    method: 'POST',
    body: JSON.stringify({ reference })
  });
}

export function submitAdmissionsInquiry(input: { parentName: string; email?: string; phone?: string; yearOfEntry?: string; message: string }) {
  return request<{ inquiry: { _id: string; status: AdmissionsInquiryRecord['status'] } }>('/admissions/inquiries', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export function admissionsInquiries() {
  return request<{ inquiries: AdmissionsInquiryRecord[] }>('/admissions/inquiries');
}

export function updateAdmissionsInquiry(id: string, input: { status?: AdmissionsInquiryRecord['status']; note?: string }) {
  return request<{ inquiry: AdmissionsInquiryRecord }>(`/admissions/inquiries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
}

export function managedUsers() {
  return request<{ users: ManagedUser[] }>('/admin/users');
}

export function updateManagedUserProfile(userId: string, input: { firstName: string; lastName: string; email: string }) {
  return request<{ user: Pick<ManagedUser, '_id' | 'firstName' | 'lastName' | 'email'> }>(`/admin/users/${encodeURIComponent(userId)}/profile`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function resetUserPassword(userId: string, password: string) {
  return request<{ success: boolean }>(`/admin/users/${encodeURIComponent(userId)}/password`, { method: 'PATCH', body: JSON.stringify({ password }) });
}

export function updateUserStatus(userId: string, status: ManagedUser['status']) {
  return request<{ userId: string; status: ManagedUser['status'] }>(`/admin/users/${encodeURIComponent(userId)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export function assignUserRoles(userId: string, roleIds: string[], expectedRoleIds: string[]) {
  return request<{ userId: string; roleIds: string[] }>(`/admin/users/${encodeURIComponent(userId)}/roles`, {
    method: 'PATCH',
    body: JSON.stringify({ roleIds, expectedRoleIds })
  });
}

export function managedRoles() {
  return request<{ roles: ManagedRole[] }>('/admin/roles');
}

export function auditLogs(filter: { search?: string; action?: string; from?: string; until?: string; cursor?: string; entityType?: string; entityId?: string } = {}) {
  const query = new URLSearchParams(Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return request<{ logs: AuditLogRecord[]; nextCursor?: string | null }>(`/admin/audit-logs${query.toString() ? `?${query}` : ''}`);
}

export type StaffRoleName = 'teacher' | 'bursar' | 'registrar' | 'secretary' | 'head_teacher' | 'school_nurse' | 'pta_executive';

export function createStaffAccount(input: { firstName: string; lastName: string; email: string; password: string; roleName: StaffRoleName; jobTitle: string; department?: string; hireDate?: string; phoneNumber?: string; nationalId?: string }) {
  return request<{ user: { id: string; firstName: string; lastName: string; email: string; loginCode: string }; staff: { _id: string; employeeNumber: string } }>('/admin/users/staff', { method: 'POST', body: JSON.stringify(input) });
}

export function createParentAccount(input: { firstName: string; lastName: string; email: string; password: string }) {
  return request<{ user: { id: string; firstName: string; lastName: string; email: string } }>('/admin/users/parents', { method: 'POST', body: JSON.stringify(input) });
}

export function schoolYears() {
  return request<{ schoolYears: SchoolYear[] }>('/academics/school-years');
}

export function schoolTerms(schoolYearId?: string) {
  const query = schoolYearId ? `?schoolYearId=${encodeURIComponent(schoolYearId)}` : '';
  return request<{ terms: SchoolTerm[] }>(`/academics/terms${query}`);
}

export function schoolSubjects() {
  return request<{ subjects: SchoolSubject[]; library?:SubjectBand[] }>('/academics/subjects');
}

export function schoolClasses(schoolYearId?: string) {
  const query = schoolYearId ? `?schoolYearId=${encodeURIComponent(schoolYearId)}` : '';
  return request<{ classes: SchoolClass[]; sections?: ClassSection[] }>(`/academics/classes${query}`);
}

export function schoolTeachers() {
  return request<{ teachers: TeacherStaff[] }>('/academics/teachers');
}

export function teachingAssignments() {
  return request<{ assignments: TeachingAssignmentRecord[] }>('/academics/teaching-assignments');
}

export function createTeachingAssignment(input: { staffId: string; classId: string; subjectId: string }) {
  return request<{ assignment: TeachingAssignmentRecord }>('/academics/teaching-assignments', { method: 'POST', body: JSON.stringify(input) });
}

export function deleteTeachingAssignment(id: string) {
  return request<{ success: boolean }>(`/academics/teaching-assignments/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function schoolStaff() {
  return request<{ staff: StaffRecord[] }>('/academics/staff');
}

export function managedStaffProfiles() {
  return request<{ staff: StaffRecord[] }>('/admin/staff');
}

export function createStaffProfile(input: { userId: string; jobTitle: string; department?: string; hireDate?: string; phoneNumber?: string; nationalId?: string }) {
  return request<{ staff: StaffRecord; loginCode: string }>('/academics/staff', { method: 'POST', body: JSON.stringify(input) });
}

export function schoolStudents(classId?: string) {
  const query = classId ? `?classId=${encodeURIComponent(classId)}` : '';
  return request<{ students: SchoolStudent[] }>(`/academics/students${query}`);
}

export function studentDirectory(filters: { classId?: string; studentId?: string; q?: string; page?: number; limit?: number } = {}) {
  const query = new URLSearchParams();
  if (filters.classId) query.set('classId', filters.classId);
  if (filters.studentId) query.set('studentId', filters.studentId);
  if (filters.q) query.set('q', filters.q);
  if (filters.page) query.set('page', String(filters.page));
  if (filters.limit) query.set('limit', String(filters.limit));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<StudentDirectoryPage>(`/academics/student-directory${suffix}`);
}

export function guardianRelationships() {
  return request<{ relationships: GuardianRelationshipRecord[] }>('/contacts/guardians');
}

export type ContactProfile = {
  kind: 'guardian' | 'staff';
  email: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  whatsappNumber?: string;
  whatsappSameAsPhone: boolean;
  householdAddress?: string;
};
export type ContactFields = { phoneNumber: string; whatsappNumber: string; whatsappSameAsPhone: boolean; householdAddress?: string };
export type StaffContactRecord = {
  _id: string;
  employeeNumber: string;
  department?: string;
  jobTitle: string;
  phoneNumber?: string;
  whatsappNumber?: string;
  whatsappSameAsPhone: boolean;
  employmentStatus: 'active' | 'on_leave' | 'ended';
  userId: { _id: string; firstName: string; lastName: string; email: string; status: string };
};

export function myContactProfile() {
  return request<{ profile: ContactProfile }>('/contacts/me');
}

export function updateMyContactProfile(input: ContactFields) {
  return request<{ profile: ContactProfile }>('/contacts/me', { method: 'PUT', body: JSON.stringify(input) });
}

export function staffContactDirectory() {
  return request<{ staff: StaffContactRecord[] }>('/contacts/staff');
}

export function updateStaffContact(id: string, input: Omit<ContactFields, 'householdAddress'>) {
  return request<{ staff: Omit<StaffContactRecord, '_id' | 'employeeNumber' | 'department' | 'jobTitle' | 'employmentStatus' | 'userId'> }>(`/contacts/staff/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
}

export function guardianOptions() {
  return request<{ students: GuardianOptionStudent[]; guardians: GuardianOptionUser[] }>('/academics/guardians/options');
}

export function createGuardianRelationship(input: { studentId: string; guardianId: string; relationship: string; phoneNumber?: string; isPrimaryContact: boolean }) {
  return request<{ relationship: GuardianRelationshipRecord }>('/academics/guardians', { method: 'POST', body: JSON.stringify(input) });
}

export function updateGuardianRelationship(id: string, input: { relationship?: string; phoneNumber?: string | null; isPrimaryContact?: boolean }) {
  return request<{ relationship: GuardianRelationshipRecord }>(`/academics/guardians/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function schoolReportCards(filters: { studentId?: string; classId?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.studentId) query.set('studentId', filters.studentId);
  if (filters.classId) query.set('classId', filters.classId);
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<{ reportCards: ManagedReportCard[]; unresolvedHistoricalRecords: Array<{ id: string; studentId: string; schoolYear: string; term: string }> }>(`/records/report-cards${suffix}`);
}

export function publishReportCard(studentId: string, input: { schoolYearId: string; term: string; teacherComment?: string; principalComment?: string }) {
  return request<{ reportCard: ManagedReportCard }>(`/records/report-cards/${encodeURIComponent(studentId)}/publish`, { method: 'POST', body: JSON.stringify(input) });
}

export function createSchoolYear(input: { name: string; startsAt: string; endsAt: string; status: SchoolYear['status'] }) {
  return request<{ schoolYear: SchoolYear }>('/academics/school-years', { method: 'POST', body: JSON.stringify(input) });
}

export function updateSchoolYear(id: string, input: Partial<Pick<SchoolYear, 'name' | 'startsAt' | 'endsAt' | 'status'>>) {
  return request<{ schoolYear: SchoolYear }>(`/academics/school-years/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteSchoolYear(id: string) {
  return request<{ success: boolean }>(`/academics/school-years/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function createSchoolTerm(input: { name: string; schoolYearId: string; order: number; startsAt?: string; endsAt?: string }) {
  return request<{ term: SchoolTerm }>('/academics/terms', { method: 'POST', body: JSON.stringify(input) });
}

export function updateSchoolTerm(id: string, input: Partial<Pick<SchoolTerm, 'name' | 'order'>> & { startsAt?: string | null; endsAt?: string | null }) {
  return request<{ term: SchoolTerm }>(`/academics/terms/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteSchoolTerm(id: string) {
  return request<{ success: boolean }>(`/academics/terms/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function saveClassStructure(input: {schoolYearId:string; level:string; arms:string[]; existingId?:string; name?:string}) {
  return request<{ids:string[]}>('/academics/classes', { method:'POST', body:JSON.stringify(input) });
}

export function deleteSchoolClass(id: string) {
  return request<{ success: boolean }>(`/academics/classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function assignClassTeacher(classId: string, classTeacherId: string | null) {
  return request<{ class: SchoolClass }>(`/academics/classes/${encodeURIComponent(classId)}/teacher`, { method: 'PATCH', body: JSON.stringify({ classTeacherId }) });
}

export function myReportCards(filters: { schoolYearId?: string; term?: string; studentId?: string } = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return request<{ marks?:{signature?:string;stamp?:string}; reportCards: StudentReportCard[]; blockedReportCards: BlockedReportCard[] }>(`/records/my-report-cards${query ? `?${query}` : ''}`);
}

export type AlumniProfileRecord = {
  _id: string;
  userId: { firstName: string; lastName: string };
  graduationYear: number;
  formerClass?: string;
  currentOccupation?: string;
  location?: string;
  biography?: string;
};

export function publicAlumniProfiles(graduationYear?: number) {
  const query = graduationYear ? `?graduationYear=${encodeURIComponent(String(graduationYear))}` : '';
  return request<{ profiles: AlumniProfileRecord[] }>(`/content/alumni/profiles${query}`);
}

export function publicContent() {
  return Promise.all([
    request<{ notices: Array<{ _id:string; pinned?:boolean; urgent?:boolean; requireAcknowledgement?:boolean; files?: NoticeFile[]; title: string; body: string; category: string }> }>('/content/notices'),
    request<{ media: Array<{ key: string; url: string; altText: string }> }>('/content/media')
  ]);
}

export function publishedPages() {
  return request<{ pages: ManagedPage[] }>('/content/pages');
}

export function publicPage(slug: string) {
  return request<{ page: ManagedPage }>(`/content/pages/${encodeURIComponent(slug)}`);
}

export function publicMedia() {
  return request<{ media: Array<{ key: string; url: string; altText: string }> }>('/content/media');
}

export function currentSchoolSettings() {
  return request<{ settings: SchoolSettings }>('/content/settings');
}

export function saveSchoolBankAccount(input: { bankName: string; bankAccountName: string; bankAccountNumber: string }) {
  return request<{ settings: SchoolSettings }>('/content/settings/bank-account', { method: 'PUT', body: JSON.stringify(input) });
}

export function saveSchoolSettings(input: Partial<SchoolSettings>) {
  return request<{ settings: SchoolSettings }>('/content/settings', { method: 'PUT', body: JSON.stringify(input) });
}

export async function uploadImageToCloudinary(file: File) {
  const signature = await request<{ cloudName: string; apiKey: string; timestamp: number; folder: string; signature: string }>('/content/media/upload-signature', {
    method: 'POST',
    body: JSON.stringify({})
  });
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', signature.apiKey);
  form.append('timestamp', String(signature.timestamp));
  form.append('folder', signature.folder);
  form.append('signature', signature.signature);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/image/upload`, { method: 'POST', body: form });
  const result = await response.json().catch(() => ({})) as { secure_url?: string; public_id?: string; error?: { message?: string } };
  if (!response.ok || !result.secure_url || !result.public_id) throw new Error(result.error?.message ?? 'Image upload failed');
  return { url: result.secure_url, publicId: result.public_id };
}

export async function uploadStudentPhoto(studentId: string, file: File) {
  const validationMessage = studentPhotoValidationMessage(file.type, file.size);
  if (validationMessage) throw new Error(validationMessage);
  const signature = await request<{ cloudName: string; apiKey: string; timestamp: number; folder: string; publicId: string; signature: string }>(`/academics/students/${encodeURIComponent(studentId)}/photo-upload-signature`, {
    method: 'POST',
    body: JSON.stringify({})
  });
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', signature.apiKey);
  form.append('timestamp', String(signature.timestamp));
  form.append('folder', signature.folder);
  form.append('public_id', signature.publicId);
  form.append('signature', signature.signature);
  form.append('allowed_formats', 'jpg,png,webp');
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/image/upload`, { method: 'POST', body: form });
  const result = await response.json().catch(() => ({})) as { secure_url?: string; public_id?: string; error?: { message?: string } };
  if (!response.ok || !result.secure_url || !result.public_id) throw new Error(result.error?.message ?? 'Student photo upload failed');
  return updateStudentPhoto(studentId, { url: result.secure_url, publicId: result.public_id });
}

export function managedPages() {
  return request<{ pages: ManagedPage[] }>('/content/manage/pages');
}

export function managedNotices() {
  return request<{ notices: NoticeRecord[] }>('/content/manage/notices');
}

export function managedMedia() {
  return request<{ media: ManagedMedia[] }>('/content/manage/media');
}

export function saveManagedPage(page: Omit<ManagedPage, '_id'>) {
  return request<{ page: ManagedPage }>('/content/pages', { method: 'POST', body: JSON.stringify(page) });
}

export function saveNotice(input: { pinned?:boolean; urgent?:boolean; requireAcknowledgement?:boolean; uploads?:{name:string;data:string}[]; title: string; body: string; category: string; audience: NoticeRecord['audience']; classIds?: string[]; classTarget?: NoticeRecord['classTarget']; publishAt: string; expiresAt?: string; intent: 'draft' | 'now' | 'schedule'; updatedAt?: string }, id?: string) {
  return request<{ notice: NoticeRecord }>(id ? '/content/notices/' + id : '/content/notices', { method: id ? 'PUT' : 'POST', headers: input.uploads ? {'Content-Type':'application/vnd.notice+json'} : {}, body: JSON.stringify(input) });
}

export function saveManagedMedia(media: { key: string; url: string; storageProvider: string; publicId?: string; altText: string; section?: string }) {
  return request<{ media: ManagedMedia }>('/content/media', { method: 'POST', body: JSON.stringify(media) });
}

export type CbtExamRecord = {
  locked?:boolean;
  assessment?: {title:string;term:string;type:string;maxScore:number};
  _id: string;
  title: string;
  instructions?: string;
  subjectId?: { _id: string; name: string; code?: string } | string;
  classId?: { _id: string; name: string; level?: string } | string;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  status: 'draft' | 'scheduled' | 'open' | 'closed';
  published?: boolean;
};

export type CbtQuestionRecord = {
  id: string;
  questionText: string;
  type: 'multiple_choice' | 'true_false' | 'short_answer';
  options: string[];
  points: number;
  order: number;
};

export function cbtExams(classId?: string) {
  const query = classId ? `?classId=${encodeURIComponent(classId)}` : '';
  return request<{ serverNow:string; exams: CbtExamRecord[] }>(`/cbt/exams${query}`);
}

export function cbtExamQuestions(examId: string) {
  return request<{ exam: CbtExamRecord; questions: CbtQuestionRecord[] }>(`/cbt/exams/${encodeURIComponent(examId)}/questions`);
}

export function createCbtExam(input: { title: string; instructions?: string; subjectId: string; classId: string; durationMinutes: number; startsAt: string; endsAt: string; status?: CbtExamRecord['status']; published?: boolean }) {
  return request<{ exam: CbtExamRecord }>('/cbt/exams', { method: 'POST', body: JSON.stringify(input) });
}

export function addCbtQuestion(examId: string, input: { questionText: string; type: CbtQuestionRecord['type']; options?: string[]; correctAnswer: string; points: number; order: number }) {
  return request<{ question: CbtQuestionRecord }>(`/cbt/exams/${encodeURIComponent(examId)}/questions`, { method: 'POST', body: JSON.stringify(input) });
}

export function startCbtExam(examId: string) {
  return request<{ serverNow:string; attempt: { id:string;startedAt:string;status:string;session:number;savedAt?:string;draft?:Array<{questionId:string;answer:string}> } }>(`/cbt/exams/${encodeURIComponent(examId)}/start`, { method: 'POST', body: JSON.stringify({}) });
}

export function submitCbtExam(attemptId: string, session:number, answers: Array<{ questionId: string; answer?: string }>) {
  return request<{ result: { attemptId: string; score: number; maxScore: number; percentage: number; status: string; submittedAt?: string } }>(`/cbt/attempts/${encodeURIComponent(attemptId)}/submit`, { method: 'POST', body: JSON.stringify({ answers,session }) });
}

export function myCbtResults() {
  return request<{ results: Array<{ _id: string; examId?: { _id: string; title: string; subjectId?: { name: string; code?: string } }; score?: number; maxScore?: number; percentage?: number; status?: string; createdAt?: string; submittedAt?: string }> }>('/cbt/my-results');
}

export function cbtExamResults(examId: string) {
  return request<{ insights?:{
    subjects:Array<{name:string;average:number;count:number;exams:number}>;
    questions:Array<{id:string;text:string;order:number;correct:number;blank:number;missed:string[]}>;
  }; assessment?: CbtExamRecord['assessment'] | null; results: Array<{
    _id:string; studentId:{admissionNumber:string; userId?:{firstName:string;lastName:string}};
    score?:number;maxScore?:number;percentage?:number;grade?:string;transferred?:number;
    status:'submitted'|'expired'|'in_progress'|'not_started'
  }> }>(`/cbt/exams/${encodeURIComponent(examId)}/results`);
}

type InsightPoint = { _id: string; value: number; total?: number };
type InsightTerm = { name: string; startsAt?: string; endsAt?: string };
export type SchoolInsights = {
  code?: string;
  hires?: InsightPoint[];
  unassigned?: number;
  termFees?: {billed:number;collected:number;outstanding:number};
  day: string;
  year?: string;
  term?: InsightTerm;
  terms: InsightTerm[];
  staff?: number;
  invoices?: number;
  payments?: number;
  overdue?: { count: number; amount: number; oldest: string };
  deadlines?: { _id: string; count: number }[];
  events?: { title: string; publishAt: string }[];
  activity?: { action: string; createdAt: string }[];
  attendance?: InsightPoint[];
  receipts?: InsightPoint[];
  enrolments?: InsightPoint[];
  performance?: { _id: string; name?: string; published: number; drafts: number; average: number | null }[];
};
export const schoolInsights = () => request<SchoolInsights>('/operations/school-insights');

type ManagedPerson = {id:string; name:string; code:string; kind:string; status:string; locked:boolean}
export type RecordAction = 'archive'|'delete'|'reset'|'restore'|'purge'
export type RecordSelection = {action:RecordAction; users?:string[]; groups?:string[]; batch?:string}
type RecordImpact = {people:ManagedPerson[]; counts:Record<string,number>}
export type RecordPreview = RecordImpact & {issues:string[];review:string;phrase:string}
export type RecordDirectory = {financeTest?:boolean;root:boolean;test:boolean;people:ManagedPerson[];batches:(RecordImpact & {_id:string;createdAt:string;action:string;purgeAfter:string|null})[]}
const managementPath='/admin/data-management'
export const recordDirectory=()=>request<RecordDirectory>(managementPath)
export const reviewRecords=(selection:RecordSelection)=>request<RecordPreview>(managementPath,{method:'POST',body:JSON.stringify(selection)})
export const applyRecords=(selection:RecordSelection,review:string,confirmation:string)=>request<{done:true}>(managementPath,{method:'POST',body:JSON.stringify({...selection,review,confirmation})})

export type SchoolSummary = { managed?:boolean; active?:boolean; code: string; name: string; students: number; staff: number };

export async function platformOverview(key: string): Promise<SchoolSummary[]> {
  const response = await fetch(API_URL + '/platform/overview', {
    method: 'POST', cache: 'no-store', redirect: 'error',
    headers: { Authorization: 'Bearer ' + key }
  });
  const data = await response.json();
  if (!response.ok || !Array.isArray(data.schools)) throw new Error(data.error || 'Overview unavailable');
  return data.schools;
}

export async function schoolCodeRequired(): Promise<boolean> {
  const response = await fetch(API_URL + '/platform/config', { cache:'no-store' });
  return (await response.json()).schoolCodeRequired === true;
}

export async function manageSchool(key:string, action:'schools'|'status', input:object) {
  const response = await fetch(API_URL + '/platform/' + action, {
    method:'POST', cache:'no-store', redirect:'error',
    headers:{ Authorization:'Bearer '+key,'Content-Type':'application/json' },
    body:JSON.stringify(input)
  });
  if (!response.ok) throw new Error((await response.json()).error || 'Unable to save changes');
}

export async function ownerRequest<T>(path:string,body?:object,token?:string):Promise<T>{
 const response=await fetch(API_URL+'/platform/'+path,{
 method:body?'POST':'GET',cache:'no-store',redirect:'error',
 headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
 body:body?JSON.stringify(body):undefined
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error || 'Unable to reach the platform. Try again.');
 return data as T;
}

export type SetupProfile = Record<'schoolName'|'tagline'|'schoolType'|'contactEmail'|'contactPhone'|'address',string>;
export type SetupProgress = {code:string;profile:SetupProfile;year:string;done:Record<'account'|'profile'|'calendar'|'classes'|'subjects'|'staff'|'fees'|'students',boolean>};
export const setupProgress=()=>request<SetupProgress>('/admin/setup');
export const saveSetupProfile=(profile:SetupProfile)=>request('/admin/setup/profile',{method:'PUT',body:JSON.stringify(profile)});
export const createSchoolSubject=(name:string,code:string)=>request('/academics/subjects',{method:'POST',body:JSON.stringify({name,code})});

export type SchoolBrand = Pick<SchoolSettings,'schoolName'|'tagline'|'themePreset'|'palette'> & {code:string;logo:string};
export type BrandEditor = SchoolBrand & {owner:boolean;media:boolean;reportSignature:string;reportStamp:string};
export const getBranding=()=>request<BrandEditor>('/branding');
export const saveBranding=(input:object)=>request<{settings:SchoolSettings}>('/branding',{method:'PUT',body:JSON.stringify(input)});
export async function loginBrand(code:string):Promise<SchoolBrand>{
 const response=await fetch(API_URL+'/branding/login/'+encodeURIComponent(code));
 if(!response.ok)throw new Error('School link unavailable');
 return response.json();
}

export function schoolRemittances<T>(body:object) {
 return request<T>('/finance/remittances',{method:'POST',body:JSON.stringify(body),cache:'no-store'});
}

export function checkStudentCodes(codes: string[]) {
  return request<{codes:string[]}>('/academics/students/check-codes', {method:'POST',body:JSON.stringify({codes})});
}

export function switchSession(from:string,to:string){
 return request<{active:string;closed:string}>('/academics/rollover',{method:'POST',body:JSON.stringify({action:'session',from,to,confirm:true})});
}
export function rolloverTerm(input:{from:string;to:string;year:string;classId:string;students:string[]}){
 return request<{added:number;unchanged:number}>('/academics/rollover',{method:'POST',body:JSON.stringify({...input,action:'term',confirm:true})});
}

export type LaunchReport = {
  issue?: string;
  year?: string;
  terms: Array<{
    id: string;
    name: string;
    current: boolean;
    outside: number;
    classes: Array<{ id: string; name: string; teacher: boolean; fees: boolean; students: number }>;
  }>;
};
export const launchReport = () => request<LaunchReport>('/admin/setup/launch');

export type CalendarEvent = {kind:'Midterm break'|'Exams'|'Holiday'|'School event'; label:string; start:string; end:string};
export type CalendarTerm = {id?:string; updatedAt?:string; start:string; end:string; events:CalendarEvent[]};
export function saveCalendar(input:{sessionId?:string;year:number;weekdays:number[];terms:CalendarTerm[]}) {
  return request<{schoolYearId:string}>('/academics/calendar',{method:'POST',body:JSON.stringify(input)});
}

export type SubjectBand={name:string;levels:string[];groups:Record<string,Record<string,string>>};
export const planSubjects=(data:{band:string;codes:string[];subjectIds:string[];classIds:string[];schoolYearId?:string;remove?:boolean})=>
 request<{created:number;changed:number}>('/academics/subject-library',{method:'POST',body:JSON.stringify(data)});

export type SessionDraft = {year:number; weekdays:number[]; terms:CalendarTerm[]};
export type LevelDraft = {level:string;arms:string[];codes:string[];subjectIds:string[]};
export const generateSession=(draft:SessionDraft,plans:LevelDraft[])=>request<{schoolYearId:string}>('/academics/calendar/wizard',{method:'POST',body:JSON.stringify({...draft,plans})});

export function prepareSession(source: string, target: string, confirm?: string) {
  return request<{token:string;rows:Array<{id:string;name:string;action:string;count:number}>}>('/academics/classes/carry-forward', {
    method:'POST',body:JSON.stringify({ source,target,confirm })
  });
}

export function academicReadiness(year: string) {
  return request<{
    rows: Array<{id:string;name:string;section:string;teacher:boolean;planned:boolean;unassigned:string[];missing:string[]|null}>;
    terms: Array<{_id:string;name:string;order:number}>;
    feesAllowed:boolean;
    review: {source:string|null;groups:Array<{id:string;name:string;count:number}>}|null;
  }>('/academics/readiness/' + encodeURIComponent(year));
}

export type PeriodInput = {day:number; start:string; end:string; staffId:string; assignmentId?:string};
export type WeeklyPeriod = PeriodInput & {key:string; classId?:string; subjectId?:string};
export type Week = {mode?:"admin"|"head"|"direct";admin?:boolean;submittedBy?:string;feedback?:string;revision:number; slots:WeeklyPeriod[]; publishedRevision?:number; publishedAt?:string};
export function timetable(term:string, change?:{revision:number;replace?:string;slot?:PeriodInput;lessons?:PeriodInput[]}) {
  return request<Week>('/academics/timetable/'+encodeURIComponent(term), change ? {method:'POST',body:JSON.stringify(change)} : {});
}

export type PublishedWeek = {
  title:string; year:string; term:string; publishedAt:string;
  lessons:Array<{day:number;start:string;end:string;className:string;subject:string;teacher:string}>;
};
export function publishedTimetables() {
  return request<{schedules:PublishedWeek[]}>('/academics/timetable/mine');
}
export function publishTimetable(term:string, revision:number, publish:boolean,decision?:"approve"|"return",feedback?:string) {
  return request<Week>('/academics/timetable/'+encodeURIComponent(term)+'/publication',{method:'POST',body:JSON.stringify({revision,publish,decision,feedback})});
}

export type SchoolDate = Omit<CalendarEvent,'kind'> & {kind:CalendarEvent['kind']|'Resumption'|'Term ends';term:string;order:number};
export type SchoolCalendarData = {_id?:string;name:string;items:SchoolDate[];publishedAt?:string};
export const schoolCalendars=()=>request<{calendars:SchoolCalendarData[]}>('/academics/calendar/published');
export const calendarPreview=(id:string)=>request<SchoolCalendarData & {token:string}>('/academics/calendar/preview/'+encodeURIComponent(id));
export const shareCalendar=(id:string,token:string,publish:boolean)=>request('/academics/calendar/publish/'+encodeURIComponent(id),{method:'POST',body:JSON.stringify({token,publish})});

export type InboxItem = { acknowledgedAt?:string; pinned?:boolean; urgent?:boolean; requireAcknowledgement?:boolean;
  files?: NoticeFile[];
  id:string; source:'personal'|'announcements'; title:string; message:string;
  category:string; audience?:string; date:string; read:boolean;
};
export type InboxTab = 'pending'|'all'|'unread'|InboxItem['source'];
export function inboxPage(tab:InboxTab, after?:InboxItem) {
  const query = new URLSearchParams({tab});
  if(after){query.set('before',after.date);query.set('key',after.id);if(after.pinned)query.set('pinned','1')}
  return request<{unread:number;more:boolean;items:InboxItem[]}>('/operations/inbox?'+query);
}
export const inboxCount=()=>request<{unread:number}>('/operations/inbox?tab=count');
export function readInbox(item?:InboxItem) {
  return request<{success:true}>('/operations/inbox/read',{method:'PATCH',body:JSON.stringify(item?{source:item.source,id:item.id}:{source:'all'})});
}

export type AlertCategory = 'assignment'|'results'|'payment'|'timetable'|'attendance';
export type AlertChoices = {revision:number;muted:AlertCategory[]};
export type AlertSettings = {school:AlertChoices;personal:AlertChoices;attendanceEnabled:boolean};
const preferenceUrl = '/operations/inbox/preferences';
export const getAlertSettings=()=>request<AlertSettings>(preferenceUrl);
export const saveAlertSettings=(scope:'school'|'personal',choices:AlertChoices)=>
  request<AlertSettings>(preferenceUrl+'/'+scope,{method:'PUT',body:JSON.stringify(choices)});

export type AlertDelivery = {
  _id: string;
  type: string;
  createdAt: string;
  attempts: number;
  count?: number;
  status: 'sending' | 'failed' | 'skipped' | 'delivered';
  canRetry: boolean;
};
const deliveriesUrl = preferenceUrl + '/deliveries';
export const listDeliveries = (failed: boolean) =>
  request<AlertDelivery[]>(deliveriesUrl + (failed ? '?failed=1' : ''));
export const retryDelivery = (row: AlertDelivery) =>
  request<{status: AlertDelivery['status']}>(deliveriesUrl + '/' + row._id + '/retry', {
    method: 'POST', body: JSON.stringify({ attempts: row.attempts }),
  });

export type NoticeCounts = { acknowledged?:number; pending?:number; remindedAt?: string; total: number; read: number; unread: number };
export function noticeEngagement(id: string) {
  return request<NoticeCounts>('/operations/inbox/engagement/' + id);
}
export function remindUnread(id: string, maximum: number) {
  return request<{ sent: number }>('/operations/inbox/engagement/' + id + '/remind', {
    method: 'POST', body: JSON.stringify({ maximum }),
  });
}

export type NoticeClass = { _id: string; name: string; section?: string; arm?: string };
export const getNoticeClasses = () => request<{classes:NoticeClass[]}>('/content/manage/notice-classes');

export type NoticeFile = { name: string; size: number; mime: string };
export async function downloadNoticeFile(scope: 'manage'|'inbox'|'public', id: string, index: number) {
  const path = scope === 'inbox' ? '/operations/inbox/announcements' : scope === 'manage' ? '/content/manage/notices' : '/content/notices';
  const token = localStorage.getItem('sapienza.token');
  const office = localStorage.getItem('sapienza.officeMode');
  const response = await fetch(API_URL + path + '/' + encodeURIComponent(id) + '/files/' + index, {
    headers: scope === 'public' ? {} : { Authorization: 'Bearer ' + token, ...(office ? {'X-Office-Mode':office} : {}) }
  });
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('Download unavailable');
  return response.blob();
}

export function highlightNotice(id:string, field:'pinned'|'urgent', value:boolean) {
  return request<{notice:NoticeRecord}>('/content/notices/'+id+'/highlights', {
    method:'PATCH', body:JSON.stringify({field,value})
  });
}

export function acknowledgeNotice(id:string) {
  return request<{acknowledgedAt:string}>('/operations/inbox/announcements/'+id+'/acknowledge', {
    method:'POST', body:JSON.stringify({confirm:true})
  });
}

export type ConfirmationRow = { id: string; name: string; acknowledgedAt?: string; remindedAt?: string };
const confirmationPath = (id:string) => '/operations/inbox/engagement/' + id + '/confirmations';
export const confirmationReport = (id:string) => request<{rows:ConfirmationRow[]}>(confirmationPath(id));
export const followUp = (id:string, recipients:string[]) => request<{sent:number}>(confirmationPath(id)+'/remind', {
  method:'POST', body:JSON.stringify({recipients})
});

export type Communication = Omit<NoticeRecord,'body'|'category'|'status'> & NoticeCounts;
export const communications = () => request<{asOf:string; rows:Communication[]}>('/operations/inbox/communications');

export type ReviewItem={term:string;title:string;author:string;revision:number;lessons:Array<{day:number;start:string;end:string;className:string;subject:string;teacher:string}>}
export function timetableReviews(){return request<{items:ReviewItem[]}>('/academics/timetable/reviews')}
export function reassignTeacher(id:string,previous:string,staffId:string){
 return request('/academics/teaching-assignments/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({previous,staffId})})
}
export function previewTeachingReset(year:string){
 return request<{token:string;count:number;protectedCount:number}>('/academics/teaching-assignments/reset',{method:'POST',body:JSON.stringify({year})})
}
export function confirmTeachingReset(year:string,confirm:string){
 return request<{deletedCount:number}>('/academics/teaching-assignments/reset',{method:'POST',body:JSON.stringify({year,confirm})})
}

export function createFeePlan(input: {schoolYearId:string;name:string;schedules:{classId:string;termId:string;dueDate:string;items:{name:string;amount:number}[]}[]}){
 return request<{created:number}>('/finance/fee-structures/plan',{method:'POST',body:JSON.stringify(input)})
}

export async function financeLedger(){
  const payments:PaymentTransaction[]=[];
  let before='';
  do{
    const page=await request<{payments:PaymentTransaction[];next?:string}>('/finance/payments?paged=1'+(before?'&before='+encodeURIComponent(before):''));
    payments.push(...page.payments);
    if(!page.next||page.next===before)break;
    before=page.next;
  }while(before);
  return {payments};
}
