import { useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadCsv } from './csv-utils';
import { downloadRosterWorkbook, type RosterTemplateKind } from './roster-workbooks';
import './spreadsheet-center.css';

type SpreadsheetWorkflow = {
  key: string;
  title: string;
  description: string;
  format: string;
  permissions: string[];
  href: string;
  template?: RosterTemplateKind;
};

const workflows: SpreadsheetWorkflow[] = [
  {
    key: 'students',
    title: 'Student enrollment',
    description: 'Choose a session to download one workbook for all classes. Up to 25,000 students. Existing login codes update profiles only.',
    format: 'Excel workbook or CSV',
    permissions: ['academics:enroll'],
    href: '/admin/students?action=spreadsheet',
    template: 'students'
  },
  {
    key: 'staff',
    title: 'Staff accounts',
    description: 'Up to 25,000 new staff accounts per file. Check roles, email addresses and hire dates before creating accounts.',
    format: 'Excel workbook or CSV',
    permissions: ['users:manage', 'users:read'],
    href: '/admin/users#staff-import',
    template: 'staff'
  },
  {
    key: 'parents',
    title: 'Parent and guardian accounts',
    description: 'Create parent accounts first, then link them to students from the guardian contacts workflow.',
    format: 'Excel workbook or CSV',
    permissions: ['users:manage', 'users:read'],
    href: '/admin/users#parent-import',
    template: 'parents'
  },
  {
    key: 'guardian-links',
    title: 'Student-to-guardian links',
    description: 'Connect students to existing parent accounts using the student admission number and guardian email.',
    format: 'CSV',
    permissions: ['guardians:manage'],
    href: '/admin/guardians#guardian-import'
  }
];

export function SpreadsheetCenter({ permissions }: { permissions: string[] }) {
  const [downloading, setDownloading] = useState('');
  const [error, setError] = useState('');
  const availableWorkflows = workflows.filter((workflow) => workflow.permissions.every((permission) => permissions.includes(permission)));

  async function downloadTemplate(workflow: SpreadsheetWorkflow) {
    setDownloading(workflow.key);
    setError('');
    try {
      if (workflow.template) {
        await downloadRosterWorkbook(workflow.template);
      } else {
        downloadCsv('student-guardian-template.csv', [[
          'studentAdmissionNumber',
          'guardianEmail',
          'relationship',
          'phoneNumber',
          'isPrimaryContact'
        ]]);
      }
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : `Unable to prepare the ${workflow.title.toLowerCase()} template`);
    } finally {
      setDownloading('');
    }
  }

  return <section className="spreadsheet-center">
    <header className="spreadsheet-center-heading">
      <div>
        <small>ADMINISTRATION</small>
        <h2>Spreadsheet Center</h2>
        <p>Download a template, fill in the Roster sheet and open the upload workflow. Review flagged rows before confirming. Download the row report after importing and store new credentials privately.</p>
      </div>
    </header>
    {error && <p className="spreadsheet-center-error" role="alert">{error}</p>}
    <div className="spreadsheet-workflow-grid">
      {availableWorkflows.map((workflow) => <article className="spreadsheet-workflow" key={workflow.key}>
        <div className="spreadsheet-workflow-copy">
          <small>{workflow.format}</small>
          <h3>{workflow.title}</h3>
          <p>{workflow.description}</p>
        </div>
        <div className="spreadsheet-workflow-actions">
          {workflow.key !== 'students' && <button type="button" onClick={() => void downloadTemplate(workflow)} disabled={downloading !== ''}>
            {downloading === workflow.key ? 'Preparing template...' : 'Download template'}
          </button>}
          <Link to={workflow.href}>{workflow.key === 'students' ? 'Get workbook or upload' : 'Open upload workflow'} <span aria-hidden="true">→</span></Link>
        </div>
      </article>)}
    </div>
    {!availableWorkflows.length && <p className="spreadsheet-center-empty">No spreadsheet workflows are available for your current permissions.</p>}
  </section>;
}
