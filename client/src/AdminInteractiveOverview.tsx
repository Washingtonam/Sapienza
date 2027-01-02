import { SchoolOverview, schoolDay as today } from './SchoolOverview';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link,useLocation } from 'react-router-dom';
import {
  assignedSupportTickets,
  adminDashboard,
  attendanceCommand,
  auditLogs,
  financeInvoices,
  financePayments,
  inventoryItems,
  maintenanceRequests,
  recentStaffAttendance,
  reviewFinanceInvoice,
  reviewOfflinePayment,
  saveAttendance,
  studentHealthRecords,
  supportTickets,
  updateInventoryItem,
  updateMaintenanceRequest,
  updateSupportTicket,
  type AdminDashboard,
  type AuditLogRecord,
  type AttendanceCommand,
  type AttendanceRecord,
  type FinanceInvoice,
  type InventoryItemRecord,
  type MaintenanceRequestRecord,
  type MaintenanceStatus,
  type PaymentTransaction,
  type StaffClockRecord,
  type StudentHealthRecord,
  type SupportTicketRecord
} from './api';
import { subscribeToFinanceDataChanges } from './finance-sync';
import { getAdminDashboardViewState } from './admin-dashboard-state';
import './admin-interactive-dashboard.css';

type PreviewKind = 'attendance' | 'support' | 'invoices' | 'payments' | 'health' | 'inventory' | 'maintenance' | 'staff';
type PreviewAction =
  | { kind: 'attendance'; studentId: string; classId: string; date: string }
  | { kind: 'support'; ticket: SupportTicketRecord }
  | { kind: 'invoice'; invoice: FinanceInvoice }
  | { kind: 'payment'; payment: PaymentTransaction }
  | { kind: 'inventory'; item: InventoryItemRecord }
  | { kind: 'maintenance'; request: MaintenanceRequestRecord }
  | { kind: 'readonly'; entityType?: string };
type PreviewRecord = { id: string; title: string; subtitle: string; status: string; details: string[]; history: string[]; action: PreviewAction; studentId?: string };
type DashboardCard = { id: string; label: string; value: string; caption: string; href: string; preview?: PreviewKind };

const number = (value: number) => new Intl.NumberFormat().format(value);
const money = (value: number) => '₦' + new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
const getName = (person: { firstName: string; lastName: string } | string | null | undefined) =>
  typeof person === 'string' ? person : person ? `${person.firstName} ${person.lastName}` : 'Unknown';
const studentProfileHref = (studentId: string) => `/admin/student-profiles?studentId=${encodeURIComponent(studentId)}`;
const loadErrorMessage = (error: unknown, fallback: string) => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return "You're offline. Check your internet connection and try again.";
  if (error instanceof Error && /failed to fetch|networkerror|load failed/i.test(error.message)) return "Can't reach the school server right now. Check your connection or try again.";
  return error instanceof Error ? error.message : fallback;
};
const maintenanceNextStatuses: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  submitted: ['approved', 'rejected'],
  approved: ['in_progress', 'rejected'],
  in_progress: ['completed', 'rejected'],
  completed: [],
  rejected: []
};

function readCardOrder(cardIds: string[]) {
  try {
    const saved = JSON.parse(localStorage.getItem('sapienza.adminDashboardCards') ?? '{}') as { order?: unknown; pinned?: unknown };
    const order = Array.isArray(saved.order) ? saved.order.filter((id): id is string => typeof id === 'string' && cardIds.includes(id)) : [];
    return { order: [...order, ...cardIds.filter((id) => !order.includes(id))], pinned: Array.isArray(saved.pinned) ? saved.pinned.filter((id): id is string => typeof id === 'string' && cardIds.includes(id)) : [] };
  } catch {
    return { order: cardIds, pinned: [] as string[] };
  }
}

