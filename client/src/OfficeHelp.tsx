import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  managedUsers,
  staffContactDirectory,
  type StaffContactRecord,
} from './api';
import { buildWhatsAppUrl, emailUrl, phoneCallUrl } from './contact-links';
import './office-help.css';

const academic: Record<string, string> = {
  '#teachers': 'class teacher assignments',
  '#teaching': 'subject teacher assignments',
  '#timetable': 'the weekly timetable',
  '#subjects': 'subject plans',
  '#classes': 'classes and arms',
  '#calendar': 'session dates and terms',
  '#publish': 'the school calendar',
  '#sessions': 'session settings',
  '#wizard': 'the new session',
};
const offices: Record<string, [string, string, string, string]> = {
  '/admin/academics': [
    'registrar',
    'registrar',
    'academic setup',
    'Registrar → Classes',
  ],
  '/admin/students': [
    'registrar',
    'registrar',
    'student registration and enrolment',
    'Registrar → Students',
  ],
  '/admin/admissions': [
    'secretary',
    'secretary',
    'admissions enquiries',
    'Staff → Admissions inquiries',
  ],
  '/admin/finance': [
    'bursar',
    'bursar',
    'student invoices',
    'Bursar → Invoices',
  ],
  '/admin/finance/invoices': [
    'bursar',
    'bursar',
    'student invoices',
    'Bursar → Invoices',
  ],
  '/admin/finance/fees': [
    'bursar',
    'bursar',
    'school fee structures',
    'Bursar → Fee structures',
  ],
  '/admin/finance/payments': [
    'bursar',
    'bursar',
    'payment records',
    'Bursar → Payments',
  ],
  '/admin/welfare/health': [
    'school_nurse',
    'school nurse',
    'student health records',
    'Staff portal → Health log',
  ],
  '/admin/report-cards': [
    'head_teacher',
    'head teacher',
    'academic results',
    'Staff portal → Report cards',
  ],
};
export function OfficeHelp({ userId }: { userId: string }) {
  const { pathname, hash } = useLocation();
  const path = pathname.replace(/\/$/, '');
  if (path === '/admin/users')
    return (
      <details className="office-help">
        <summary>Who handles teacher onboarding?</summary>
        <p>
          School administrators create staff accounts and assign roles. Once
          teachers have accounts, the registrar can assign them to classes and
          subjects under Classes.
        </p>
        <Link to="/admin/academics#teachers">Class teacher assignments</Link>
      </details>
    );
  const office = offices[path];
  if (!office) return null;
  const [role, label, area, route] = office;
  const task = path === '/admin/academics' ? (academic[hash] ?? area) : area;
  return (
    <Contact
      key={userId + path + hash}
      {...{ role, label, task, route, userId }}
    />
  );
}
function Contact({ role, label, task, route, userId }: Record<string, string>) {
  const [contacts, set] = useState<StaffContactRecord[]>();
  const [failed, fail] = useState(false);
  const [draft, edit] = useState(
    'Please review ' +
      task +
      ' and let me know when it’s done. You can find it under ' +
      route +
      '.',
  );
  async function load() {
    fail(false);
    set(undefined);
    try {
      const [{ users }, { staff }] = await Promise.all([
        managedUsers(),
        staffContactDirectory(),
      ]);
      const ids = new Set(
        users
          .filter(
            (u) =>
              u.status === 'active' &&
              u._id !== userId &&
              u.roleIds.some((r) => r.name === role),
          )
          .map((u) => u._id),
      );
      set(
        staff.filter(
          (s) => s.employmentStatus === 'active' && ids.has(s.userId._id),
        ),
      );
    } catch {
      fail(true);
    }
  }
  return (
    <details
      className="office-help"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>
        Ask the {label} to help with {task}
      </summary>
      <p>
        You can make changes here or ask the {label} to help. Their workspace is{' '}
        {route}.
      </p>
      {failed ? (
        <button onClick={load}>Could not load contacts. Retry</button>
      ) : !contacts ? (
        <p role="status">Finding staff…</p>
      ) : !contacts.length ? (
        <p>
          No other active {label} with a staff profile found.{' '}
          <Link to="/admin/users">Check staff roles</Link>
        </p>
      ) : (
        <>
          <label>
            Request message
            <textarea
              rows={2}
              maxLength={600}
              value={draft}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <small>
            Keep private records in the portal. Review and send the message in
            your chosen app.
          </small>
          {contacts.map((s) => {
            const u = s.userId;
            const wa = buildWhatsAppUrl(s.whatsappNumber, draft);
            const phone = phoneCallUrl(s.phoneNumber);
            const mail = emailUrl(u.email);
            return (
              <div key={s._id}>
                <strong>
                  {u.firstName} {u.lastName}
                </strong>
                {wa && (
                  <a href={wa} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                )}
                {mail && (
                  <a
                    href={
                      mail +
                      '?subject=' +
                      encodeURIComponent('School request – ' + task) +
                      '&body=' +
                      encodeURIComponent(draft)
                    }
                  >
                    Email
                  </a>
                )}
                {phone && <a href={phone}>Call</a>}
                {!wa && !mail && !phone && (
                  <Link to="/admin/staff-contacts">Add contact details</Link>
                )}
              </div>
            );
          })}
        </>
      )}
    </details>
  );
}