export function AdminInteractiveOverview({ permissions }: { permissions: string[] }) {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [pulse, setPulse] = useState<AttendanceCommand | null>(null);
  const [selectedDate, setPulseDate] = useState('');
  const pulseDate = selectedDate || today();
  const [current, setCurrent] = useState<AttendanceCommand | null>(null);
  const [enrolledClassesOnly, setEnrolledClassesOnly] = useState(true);
  const [attendancePage, setAttendancePage] = useState(0);
  const [pulseRefreshKey, setPulseRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedCard, setSelectedCard] = useState<DashboardCard | null>(null);
  const [records, setRecords] = useState<PreviewRecord[]>([]);
  const [activeRecord, setActiveRecord] = useState<PreviewRecord | null>(null);
  const [recordAudit, setRecordAudit] = useState<AuditLogRecord[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [saving, setSaving] = useState(false);
  const hasDashboardRef = useRef(false);
  const cardIds = useMemo(() => ['people', 'attendance', 'collected', 'outstanding', 'clearance', 'health', 'support', 'maintenance', 'inventory', 'staff', 'admissions'], []);
  const initialOrder = useMemo(() => readCardOrder(cardIds), [cardIds]);
  const {hash}=useLocation()
  const [cardOrder, setCardOrder] = useState(initialOrder.order);
  const [pinnedCards, setPinnedCards] = useState<string[]>(initialOrder.pinned);
  const can = (permission: string) => permissions.includes(permission);
  const canReadAttendance = can('records:read');

  useEffect(() => {
    if (!canReadAttendance || pulseDate === today()) return;
    let active = true;
    attendanceCommand(today()).then(r => { if (active) setCurrent(r); }).catch(() => { if (active) setCurrent(null); });
    return () => { active = false; };
  }, [canReadAttendance, pulseDate, refreshKey]);
  useEffect(() => {
    let active = true;
    if (!hasDashboardRef.current) setLoading(true);
    setError('');
    adminDashboard().then((result) => {
      if (!active) return;
      hasDashboardRef.current = true;
      setDashboard(result);
    })
      .catch((loadError) => { if (active) setError(loadErrorMessage(loadError, 'Unable to load dashboard data')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    if (!canReadAttendance) { setPulse(null); return; }
    let active = true;
    attendanceCommand(pulseDate).then((result) => { if (active) setPulse(result); })
      .catch((loadError) => { if (active) { setPulse(null); setError(loadErrorMessage(loadError, 'Unable to load attendance')); } });
    const timer = window.setInterval(() => setPulseRefreshKey((key) => key + 1), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [canReadAttendance, pulseDate, pulseRefreshKey, refreshKey]);

  useEffect(() => {
    const refresh = () => {
      setRefreshKey((key) => key + 1);
      if (selectedCard?.preview) void loadPreview(selectedCard.preview);
    };
    const unsubscribe = subscribeToFinanceDataChanges(refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { unsubscribe(); window.clearInterval(timer); };
  }, [selectedCard]);

  useEffect(() => {
    const classCount = pulse?.classes.filter((item) => !enrolledClassesOnly || item.enrolled > 0).length ?? 0;
    const lastPage = Math.max(0, Math.ceil(classCount / 8) - 1);
    setAttendancePage((page) => Math.min(page, lastPage));
  }, [pulse, enrolledClassesOnly]);

  useEffect(() => {
    localStorage.setItem('sapienza.adminDashboardCards', JSON.stringify({ order: cardOrder, pinned: pinnedCards }));
  }, [cardOrder, pinnedCards]);

  useEffect(() => {
    if (!selectedCard) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (activeRecord) setActiveRecord(null);
      else closeDrawer();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [selectedCard, activeRecord]);

  const daily = pulseDate === today() ? pulse : current;
  const cards: DashboardCard[] = dashboard ? [
    ...(can('users:read') ? [{ id: 'people', label: 'People registers', value: 'Open', caption: 'Browse students and people by role', href: '/admin/registers' }] : []),
    ...(can('records:read') ? [{ id: 'attendance', label: 'Absences · ' + pulseDate, value: !pulse || pulse.classes.every(c => c.enrolled === c.counts.unmarked) ? '—' : number(pulse.absentStudents.length), caption: 'Open attendance quick actions', href: '/admin/attendance', preview: 'attendance' as const }] : []),
    ...(can('finance:read') ? [
      { id: 'collected', label: 'Collected', value: money(dashboard.finance.collected), caption: `Of ${money(dashboard.finance.billed)} billed`, href: '/admin/finance/payments', preview: 'payments' as const },
      { id: 'outstanding', label: 'Outstanding', value: money(dashboard.finance.outstanding), caption: `${number(dashboard.invoices.filter(i => i.balance > 0).reduce((total, invoice) => total + invoice.count, 0))} invoices`, href: '/admin/finance/invoices', preview: 'invoices' as const }
    ] : []),
    ...(can('finance:read') ? [{ id: 'clearance', label: 'Invoice clearance', value: 'Review', caption: 'Review outstanding invoices and approvals', href: '/admin/finance', preview: 'invoices' as const }] : []),
    ...(can('welfare:health:read') || can('welfare:health:manage') ? [{ id: 'health', label: 'Recent clinic visits', value: 'View', caption: 'Open protected health log', href: '/admin/welfare/health', preview: 'health' as const }] : []),
    ...(can('support:manage') || can('support:assigned') ? [{ id: 'support', label: 'Open support tickets', value: number(dashboard.support.openTickets), caption: 'Review and resolve community submissions', href: '/support', preview: 'support' as const }] : []),
    ...(can('maintenance:manage') ? [{ id: 'maintenance', label: 'Open maintenance', value: number(dashboard.maintenance.openRequests), caption: 'Update requests and approvals', href: '/operations/maintenance', preview: 'maintenance' as const }] : []),
    ...(can('inventory:read') || can('inventory:manage') ? [{ id: 'inventory', label: 'Inventory', value: 'View', caption: 'Review stock and item details', href: '/operations/inventory', preview: 'inventory' as const }] : []),
    ...(can('staff:attendance:read') ? [{ id: 'staff', label: 'Active staff clock-ins', value: number(dashboard.staff.currentlyClockedIn), caption: 'Review active shifts', href: '/operations/staff-attendance', preview: 'staff' as const }] : []),
    ...(can('admissions:manage') ? [{ id: 'admissions', label: 'New admissions inquiries', value: number(dashboard.admissions.newInquiries), caption: 'Review prospective family questions', href: '/admin/admissions' }] : [])
  ] : [];
  const orderedCards = [...cards].sort((a, b) => {
    const aPinned = pinnedCards.includes(a.id);
    const bPinned = pinnedCards.includes(b.id);
    return Number(bPinned) - Number(aPinned) || cardOrder.indexOf(a.id) - cardOrder.indexOf(b.id);
  });

  function closeDrawer() {
    setSelectedCard(null);
    setActiveRecord(null);
    setRecordAudit([]);
    setActionNote('');
    setActionError('');
  }

  function reorderCard(id: string, direction: -1 | 1) {
    setCardOrder((current) => {
      const visible = orderedCards.map((card) => card.id);
      const index = visible.indexOf(id);
      const target = index + direction;
      if (target < 0 || target >= visible.length) return current;
      const reordered = [...visible];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return [...reordered, ...current.filter((cardId) => !reordered.includes(cardId))];
    });
  }

  async function openCard(card: DashboardCard) {
    setSelectedCard(card);
    setActiveRecord(null);
    setRecords([]);
    setActionError('');
    setPreviewError('');
    if (!card.preview) return;
    await loadPreview(card.preview);
  }

  async function loadPreview(kind: PreviewKind) {
    setPreviewLoading(true);
    setPreviewError('');
    try {
      let next: PreviewRecord[] = [];
      if (kind === 'attendance') {
        const result = await attendanceCommand(pulseDate);
        setPulse(result);
        next = result.absentStudents.map((student) => ({
          id: student.studentId, studentId: student.studentId, title: student.studentName, subtitle: `${student.admissionNumber} · ${student.className}`, status: 'Absent',
          details: student.guardianContacts.map((contact) => `${contact.name} · ${contact.relationship} · ${contact.phoneNumber ?? contact.email}`),
          history: [], action: { kind: 'attendance', studentId: student.studentId, classId: student.classId, date: result.date }
        }));
      } else if (kind === 'support') {
        const result = can('support:manage') ? await supportTickets() : await assignedSupportTickets();
        next = result.tickets.filter((ticket) => ticket.status !== 'resolved').map((ticket) => ({
          id: ticket._id, title: `${ticket.ticketNumber} · ${ticket.subject}`, subtitle: `${ticket.category} · ${ticket.anonymous ? 'Anonymous' : getName(ticket.submitterId)}`,
          status: ticket.status.replace('_', ' '), details: [ticket.description, `Assigned to ${getName(ticket.assignedTo)}`],
          history: ticket.events.map((event) => `${new Date(event.createdAt).toLocaleString()} · ${event.type.replace('_', ' ')}${event.message ? ` · ${event.message}` : ''}`),
          action: { kind: 'support', ticket }
        }));
      } else if (kind === 'invoices') {
        const result = await financeInvoices();
        next = result.invoices.filter((invoice) => invoice.approvalStatus === 'pending' || invoice.balance > 0).slice(0, 30).map((invoice) => ({
          id: invoice._id, studentId: invoice.studentId._id, title: `${invoice.studentId.userId.firstName} ${invoice.studentId.userId.lastName}`, subtitle: `${invoice.studentId.admissionNumber} · ${invoice.feeStructureId.name}`,
          status: `${invoice.approvalStatus ?? 'approved'} · ${invoice.status}`, details: [`Amount ${money(invoice.amount)}`, ...(invoice.technologyFee ? [`Includes technology fee ₦${money(invoice.technologyFee)}`] : []), `Paid ${money(invoice.amountPaid)}`, `Balance ${money(invoice.balance)}`, `Due ${new Date(invoice.dueDate).toLocaleDateString()}`],
          history: [invoice.createdBy ? `Created by ${getName(invoice.createdBy)}` : '', invoice.reviewedBy ? `Reviewed by ${getName(invoice.reviewedBy)}` : ''].filter(Boolean), action: { kind: 'invoice', invoice }
        }));
      } else if (kind === 'payments') {
        const result = await financePayments();
        next = result.payments.slice(0, 30).map((payment) => ({
          id: payment._id, studentId: payment.studentId?._id, title: payment.studentId ? `${payment.studentId.userId.firstName} ${payment.studentId.userId.lastName}` : payment.transactionReference, subtitle: payment.studentId ? `${payment.studentId.admissionNumber} · ${payment.transactionReference}` : `Student record unavailable · ${payment.transactionReference}`,
          status: payment.approvalStatus ?? payment.status, details: [`${money(payment.amount)} · ${payment.provider}`, `Recorded ${new Date(payment.createdAt).toLocaleString()}`, `Invoice ${payment.invoiceId?.feeStructureId?.name ?? 'unavailable'}`],
          history: [], action: { kind: 'payment', payment }
        }));
      } else if (kind === 'health') {
        const result = await studentHealthRecords();
        next = result.records.slice(0, 30).map((record: StudentHealthRecord) => ({
          id: record._id, studentId: record.studentId._id, title: `${record.studentId.userId.firstName} ${record.studentId.userId.lastName}`, subtitle: `${record.studentId.admissionNumber} · ${new Date(record.visitedAt).toLocaleString()}`,
          status: 'Clinic visit', details: [record.visitReason, record.medication ? `Medication: ${record.medication}` : '', record.allergyNote ? `Care note: ${record.allergyNote}` : '', `Guardian summary: ${record.guardianSummary}`, record.internalNotes ? `Internal note: ${record.internalNotes}` : ''].filter(Boolean),
          history: [record.loggedBy ? `Logged by ${getName(record.loggedBy)}` : ''].filter(Boolean), action: { kind: 'readonly', entityType: 'StudentHealthRecord' }
        }));
      } else if (kind === 'inventory') {
        const result = await inventoryItems();
        next = result.items.filter((item) => item.active).slice(0, 30).map((item) => ({
          id: item._id, title: item.name, subtitle: `${item.assetTag ?? 'No asset tag'} · ${item.category} · ${item.location}`,
          status: `${item.quantity} ${item.unit} · ${item.condition.replace('_', ' ')}`, details: [`Type: ${item.itemType}`, `Reorder level: ${item.reorderLevel}`, item.notes ?? ''].filter(Boolean),
          history: item.movements.slice(-5).reverse().map((movement) => `${new Date(movement.createdAt).toLocaleString()} · ${movement.quantityChange > 0 ? '+' : ''}${movement.quantityChange} · ${movement.reason}`),
          action: { kind: 'inventory', item }
        }));
      } else if (kind === 'maintenance') {
        const result = await maintenanceRequests();
        next = result.requests.filter((request) => !['completed', 'rejected'].includes(request.status)).slice(0, 30).map((request) => ({
          id: request._id, title: request.title, subtitle: `${request.priority.toUpperCase()} · ${request.category} · ${request.location}`,
          status: request.status.replace('_', ' '), details: [request.description, `Requested by ${getName(request.requestedBy)}`, `Assigned to ${getName(request.assignedTo)}`],
          history: request.events.map((event) => `${new Date(event.createdAt).toLocaleString()} · ${event.action.replace('_', ' ')}${event.note ? ` · ${event.note}` : ''}`),
          action: { kind: 'maintenance', request }
        }));
      } else {
        const result = await recentStaffAttendance();
        next = result.records.map((record: StaffClockRecord) => ({
          id: record._id, title: getName(record.userId), subtitle: `Clocked in ${new Date(record.clockInAt).toLocaleString()}`,
          status: record.isActive ? 'Active' : 'Closed', details: [typeof record.staffId === 'object' && record.staffId ? `${record.staffId.jobTitle} · ${record.staffId.employeeNumber}` : '', record.clockOutAt ? `Clocked out ${new Date(record.clockOutAt).toLocaleString()}` : ''].filter(Boolean),
          history: [], action: { kind: 'readonly', entityType: 'StaffClockRecord' }
        }));
      }
      setRecords(next);
    } catch (loadError) {
      setPreviewError(loadErrorMessage(loadError, 'Unable to load records'));
    } finally {
      setPreviewLoading(false);
    }
  }

  async function selectRecord(record: PreviewRecord) {
    setActiveRecord(record);
    setActionNote('');
    setActionError('');
    setRecordAudit([]);
    setAuditError('');
    if (!can('audit:read')) return;
    const auditType: Record<PreviewAction['kind'], string> = {
      attendance: 'AttendanceRecord',
      support: 'SupportTicket',
      invoice: 'Invoice',
      payment: 'Payment',
      inventory: 'InventoryItem',
      maintenance: 'MaintenanceRequest',
      readonly: ''
    };
    const entityType = record.action.kind === 'readonly' ? record.action.entityType ?? '' : auditType[record.action.kind];
    if (!entityType) return;
    setAuditLoading(true);
    try {
      const { logs } = await auditLogs({ entityType, entityId: record.id });
      setRecordAudit(logs);
    } catch (loadError) {
      setAuditError(loadErrorMessage(loadError, 'Unable to load this record’s audit history'));
    } finally {
      setAuditLoading(false);
    }
  }

  function showAttendanceRows(students: AttendanceCommand['absentStudents'], label: string) {
    const nextRecords = students.map((student) => ({
      id: student.studentId,
      title: student.studentName,
      subtitle: `${student.admissionNumber} · ${student.className}`,
      status: 'Absent',
      details: student.guardianContacts.map((contact) => `${contact.name} · ${contact.relationship} · ${contact.phoneNumber ?? contact.email}`),
      history: [],
      action: { kind: 'attendance' as const, studentId: student.studentId, classId: student.classId, date: pulse?.date ?? pulseDate }
    }));
    setSelectedCard({ id: 'attendance', label, value: String(students.length), caption: '', href: '/admin/attendance', preview: 'attendance' });
    setRecords(nextRecords);
    setActiveRecord(null);
    setPreviewError('');
    if (nextRecords.length === 1) void selectRecord(nextRecords[0]);
  }

  async function updateSelected(action: PreviewAction, value: string) {
    const previous = activeRecord;
    setActionError('');
    setSaving(true);
    if (previous) setActiveRecord({ ...previous, status: value.replace('_', ' ') });
    try {
      if (action.kind === 'attendance') {
        await saveAttendance({ studentId: action.studentId, classId: action.classId, date: action.date, status: value as AttendanceRecord['status'] });
      } else if (action.kind === 'support') {
        await updateSupportTicket(action.ticket._id, { status: value as SupportTicketRecord['status'], ...(value === 'resolved' ? { note: actionNote.trim() || 'Resolved from the admin dashboard.' } : {}) });
      } else if (action.kind === 'invoice') {
        await reviewFinanceInvoice(action.invoice._id, value as 'approved' | 'rejected', actionNote.trim() || undefined);
      } else if (action.kind === 'payment') {
        await reviewOfflinePayment(action.payment._id, value as 'approved' | 'rejected', actionNote.trim() || undefined);
      } else if (action.kind === 'inventory') {
        await updateInventoryItem(action.item._id, { condition: value as InventoryItemRecord['condition'] });
      } else if (action.kind === 'maintenance') {
        await updateMaintenanceRequest(action.request._id, { status: value as MaintenanceRequestRecord['status'], ...((actionNote.trim() || ['completed', 'rejected'].includes(value)) ? { note: actionNote.trim() || `${value.replace('_', ' ')} from the admin dashboard.` } : {}) });
      }
      setActionNote('');
      setRefreshKey((key) => key + 1);
      if (selectedCard?.preview) await loadPreview(selectedCard.preview);
      setActiveRecord(null);
    } catch (saveError) {
      if (previous) setActiveRecord(previous);
      setActionError(loadErrorMessage(saveError, 'Unable to save this update'));
    } finally {
      setSaving(false);
    }
  }

  const dashboardViewState = getAdminDashboardViewState(Boolean(dashboard), loading, Boolean(error));
  if (dashboardViewState === 'loading') return <section className="admin-overview" aria-live="polite"><p className="muted">Loading school overview...</p></section>;
  if (dashboardViewState === 'error') return <section className="admin-overview overview-error" role="alert"><p>{error}</p><button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button></section>;
  if (dashboardViewState !== 'overview' || !dashboard) return null;
  const attendanceTotal = dashboard.attendance.reduce((total, item) => total + item.count, 0);
  const attendanceClasses = pulse?.classes.filter((item) => !enrolledClassesOnly || item.enrolled > 0) ?? [];
  const attendancePageSize = 8;
  const attendancePageCount = Math.ceil(attendanceClasses.length / attendancePageSize);
  const visibleAttendanceClasses = attendanceClasses.slice(attendancePage * attendancePageSize, (attendancePage + 1) * attendancePageSize);

  return <section className="admin-overview" aria-label="School overview">
    {error && <p className="overview-pulse-error" role="alert">{error}<button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Retry</button></p>}
    <SchoolOverview dashboard={dashboard} permissions={permissions} pulse={canReadAttendance && daily?.date === today() ? daily : null} refresh={refreshKey} />
    {hash==="#tools" && <details className="so-panel" open={pinnedCards.length > 0}><summary>Quick views &amp; pinned tools</summary>
    <div className="overview-metrics">
      {orderedCards.map((card, index) => <article className={`overview-card${pinnedCards.includes(card.id) ? ' is-pinned' : ''}`} key={card.id}>
        <button className="overview-metric" type="button" onClick={() => void openCard(card)} aria-haspopup="dialog">
          <small>{card.label}</small><strong>{card.value}</strong><span>{card.caption} →</span>
        </button>
        <div className="overview-card-controls">
          <button type="button" aria-pressed={pinnedCards.includes(card.id)} aria-label={`${pinnedCards.includes(card.id) ? 'Unpin' : 'Pin'} ${card.label}`} onClick={() => setPinnedCards((current) => current.includes(card.id) ? current.filter((id) => id !== card.id) : [...current, card.id])}>{pinnedCards.includes(card.id) ? '★ Pinned' : '☆ Pin'}</button>
          <button type="button" aria-label={`Move ${card.label} up`} disabled={index === 0} onClick={() => reorderCard(card.id, -1)}>↑</button>
          <button type="button" aria-label={`Move ${card.label} down`} disabled={index === orderedCards.length - 1} onClick={() => reorderCard(card.id, 1)}>↓</button>
        </div>
      </article>)}
    </div>
    </details>}
    {hash==="#reports" && canReadAttendance && <details className="so-panel"><summary>Daily class attendance</summary><section className="overview-attendance-pulse" aria-label="Daily class attendance">
      <header><div><small>LIVE CLASS MONITORING</small><h3>Daily class attendance</h3><p>Click an absent student to update their attendance without leaving this page.</p></div><div className="overview-pulse-controls"><label className="enrolled-classes-toggle"><input type="checkbox" checked={enrolledClassesOnly} onChange={(event) => { setEnrolledClassesOnly(event.target.checked); setAttendancePage(0); }} />Enrolled classes only</label><label>Date<input type="date" value={pulseDate} onChange={(event) => { setPulse(null); setPulseDate(event.target.value); setAttendancePage(0); }} /></label></div></header>
      {pulse && <>
        <div className="overview-pulse-summary"><span><strong>{number(pulse.classes.reduce((total, item) => total + item.enrolled, 0))}</strong> Enrolled</span><span><strong>{number(pulse.classes.reduce((total, item) => total + item.counts.present, 0))}</strong> Present</span><span><strong>{number(pulse.absentStudents.length)}</strong> Absent</span><span><strong>{number(pulse.classes.reduce((total, item) => total + item.counts.unmarked, 0))}</strong> Unmarked</span></div>
        <div className="overview-pulse-table-wrap"><table data-mobile-cards="" className="overview-pulse-table"><thead><tr><th>Class</th><th>Enrolled</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th></tr></thead><tbody>{visibleAttendanceClasses.map((item) => {
          const absentInClass = pulse.absentStudents.filter((student) => student.classId === item._id);
          return <tr key={item._id}><td data-field="Class">{can('academics:read') ? <Link className="overview-cell-action" to={`/admin/classes/${encodeURIComponent(item._id)}?date=${encodeURIComponent(pulse.date)}`}><strong>{item.name}</strong><small>{item.level}</small></Link> : <span>{item.name}<small>{item.level}</small></span>}</td><td data-field="Enrolled">{item.enrolled}</td><td data-field="Present">{item.counts.present}</td><td data-field="Absent">{item.counts.absent > 0 ? <button className="overview-count-action" type="button" aria-label={`View ${item.counts.absent} absent students in ${item.name}`} onClick={() => showAttendanceRows(absentInClass, `${item.name} absentees`)}>{item.counts.absent}</button> : item.counts.absent}</td><td data-field="Late">{item.counts.late}</td><td data-field="Excused">{item.counts.excused}</td><td data-field="Unmarked">{item.counts.unmarked}</td></tr>;
        })}</tbody></table>{!attendanceClasses.length && <p className="muted">{enrolledClassesOnly ? 'No enrolled classes are in the attendance scope.' : 'No classes are in the attendance scope.'}</p>}</div>
        {attendancePageCount > 1 && <footer className="overview-pulse-pagination"><span>Showing {attendancePage * attendancePageSize + 1}–{Math.min((attendancePage + 1) * attendancePageSize, attendanceClasses.length)} of {attendanceClasses.length} classes</span><div><button type="button" disabled={attendancePage === 0} onClick={() => setAttendancePage((page) => page - 1)}>Previous</button><span>Page {attendancePage + 1} of {attendancePageCount}</span><button type="button" disabled={attendancePage >= attendancePageCount - 1} onClick={() => setAttendancePage((page) => page + 1)}>Next</button></div></footer>}
        {pulse.absentStudents.length > 0 && <div className="overview-absent-preview"><h4>Absent on {pulseDate}</h4>{pulse.absentStudents.slice(0, 8).map((student) => <div className="overview-absent-row" key={student.studentId}>
          <Link className="overview-student-profile-link" to={studentProfileHref(student.studentId)}><strong>{student.studentName}</strong></Link>
          <span>{student.className} · {student.admissionNumber}</span>
          <button type="button" onClick={() => showAttendanceRows([student], 'Recorded absences')}>Review <span aria-hidden="true">→</span></button>
        </div>)}</div>}
      </>}
    </section></details>}
    {hash==="#reports" && canReadAttendance && dashboard.attendance.length > 0 && <details className="so-panel"><summary>All-time attendance</summary><div className="overview-attendance"><div><small>ALL-TIME ATTENDANCE RECORDS</small><h3>Recorded status totals</h3></div><dl>{dashboard.attendance.map((item) => <div key={item._id}><dt>{item._id}</dt><dd>{number(item.count)}</dd></div>)}</dl></div></details>}
    {selectedCard && <div className="quick-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
      <section className="quick-edit-modal" role="dialog" aria-modal="true" aria-labelledby="quick-drawer-title">
        <header><div><small>QUICK VIEW &amp; EDIT</small><h2 id="quick-drawer-title">{selectedCard.label}</h2><p>{selectedCard.caption}</p></div><button type="button" className="quick-drawer-close" onClick={closeDrawer} aria-label="Close modal">×</button></header>
        {selectedCard.preview ? <>
          {previewError && <p className="quick-drawer-error" role="alert">{previewError}<button type="button" onClick={() => void loadPreview(selectedCard.preview!)}>Retry</button></p>}
          {previewLoading ? <p className="muted" aria-live="polite">Loading current records...</p> : <div className="quick-record-list">{records.map((record) => <div className="quick-record-row" key={record.id}>
            <span className="quick-record-identity">{record.studentId ? <Link className="quick-student-profile-link" to={studentProfileHref(record.studentId)} onClick={closeDrawer}>{record.title}</Link> : <strong>{record.title}</strong>}<small>{record.subtitle}</small></span>
            <span className="quick-record-status">{record.status}</span><button className="quick-record-open" type="button" aria-label={`View details for ${record.title}`} onClick={() => void selectRecord(record)}>›</button>
          </div>)}</div>}
          {!previewLoading && !previewError && !records.length && <p className="muted">No records need attention right now.</p>}
        </> : <p className="muted">Use the linked workspace for this area.</p>}
        <footer><Link to={selectedCard.href} onClick={closeDrawer}>Open full workspace →</Link></footer>
      </section>
    </div>}
    {activeRecord && <div className="quick-record-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveRecord(null); }}>
      <section className="quick-edit-modal quick-record-modal" role="dialog" aria-modal="true" aria-labelledby="quick-record-title">
        <header><div><small>RECORD DETAILS</small>{activeRecord.studentId ? <h2 id="quick-record-title"><Link className="quick-student-profile-link" to={studentProfileHref(activeRecord.studentId)} onClick={closeDrawer}>{activeRecord.title}</Link></h2> : <h2 id="quick-record-title">{activeRecord.title}</h2>}<p>{activeRecord.subtitle}</p></div><button type="button" className="quick-drawer-close" onClick={() => setActiveRecord(null)} aria-label="Close record details">×</button></header>
        <dl className="quick-record-details"><div><dt>Status</dt><dd>{activeRecord.status}</dd></div>{activeRecord.details.map((detail) => <div key={detail}><dt>Details</dt><dd>{detail}</dd></div>)}</dl>
        {activeRecord.history.length > 0 && <section className="quick-record-history"><h3>Recent activity</h3><ol>{activeRecord.history.map((entry, index) => <li key={`${entry}-${index}`}>{entry}</li>)}</ol></section>}
        {can('audit:read') && <section className="quick-record-history"><h3>Audit history</h3>{auditLoading ? <p role="status">Loading audit history...</p> : auditError ? <p className="quick-drawer-error" role="alert">{auditError}</p> : recordAudit.length ? <ol>{recordAudit.map((entry) => <li key={entry._id}>{new Date(entry.createdAt).toLocaleString()} · {typeof entry.actorId === 'object' && entry.actorId ? `${entry.actorId.firstName} ${entry.actorId.lastName}` : typeof entry.actorId === 'string' ? 'Staff account' : 'System'} · {entry.action}</li>)}</ol> : <p className="muted">No audit entries are recorded for this item.</p>}</section>}
        {activeRecord.action.kind !== 'readonly' && <section className="quick-record-actions">
          {activeRecord.action.kind === 'attendance' && (can('records:manage') ? <label>Attendance status<select defaultValue="present" onChange={(event) => void updateSelected(activeRecord.action, event.target.value)} disabled={saving}><option value="present">Present</option><option value="late">Late</option><option value="excused">Excused</option><option value="absent">Absent</option></select></label> : <p className="muted">Attendance updates require records management access.</p>)}
          {activeRecord.action.kind === 'support' && <><label>Update ticket status<select defaultValue={activeRecord.action.ticket.status} onChange={(event) => {
            const value = event.target.value;
            if (value === 'resolved') setActionNote((note) => note || 'Resolved from the admin dashboard.');
            void updateSelected(activeRecord.action, value);
          }} disabled={saving}><option value="new">New</option><option value="under_review">Under review</option><option value="resolved">Resolved</option></select></label>{activeRecord.action.ticket.events.length > 0 && <p>Audit history and activity are listed above.</p>}</>}
          {activeRecord.action.kind === 'invoice' && activeRecord.action.invoice.approvalStatus === 'pending' && (can('finance:invoice:approve') ? <div className="quick-action-buttons"><button type="button" disabled={saving} onClick={() => void updateSelected(activeRecord.action, 'approved')}>Approve invoice</button><button type="button" disabled={saving} onClick={() => void updateSelected(activeRecord.action, 'rejected')}>Reject invoice</button></div> : <p className="muted">Invoice approval access is required to clear this record.</p>)}
          {activeRecord.action.kind === 'payment' && activeRecord.action.payment.approvalStatus === 'pending' && (can('finance:payment:approve') ? <div className="quick-action-buttons"><button type="button" disabled={saving} onClick={() => void updateSelected(activeRecord.action, 'approved')}>Approve payment</button><button type="button" disabled={saving} onClick={() => void updateSelected(activeRecord.action, 'rejected')}>Reject payment</button></div> : <p className="muted">Payment approval access is required to clear this record.</p>)}
          {activeRecord.action.kind === 'inventory' && (can('inventory:manage') ? <label>Condition<select defaultValue={activeRecord.action.item.condition} onChange={(event) => void updateSelected(activeRecord.action, event.target.value)} disabled={saving}>{(['excellent', 'good', 'fair', 'poor', 'needs_repair'] as const).map((condition) => <option key={condition} value={condition}>{condition.replace('_', ' ')}</option>)}</select></label> : <p className="muted">Inventory management access is required to edit this item.</p>)}
          {activeRecord.action.kind === 'maintenance' && !['completed', 'rejected'].includes(activeRecord.action.request.status) && <label>Update request status<select defaultValue={activeRecord.action.request.status} onChange={(event) => void updateSelected(activeRecord.action, event.target.value)} disabled={saving}>{[activeRecord.action.request.status, ...maintenanceNextStatuses[activeRecord.action.request.status]].map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}</select></label>}
          {['support', 'invoice', 'payment', 'maintenance'].includes(activeRecord.action.kind) && <label>Update note<textarea value={actionNote} onChange={(event) => setActionNote(event.target.value)} maxLength={2000} rows={3} /></label>}
          {saving && <p role="status">Saving update...</p>}
          {actionError && <p className="quick-drawer-error" role="alert">{actionError}</p>}
        </section>}
        {activeRecord.action.kind === 'readonly' && <p className="muted">This record is available for review; editing is managed in its full workspace.</p>}
        <footer><Link to={selectedCard?.href ?? '/admin'} onClick={closeDrawer}>Open full workspace →</Link></footer>
      </section>
    </div>}
  </section>;
}
