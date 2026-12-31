import { ClassOptions } from './ClassOptions';
import {TermRollover, belongsToTerm} from './Rollover';
import {ReviewTools,RosterReport,skipped,type Outcome} from './RosterReview';
import {classLabel, routeStudents, studentRows} from './roster-checks';
import {checkStudentCodes} from './api';
import { useEffect, useRef, useState } from 'react';
import { useLocation,useSearchParams } from 'react-router-dom';
import { applyStudentProgression, classEnrollments, currentUser, enrollmentClasses, enrollStudent, reenrollStudent, schoolTerms, updateStudentByLoginCode, updateStudentPassword, type ClassEnrollment, type EnrollmentClass, type EnrollmentInvoiceGeneration, type SchoolTerm } from './api';
import { downloadCsv } from './csv-utils';
import { generateTemporaryPassword } from './temporary-password';
import { downloadRosterWorkbook, readRosterFile } from './roster-workbooks';
import './student-enrollment.css';
import './roster-details.css';

function localDateInput() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function temporaryPassword() {
  return generateTemporaryPassword();
}

type ProgressionDecision = '' | 'promoted' | 'retained' | 'withdrawn' | 'graduated';
type ProgressionDraft = { decision: ProgressionDecision; nextClassId: string; alumniVisibility: 'members' | 'public' };
type EnrollmentAction = 'new' | 'returning' | 'spreadsheet';
type StudentImportPreviewRow = ReturnType<typeof routeStudents>[number];

function invoiceGenerationNotice(result: EnrollmentInvoiceGeneration) {
  if (result.failed) return ' Automatic invoice generation failed; enrollment succeeded. Open Finance → Invoices and generate the missing invoice after resolving the issue.';
  if (result.needsFeeSetup) return ' No fee structure is configured for this class, school year, and term. Configure it under Finance → Fee structures, then generate the missing invoice.';
  if (result.createdCount) return ` ${result.createdCount} invoice${result.createdCount === 1 ? '' : 's'} submitted for approval.`;
  return '';
}

export function StudentEnrollmentPage() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const locationState=useLocation().state;
  const [searchParams, setSearchParams] = useSearchParams();
  const [classes, setClasses] = useState<EnrollmentClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [returningLoginCode, setReturningLoginCode] = useState('');
  const [enrollments, setEnrollments] = useState<ClassEnrollment[]>([]);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [admissionDate, setAdmissionDate] = useState(localDateInput);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [address, setAddress] = useState('');
  const [guardianFirstName, setGuardianFirstName] = useState('');
  const [guardianLastName, setGuardianLastName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState('');
  const [enrollmentMessage, setEnrollmentMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [termsLoading, setTermsLoading] = useState(false);
  const [loadedRegisterClassId, setLoadedRegisterClassId] = useState('');
  const [saving, setSaving] = useState(false);
  const [activeAction, setActiveAction] = useState<EnrollmentAction | null>(null);
  const [studentImportPreview, setStudentImportPreview] = useState<StudentImportPreviewRow[] | null>(null);
  const [flagged,filterRows]=useState(false);
  const [results,report]=useState<Outcome[]>([]);
  const [progress,advance]=useState<number|null>(null);
  const [bulkMessage, setBulkMessage] = useState('');
  const [canManageStudents, setCanManageStudents] = useState(false);
  const [editingPasswordId, setEditingPasswordId] = useState('');
  const [newStudentPassword, setNewStudentPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [selectedProgressionIds, setSelectedProgressionIds] = useState<string[]>([]);
  const [progressionDrafts, setProgressionDrafts] = useState<Record<string, ProgressionDraft>>({});
  const [nextSchoolYearId, setNextSchoolYearId] = useState('');
  const [nextYearTerms, setNextYearTerms] = useState<SchoolTerm[]>([]);
  const [nextTermId, setNextTermId] = useState('');
  const [bulkDecision, setBulkDecision] = useState<ProgressionDecision>('');
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkVisibility, setBulkVisibility] = useState<'members' | 'public'>('members');
  const [progressionSaving, setProgressionSaving] = useState(false);
  const [progressionMessage, setProgressionMessage] = useState('');

  useEffect(() => {
    let active = true;
    enrollmentClasses().then(({ classes: availableClasses }) => {
      if (!active) return;
      setClasses(availableClasses);
      const preferredClass = availableClasses.find(c => c._id === searchParams.get("review")) ?? availableClasses.find((schoolClass) => schoolClass.schoolYearId.status === 'active') ?? availableClasses[0];
      setSelectedClassId(preferredClass?._id ?? '');
    }).catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load class registers'); })
      .finally(() => { if (active) setLoading(false); });
    currentUser().then(({ user }) => { if (active) setCanManageStudents(user.roles?.some((role) => role.permissions.includes('academics:manage')) ?? false); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const selectedClass = classes.find((schoolClass) => schoolClass._id === selectedClassId);
  const [singleClass, setSingleClass] = useState(false);
  const sessionClasses = classes.filter(c => c.schoolYearId._id === selectedClass?.schoolYearId._id);
  const sessions = [...new Map(classes.map(c => [c.schoolYearId._id, c.schoolYearId])).values()];
  const currentRoster = enrollments.filter(e => e.studentId?.userId && e.studentId.enrollmentStatus === 'active' && e.studentId.classId === selectedClassId);
  const [rolling, setRolling] = useState(false);
  useEffect(() => {
    setSelectedProgressionIds([]);
    setProgressionDrafts({});
    setProgressionMessage('');
    const destination = searchParams.get('destination');
    const reviewing = selectedClassId && selectedClassId === searchParams.get('review');
    setNextSchoolYearId(reviewing && nextSchoolYears.some(y => y._id === destination) ? destination! : '');
    setBulkClassId('');
    setBulkDecision('');
    setBulkVisibility('members');
  }, [selectedClassId]);
  const nextSchoolYears = [...new Map(classes
    .filter((schoolClass) => schoolClass.schoolYearId.status !== 'closed' && schoolClass.schoolYearId._id !== selectedClass?.schoolYearId._id
      && new Date(schoolClass.schoolYearId.startsAt).getTime() > new Date(selectedClass?.schoolYearId.endsAt ?? 0).getTime())
    .map((schoolClass) => [schoolClass.schoolYearId._id, schoolClass.schoolYearId] as const)).values()];
  useEffect(() => {
    if (canManageStudents && selectedClassId && selectedClassId === searchParams.get('review') && loadedRegisterClassId === selectedClassId)
      document.getElementById('progression')?.scrollIntoView();
  }, [canManageStudents, selectedClassId, loadedRegisterClassId, searchParams]);
  const nextYearClasses = classes.filter((schoolClass) => schoolClass.schoolYearId._id === nextSchoolYearId);

  useEffect(() => {
    if (!selectedClass) {
      setTerms([]);
      setEnrollments([]);
      setSelectedTermId('');
      setTermsLoading(false);
      setLoadedRegisterClassId('');
      return;
    }
    let active = true;
    setTermsLoading(true);
    setTerms([]);setEnrollments([]);setLoadedRegisterClassId('');
    setError('');
    Promise.all([schoolTerms(selectedClass.schoolYearId._id), classEnrollments(selectedClass._id, selectedClass.schoolYearId._id)])
      .then(([termData, enrollmentData]) => {
        if (!active) return;
        setTerms(termData.terms);
        setSelectedTermId((current) => termData.terms.some((term) => term._id === current) ? current : termData.terms[0]?._id ?? '');
        setEnrollments(enrollmentData.enrollments);
      })
      .catch((loadError) => { if (active) {setSelectedTermId('');setError(loadError instanceof Error ? loadError.message : 'Unable to load this class register');} })
      .finally(() => {
        if (!active) return;
        setTermsLoading(false);
        setLoadedRegisterClassId(selectedClass._id);
      });
    return () => { active = false; };
  }, [selectedClass]);

  useEffect(() => {
    if (searchParams.get('action') !== 'spreadsheet' || loading || termsLoading || !selectedClass || loadedRegisterClassId !== selectedClass._id) return;
    setActiveAction('spreadsheet');
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete('action');
    setSearchParams(nextSearchParams, { replace: true, state: locationState });
  }, [loadedRegisterClassId, loading, searchParams, selectedClass, setSearchParams, termsLoading]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!activeAction || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [activeAction]);

  useEffect(() => {
    setBulkClassId('');
    setNextTermId('');
    setNextYearTerms([]);
    if (!nextSchoolYearId) return;
    let active = true;
    schoolTerms(nextSchoolYearId).then(({ terms: availableTerms }) => {
      if (!active) return;
      setNextYearTerms(availableTerms);
      setNextTermId((current) => availableTerms.some((term) => term._id === current) ? current : availableTerms[0]?._id ?? '');
    }).catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load next-year terms'); });
    return () => { active = false; };
  }, [nextSchoolYearId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedClass || !selectedTermId) return;
    setSaving(true);
    setError('');
    setEnrollmentMessage('');
    try {
      const hasGuardianDetails = [guardianFirstName, guardianLastName, guardianEmail, guardianPhone, guardianRelationship].some((value) => value.trim());
      if (hasGuardianDetails && (!guardianEmail.trim() || !guardianRelationship.trim())) {
        setError('To link guardian details, enter the guardian email and relationship. Leave all guardian fields blank if not available.');
        return;
      }
      const result = await enrollStudent({
        firstName,
        ...(middleName.trim() ? { middleName: middleName.trim() } : {}),
        lastName,
        password,
        admissionDate,
        schoolYearId: selectedClass.schoolYearId._id,
        termId: selectedTermId,
        classId: selectedClass._id,
        ...(dateOfBirth ? { dateOfBirth } : {}),
        ...(gender ? { gender: gender as 'female' | 'male' | 'other' | 'undisclosed' } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(guardianEmail.trim() && guardianRelationship.trim() ? {
          guardian: {
            ...(guardianFirstName.trim() ? { firstName: guardianFirstName.trim() } : {}),
            ...(guardianLastName.trim() ? { lastName: guardianLastName.trim() } : {}),
            email: guardianEmail.trim(),
            ...(guardianPhone.trim() ? { phoneNumber: guardianPhone.trim() } : {}),
            relationship: guardianRelationship.trim()
          }
        } : {})
      });
      setEnrollmentMessage(`${result.student.firstName} ${result.student.lastName} registered. Login code: ${result.student.loginCode}. Initial password: ${password}.${result.guardian ? result.guardian.accountCreated ? ` Guardian account created for ${result.guardian.email}; temporary password: ${result.guardian.temporaryPassword}.` : ` Linked to existing guardian account ${result.guardian.email}.` : ''}${invoiceGenerationNotice(result.invoiceGeneration)}`);
      setFirstName('');
      setMiddleName('');
      setLastName('');
      setPassword('');
      setDateOfBirth('');
      setGender('');
      setAddress('');
      setGuardianFirstName('');
      setGuardianLastName('');
      setGuardianEmail('');
      setGuardianPhone('');
      setGuardianRelationship('');
      const refreshed = await classEnrollments(selectedClass._id, selectedClass.schoolYearId._id);
      setEnrollments(refreshed.enrollments);
      setActiveAction(null);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to register student');
    } finally {
      setSaving(false);
    }
  }

  async function importStudents(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedClass || !selectedTermId) return;
    setSaving(true);
    setError('');
    setBulkMessage('');
    setStudentImportPreview(null);
    try {
      const { headers, rows, rowNumbers, yearId } = await readRosterFile(file);
      if (yearId && yearId !== selectedClass.schoolYearId._id)
        throw Error('This workbook belongs to a different school or session. Check the session or download a fresh workbook.');
      filterRows(false);
      const existing = [...enrollments];
      const targets = routeStudents(studentRows(headers, rows, rowNumbers, []), headers, sessionClasses, singleClass ? selectedClass : undefined);
      const ids = [...new Set(targets.filter(r => !r.issues.length && r.classId && r.classId !== selectedClass._id).map(r => r.classId))];
      for (let i=0; i<ids.length; i+=4) {
        const registers = await Promise.all(ids.slice(i,i+4).map(id => classEnrollments(id, selectedClass.schoolYearId._id)));
        for (const register of registers) existing.push(...register.enrollments);
      }
      const preview = routeStudents(studentRows(headers,rows,rowNumbers,existing.flatMap(e=>e.studentId?.userId?[e.studentId.userId]:[])), headers, sessionClasses, singleClass ? selectedClass : undefined);
      const codes=preview.filter(r=>!r.issues.length&&r.student.logincode).map(r=>r.student.logincode);
      if(codes.length){
        const valid = new Set<string>();
        for (let i=0; i<codes.length; i+=250)
          for (const code of (await checkStudentCodes(codes.slice(i,i+250))).codes) valid.add(code);
        for(const row of preview)if(!row.issues.length&&row.student.logincode&&!valid.has(row.student.logincode))row.issues.push('Student code not found or outside your access. Check the code before updating.');
      }
      setStudentImportPreview(preview);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to prepare student import');
    } finally {
      setSaving(false);
    }
  }

  async function commitStudentImport() {
    if (!selectedClass || !selectedTermId || !studentImportPreview) return;
    const validRows = studentImportPreview.filter((row) => row.issues.length === 0);
    if (!validRows.length) return;
    const updates=validRows.filter(r=>r.student.logincode).length;
    const warnings=validRows.filter(r=>r.warnings.length).length;
    if(!window.confirm(`Create ${validRows.length-updates} students across ${classTotals.size} classes · ${selectedClass.schoolYearId.name} · ${terms.find(t=>t._id===selectedTermId)?.name}, update ${updates} profiles and skip ${studentImportPreview.length-validRows.length} rows? ${warnings?warnings+' valid rows have warnings. ':''}Profile updates do not change enrolment. New enrolments may generate invoices.`))return;
    const outcomes=skipped(studentImportPreview);
    advance(0);report([]);
    setSaving(true);
    setError('');
    setBulkMessage('');
    try {
      const studentCredentials: string[][] = [['firstName', 'middleName', 'lastName', 'loginCode', 'temporaryPassword', 'className']];
      const guardianCredentials: string[][] = [['firstName', 'lastName', 'email', 'temporaryPassword']];
      const failures = outcomes.map(r=>`Row ${r.rowNumber}: ${r.detail}`);
      const missingGuardianRows: number[] = [];
      let missingFeeSetupCount = 0;
      let invoiceGenerationFailureCount = 0;
      let createdCount = 0;
      let updatedCount = 0;
      for (const previewRow of validRows) {
        const student = previewRow.student;
        const rowNumber = previewRow.rowNumber;
        const guardianFields = ['guardianfirstname', 'guardianlastname', 'guardianemail', 'guardianphone', 'guardianrelationship'];
        const hasGuardianDetails = guardianFields.some((field) => student[field]?.trim());
        if (!student.logincode && !hasGuardianDetails) missingGuardianRows.push(rowNumber);
        const guardian = student.guardianemail && student.guardianrelationship ? {
          ...(student.guardianfirstname ? { firstName: student.guardianfirstname } : {}),
          ...(student.guardianlastname ? { lastName: student.guardianlastname } : {}),
          email: student.guardianemail,
          ...(student.guardianphone ? { phoneNumber: student.guardianphone } : {}),
          relationship: student.guardianrelationship
        } : undefined;
        const studentDetails = {
          firstName: student.firstname,
          ...(student.middlename ? { middleName: student.middlename } : {}),
          lastName: student.lastname,
          ...(student.admissiondate ? { admissionDate: student.admissiondate } : {}),
          ...(student.dateofbirth ? { dateOfBirth: student.dateofbirth } : {}),
          ...(student.gender ? { gender: student.gender.toLowerCase() as 'female' | 'male' | 'other' | 'undisclosed' } : {}),
          ...(student.address ? { address: student.address } : {}),
          ...(guardian ? { guardian } : {})
        };
        const password = temporaryPassword();
        try {
          const result = student.logincode
            ? await updateStudentByLoginCode(student.logincode.trim(), studentDetails)
            : await enrollStudent({
              ...studentDetails,
              password,
              admissionDate: student.admissiondate || localDateInput(),
              schoolYearId: selectedClass.schoolYearId._id,
              termId: selectedTermId,
              classId: previewRow.classId
            });
          if (student.logincode) {
            updatedCount += 1;
          } else {
            createdCount += 1;
            studentCredentials.push([student.firstname, student.middlename ?? '', student.lastname, result.student.loginCode ?? '', password ?? '', previewRow.className]);
            if ('invoiceGeneration' in result) {
              if (result.invoiceGeneration.failed) invoiceGenerationFailureCount += 1;
              else if (result.invoiceGeneration.needsFeeSetup) missingFeeSetupCount += 1;
            }
          }
          if (result.guardian?.accountCreated && result.guardian.temporaryPassword) {
            guardianCredentials.push([student.guardianfirstname ?? '', student.guardianlastname ?? '', result.guardian.email, result.guardian.temporaryPassword]);
          }
          const billing='invoiceGeneration' in result ? result.invoiceGeneration : undefined;
          outcomes.push({rowNumber,status:student.logincode?'Updated':'Created',detail:previewRow.className + ' ' + (billing?.failed?'Check invoice generation':billing?.needsFeeSetup?'No matching fees':!student.logincode&&!hasGuardianDetails?'Guardian not provided':'')});
        } catch (importError) {
          const detail=importError instanceof Error ? importError.message : 'Unable to register or update student';
          failures.push(`Row ${rowNumber}: ${detail}`);
          outcomes.push({rowNumber,status:'Check',detail});
        } finally { advance(n=>(n??0)+1); }
      }
      report(outcomes);
      setStudentImportPreview(null);
      setActiveAction(null);

      const credentialErrors: string[] = [];
      let studentCredentialsDownloaded = false;
      let guardianCredentialsDownloaded = false;
      if (studentCredentials.length > 1) {
        try { downloadCsv('student-login-credentials.csv', studentCredentials); studentCredentialsDownloaded = true; }
        catch (downloadError) { credentialErrors.push(downloadError instanceof Error ? downloadError.message : 'Unable to download student credentials'); }
      }
      if (guardianCredentials.length > 1) {
        try { downloadCsv('parent-temporary-credentials.csv', guardianCredentials); guardianCredentialsDownloaded = true; }
        catch (downloadError) { credentialErrors.push(downloadError instanceof Error ? downloadError.message : 'Unable to download guardian credentials'); }
      }
      const failureSummary = failures.slice(0, 8).join('; ');
      const remainingFailures = failures.length > 8 ? `; and ${failures.length - 8} more` : '';
      const missingGuardianSummary = missingGuardianRows.length ? ` ${missingGuardianRows.length} student row${missingGuardianRows.length === 1 ? ' has' : 's have'} no guardian details (rows ${missingGuardianRows.join(', ')}); add guardians later from Guardian contacts.` : '';
      const invoiceSummary = invoiceGenerationFailureCount
        ? ` Automatic invoice generation failed for ${invoiceGenerationFailureCount} new student${invoiceGenerationFailureCount === 1 ? '' : 's'}; retry from Finance → Invoices.`
        : missingFeeSetupCount
          ? ` No matching fee structure was configured for ${missingFeeSetupCount} new student${missingFeeSetupCount === 1 ? '' : 's'}; configure fees, then generate missing invoices in Finance → Invoices.`
          : '';
      setBulkMessage(`${createdCount} student${createdCount === 1 ? '' : 's'} created and ${updatedCount} updated.${studentCredentialsDownloaded ? ' New student credentials downloaded separately.' : ''}${guardianCredentialsDownloaded ? ' New guardian credentials downloaded separately.' : ''}${credentialErrors.length ? ` Credential download failed: ${credentialErrors.join('; ')}.` : ''}${invoiceSummary}${missingGuardianSummary}${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
      const refreshed = await classEnrollments(selectedClass._id, selectedClass.schoolYearId._id).catch(()=>null);
      if(refreshed)setEnrollments(refreshed.enrollments);
      else setError('Import finished. Reload the register before submitting any more rows.');
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to import students');
    } finally {
      advance(null);
      setSaving(false);
    }
  }

  async function submitReturningStudent(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedClass || !selectedTermId) return;
    setSaving(true);
    setError('');
    setEnrollmentMessage('');
    try {
      const result = await reenrollStudent({ loginCode: returningLoginCode, schoolYearId: selectedClass.schoolYearId._id, termId: selectedTermId, classId: selectedClass._id });
      setEnrollmentMessage(`${result.student.firstName} ${result.student.lastName} added to this session. Login code remains ${result.student.loginCode}.${invoiceGenerationNotice(result.invoiceGeneration)}`);
      setReturningLoginCode('');
      const refreshed = await classEnrollments(selectedClass._id, selectedClass.schoolYearId._id);
      setEnrollments(refreshed.enrollments);
      setActiveAction(null);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to enroll returning student');
    } finally {
      setSaving(false);
    }
  }

  async function submitStudentPassword(event: React.FormEvent, studentId: string) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setPasswordMessage('');
    try {
      await updateStudentPassword(studentId, newStudentPassword);
      setPasswordMessage('Temporary student password updated. The student must change it at next sign-in.');
      setEditingPasswordId('');
      setNewStudentPassword('');
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : 'Unable to update student password');
    } finally {
      setSaving(false);
    }
  }

  function updateProgressionDraft(studentId: string, patch: Partial<ProgressionDraft>) {
    setProgressionDrafts((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] ?? { decision: '', nextClassId: '', alumniVisibility: 'members' }), ...patch }
    }));
  }

  function applyBulkDecision() {
    if (!selectedProgressionIds.length || !bulkDecision) return;
    if ((bulkDecision === 'promoted' || bulkDecision === 'retained') && !bulkClassId) {
      setError('Choose a next-year class before applying promotion or retention.');
      return;
    }
    setError('');
    setProgressionMessage('');
    setProgressionDrafts((current) => {
      const next = { ...current };
      for (const studentId of selectedProgressionIds) {
        next[studentId] = {
          decision: bulkDecision,
          nextClassId: bulkDecision === 'promoted' || bulkDecision === 'retained' ? bulkClassId : '',
          alumniVisibility: bulkVisibility
        };
      }
      return next;
    });
  }

  async function submitProgressionDecisions() {
    if (!selectedClass || !selectedProgressionIds.length) return;
    for (const studentId of selectedProgressionIds) {
      const draft = progressionDrafts[studentId];
      if (!draft?.decision) {
        setError('Choose a decision for every selected student. Use the row controls for individual exceptions.');
        return;
      }
      if ((draft.decision === 'promoted' || draft.decision === 'retained') && !draft.nextClassId) {
        setError('Choose a next-year class for every promoted or retained student.');
        return;
      }
    }
    const decisions = selectedProgressionIds.map((studentId) => {
      const draft = progressionDrafts[studentId];
      return {
        studentId,
        decision: progressionDrafts[studentId].decision as Exclude<ProgressionDecision, ''>,
        ...(progressionDrafts[studentId].decision === 'promoted' || progressionDrafts[studentId].decision === 'retained' ? { nextClassId: progressionDrafts[studentId].nextClassId } : {}),
        ...(progressionDrafts[studentId].decision === 'graduated' ? { alumniVisibility: progressionDrafts[studentId].alumniVisibility } : {})
      };
    });
    const continuingStudents = decisions.filter((decision) => decision.decision === 'promoted' || decision.decision === 'retained');
    if (continuingStudents.length && (!nextSchoolYearId || !nextTermId)) {
      setError('Choose a next school year and term for promoted and retained students.');
      return;
    }
    const summary = decisions.reduce<Record<string, number>>((counts, decision) => {
      counts[decision.decision] = (counts[decision.decision] ?? 0) + 1;
      return counts;
    }, {});
    const summaryText = Object.entries(summary).map(([decision, count]) => `${count} ${decision}`).join(', ');
    if (!window.confirm(`Confirm individual year-end decisions for ${selectedProgressionIds.length} students across ${classTotals.size} classes: ${summaryText}. Existing records will be preserved. Continue?`)) return;
    setProgressionSaving(true);
    setError('');
    setProgressionMessage('');
    try {
      const result = await applyStudentProgression({
        sourceClassId: selectedClass._id,
        sourceSchoolYearId: selectedClass.schoolYearId._id,
        ...(nextSchoolYearId ? { nextSchoolYearId } : {}),
        ...(continuingStudents.length ? { termId: nextTermId } : {}),
        decisions
      });
      const updated = result.results.filter((item) => item.outcome === 'created').length;
      const unchanged = result.results.length - updated;
      const invoiceGenerationResults = result.results.flatMap((item) => item.invoiceGeneration ? [item.invoiceGeneration] : []);
      const invoiceFailures = invoiceGenerationResults.filter((item) => item.failed).length;
      const missingFeeSetup = invoiceGenerationResults.filter((item) => item.needsFeeSetup).length;
      const invoiceSummary = invoiceFailures
        ? ` Automatic invoice generation failed for ${invoiceFailures} student${invoiceFailures === 1 ? '' : 's'}; retry from Finance → Invoices.`
        : missingFeeSetup
          ? ` No matching fee structure was configured for ${missingFeeSetup} student${missingFeeSetup === 1 ? '' : 's'}; configure fees, then generate missing invoices in Finance → Invoices.`
          : '';
      setProgressionMessage(`${updated} student decision${updated === 1 ? '' : 's'} applied; ${unchanged} already matched and were safely left unchanged.${invoiceSummary}`);
      setSelectedProgressionIds([]);
      setProgressionDrafts({});
      const refreshed = await classEnrollments(selectedClass._id, selectedClass.schoolYearId._id);
      setEnrollments(refreshed.enrollments);
    } catch (progressionError) {
      setError(progressionError instanceof Error ? progressionError.message : 'Unable to apply student progression decisions');
    } finally {
      setProgressionSaving(false);
    }
  }

  const classTotals = new Map<string,number>();
  for (const row of studentImportPreview ?? []) {
    if (!row.issues.length && row.classId) classTotals.set(row.className, (classTotals.get(row.className) ?? 0) + 1);
  }
  const validStudentImportCount = studentImportPreview?.filter((row) => row.issues.length === 0).length ?? 0;
  const actionTitles: Record<EnrollmentAction, string> = {
    new: 'Register a new student',
    returning: 'Enroll a returning student',
    spreadsheet: 'Register students from a spreadsheet'
  };

  function closeEnrollmentDialog() {
    if (saving) return;
    if (dialogRef.current?.open) dialogRef.current.close();
    setActiveAction(null);
    setStudentImportPreview(null);
  }

  return <section className="student-register">
    <header className="student-register-heading">
      <div><small>STUDENT ENROLMENT</small><h2>Class register</h2></div>
      <div className="student-register-context">
        <label>Class and session<select value={selectedClassId} onChange={(event) => { setSelectedClassId(event.target.value); setEnrollmentMessage(''); }} disabled={rolling || progressionSaving || saving || loading || classes.length === 0}><option value="">Select a class</option><ClassOptions classes={classes} /></select></label>
        {selectedClass && <label>Term<select value={selectedTermId} onChange={(event) => setSelectedTermId(event.target.value)} required disabled={rolling || progressionSaving || saving || termsLoading || !terms.length}><option value="">Select a term</option>{terms.map((term) => <option key={term._id} value={term._id}>{term.name}</option>)}</select></label>}
      </div>
    </header>
    {error && !activeAction && <p className="form-error" role="alert">{error}</p>}
    {enrollmentMessage && <p className="student-login-code" role="status">{enrollmentMessage}</p>}
    <RosterReport kind="student" results={results}/>
    {bulkMessage && <p className="student-login-code" role="status">{bulkMessage}</p>}
    {loading ? <p className="muted" aria-live="polite">Loading your class registers...</p> : !classes.length ? <div className="student-register-empty"><h3>No class register is assigned</h3><p className="muted">Ask an administrator to assign you as the class teacher before enrolling students.</p></div> : <>
      <div className="student-register-actions" aria-label="Enrollment actions">
        <button type="button" className="student-register-primary-action" onClick={() => { setError(''); setActiveAction('new'); }} disabled={!selectedTermId || saving}>Register new student</button>
        <button type="button" onClick={() => { setError(''); setActiveAction('returning'); }} disabled={!selectedTermId || saving}>Enroll returning student</button>
        <button type="button" onClick={() => { setError(''); setStudentImportPreview(null); setActiveAction('spreadsheet'); }} disabled={!selectedTermId || saving}>Register from spreadsheet</button>
      </div>
      <section className="student-register-roster" aria-label="Enrolled students">
        <header><div><small>{selectedClass?.schoolYearId.name ?? 'SCHOOL YEAR'}</small><h3>{selectedClass?.name ?? 'Class roster'}</h3></div><span>{enrollments.length} {enrollments.length === 1 ? 'student' : 'students'}</span></header>
        {enrollments.length ? <div className="results-table-wrap"><table className="results-table"><thead><tr><th>Student</th><th>Student login code</th><th>Terms</th>{canManageStudents && <th>Account</th>}</tr></thead><tbody>{enrollments.map((enrollment) => <tr key={enrollment._id}><td>{[enrollment.studentId.userId.firstName, enrollment.studentId.userId.middleName, enrollment.studentId.userId.lastName].filter(Boolean).join(' ')}</td><td><strong>{enrollment.studentId.userId.loginCode || enrollment.studentId.admissionNumber}</strong></td><td>{terms.filter(t => belongsToTerm(enrollment, t._id)).map(t => t.name).join(', ') || '—'}</td>{canManageStudents && <td>{editingPasswordId === enrollment.studentId._id ? <form className="student-password-reset" onSubmit={(event) => void submitStudentPassword(event, enrollment.studentId._id)}><input aria-label="New student password" type="password" minLength={8} autoComplete="new-password" value={newStudentPassword} onChange={(event) => setNewStudentPassword(event.target.value)} required /><button type="submit" disabled={saving}>Save</button><button type="button" onClick={() => { setEditingPasswordId(''); setNewStudentPassword(''); }}>Cancel</button></form> : <button type="button" className="student-password-reset-button" onClick={() => { setEditingPasswordId(enrollment.studentId._id); setNewStudentPassword(''); }}>Reset password</button>}</td>}</tr>)}</tbody></table></div> : <p className="muted">No students are registered in this class yet.</p>}
        {passwordMessage && <p className="student-login-code" role="status">{passwordMessage}</p>}
      </section>
      {canManageStudents && selectedClass && <TermRollover key={selectedClass._id} group={selectedClass}
        terms={terms} roster={currentRoster} busy={rolling || progressionSaving} lock={setRolling}
        update={(ids, term) => setEnrollments(old => old.map(e => ids.includes(e.studentId._id) && !belongsToTerm(e, term)
          ? {...e, additionalTerms: [...(e.additionalTerms ?? []), term]} : e))} />}
      {canManageStudents && selectedClass && <details id="progression" open={selectedClassId === searchParams.get('review')} className="student-progression-disclosure">
        <summary><span>Year-end progression</span><small>Review promotion, retention, withdrawal, and graduation decisions</small></summary>
        <p>{currentRoster.length} eligible · {enrollments.length-currentRoster.length} no longer active in this class. Review up to 250 at a time.</p>
        <section className="student-progression">
        <header><div><small>END-OF-YEAR REVIEW</small><h3>Individual student decisions</h3></div><p>Choose each student's outcome. Historical enrollments stay unchanged.</p></header>
        <div className="student-progression-controls">
          <label>Next school year<select value={nextSchoolYearId} onChange={(event) => { setNextSchoolYearId(event.target.value); setSelectedProgressionIds([]); setProgressionDrafts({}); }}><option value="">Select next year</option>{nextSchoolYears.map((year) => <option key={year._id} value={year._id}>{year.name}</option>)}</select></label>
          {nextYearTerms.length > 0 && <label>Next-year term<select value={nextTermId} onChange={(event) => setNextTermId(event.target.value)}><option value="">Select term</option>{nextYearTerms.map((term) => <option key={term._id} value={term._id}>{term.name}</option>)}</select></label>}
          <label>Apply to selected students<select value={bulkDecision} onChange={(event) => setBulkDecision(event.target.value as ProgressionDecision)}><option value="">Choose bulk decision</option><option value="promoted">Promoted</option><option value="retained">Retained</option><option value="withdrawn">Withdrawn</option><option value="graduated">Graduated</option></select></label>
          {(bulkDecision === 'promoted' || bulkDecision === 'retained') && <label>Bulk next-year class<select value={bulkClassId} onChange={(event) => setBulkClassId(event.target.value)}><option value="">Select class</option><ClassOptions classes={nextYearClasses} source={selectedClass} decision={bulkDecision} /></select></label>}
          {bulkDecision === 'graduated' && <label>Alumni visibility<select value={bulkVisibility} onChange={(event) => setBulkVisibility(event.target.value as 'members' | 'public')}><option value="members">Members only (recommended)</option><option value="public">Public alumni listing</option></select></label>}
          <button type="button" onClick={applyBulkDecision} disabled={!selectedProgressionIds.length || !bulkDecision}>Apply to selected</button>
        </div>
        {nextSchoolYears.length === 0 && <p className="muted">No later school year is configured. You can record withdrawal or graduation now; create a later year and classes to promote or retain students.</p>}
        {currentRoster.length === 0 ? <p className="muted">There are no enrolled students to review in this class.</p> : <div className="student-progression-table-wrap"><table className="student-progression-table"><thead><tr>
          <th><input type="checkbox" aria-label="Select all students" checked={currentRoster.length > 0 && selectedProgressionIds.length === Math.min(250, currentRoster.length)} onChange={(event) => setSelectedProgressionIds(event.target.checked ? currentRoster.slice(0,250).map((entry) => entry.studentId._id) : [])} /></th><th>Student</th><th>Decision</th><th>Next class</th><th>Alumni visibility</th>
        </tr></thead><tbody>{currentRoster.map((enrollment) => {
          const studentId = enrollment.studentId._id;
          const draft = progressionDrafts[studentId] ?? { decision: '', nextClassId: '', alumniVisibility: 'members' as const };
          const selected = selectedProgressionIds.includes(studentId);
          return <tr key={enrollment._id}>
            <td><input type="checkbox" aria-label={`Select ${enrollment.studentId.userId.firstName} ${enrollment.studentId.userId.lastName}`} checked={selected} disabled={!selected && selectedProgressionIds.length >= 250} onChange={(event) => setSelectedProgressionIds((current) => event.target.checked ? [...current, studentId] : current.filter((id) => id !== studentId))} /></td>
            <td>{[enrollment.studentId.userId.firstName, enrollment.studentId.userId.middleName, enrollment.studentId.userId.lastName].filter(Boolean).join(' ')}</td>
            <td><select value={draft.decision} onChange={(event) => updateProgressionDraft(studentId, { decision: event.target.value as ProgressionDecision })}><option value="">Choose decision</option><option value="promoted">Promote</option><option value="retained">Retain</option><option value="withdrawn">Withdraw</option><option value="graduated">Graduate</option></select></td>
            <td>{draft.decision === 'promoted' || draft.decision === 'retained' ? <select value={draft.nextClassId} onChange={(event) => updateProgressionDraft(studentId, { nextClassId: event.target.value })}><option value="">Select next class</option><ClassOptions classes={nextYearClasses} source={selectedClass} decision={draft.decision} /></select> : '—'}</td>
            <td>{draft.decision === 'graduated' ? <select value={draft.alumniVisibility} onChange={(event) => updateProgressionDraft(studentId, { alumniVisibility: event.target.value as 'members' | 'public' })}><option value="members">Members only</option><option value="public">Public listing</option></select> : '—'}</td>
          </tr>;
        })}</tbody></table></div>}
        {progressionMessage && <p className="student-login-code" role="status">{progressionMessage}</p>}
        <button type="button" className="student-progression-submit" onClick={() => void submitProgressionDecisions()} disabled={!selectedProgressionIds.length || progressionSaving || rolling}>{progressionSaving ? 'Applying decisions…' : `Confirm decisions for ${selectedProgressionIds.length} selected`}</button>
        </section>
      </details>}
    </>}
    {activeAction && <dialog
      ref={dialogRef}
      className="student-enrollment-dialog"
      aria-modal="true"
      aria-labelledby="student-enrollment-dialog-title"
      onClose={() => setActiveAction(null)}
      onCancel={(event) => { if (saving) event.preventDefault(); }}
      onClick={(event) => { if (event.target === event.currentTarget) closeEnrollmentDialog(); }}
    >
      <header className="student-enrollment-dialog-heading">
        <div><small>CLASS REGISTER</small><h2 id="student-enrollment-dialog-title">{actionTitles[activeAction]}</h2><p>{activeAction === 'spreadsheet' && !singleClass ? selectedClass?.schoolYearId.name : selectedClass?.name} · {terms.find((term) => term._id === selectedTermId)?.name}</p></div>
        <button type="button" onClick={closeEnrollmentDialog} disabled={saving} aria-label="Close dialog">×</button>
      </header>
      <div className="student-enrollment-dialog-body">
        {error && <p className="form-error" role="alert">{error}</p>}
        {activeAction === 'new' && <form className="student-register-form" onSubmit={submit}>
          <div className="student-register-fields">
            <label>First name<input value={firstName} onChange={(event) => setFirstName(event.target.value)} autoComplete="given-name" required /></label>
            <label>Middle name<input value={middleName} onChange={(event) => setMiddleName(event.target.value)} autoComplete="additional-name" /></label>
            <label>Surname<input value={lastName} onChange={(event) => setLastName(event.target.value)} autoComplete="family-name" required /></label>
            <label className="student-password-field">Initial password<div><input type="password" minLength={8} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required /><button type="button" onClick={() => setPassword(temporaryPassword())}>Generate</button></div></label>
            <label>Date of birth<input type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} /></label>
            <label>Registration date<input type="date" value={admissionDate} onChange={(event) => setAdmissionDate(event.target.value)} required /></label>
            <label>Gender<select value={gender} onChange={(event) => setGender(event.target.value)}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="undisclosed">Prefer not to say</option></select></label>
            <label>Address<input value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" /></label>
          </div>
          <fieldset className="student-guardian-fields">
            <legend>Primary parent / guardian (optional)</legend>
            <div className="student-register-fields">
              <label>First name<input value={guardianFirstName} onChange={(event) => setGuardianFirstName(event.target.value)} /></label>
              <label>Surname<input value={guardianLastName} onChange={(event) => setGuardianLastName(event.target.value)} /></label>
              <label>Email<input type="email" value={guardianEmail} onChange={(event) => setGuardianEmail(event.target.value)} /></label>
              <label>Phone<input type="tel" value={guardianPhone} onChange={(event) => setGuardianPhone(event.target.value)} /></label>
              <label>Relationship<input value={guardianRelationship} onChange={(event) => setGuardianRelationship(event.target.value)} placeholder="Mother, father, guardian..." /></label>
            </div>
            <small>We’ll link an existing parent account by email or create one if it doesn’t exist. New account credentials are shown once.</small>
          </fieldset>
          <button className="primary" disabled={saving || !selectedTermId}>{saving ? 'Registering...' : 'Register student'}</button>
        </form>}
        {activeAction === 'returning' && <form className="student-returning-form" onSubmit={submitReturningStudent}>
          <p>Enter the student’s login code to add them to this class and term.</p>
          <label>Student login code<input value={returningLoginCode} onChange={(event) => setReturningLoginCode(event.target.value.toUpperCase())} placeholder="SchoolCode12345678" required /></label>
          <button type="submit" disabled={saving || !selectedTermId}>{saving ? 'Saving...' : 'Enroll for this session'}</button>
        </form>}
        {activeAction === 'spreadsheet' && <section className="student-bulk-import">
          <div className="roster-target">
          <label>Upload scope
            <select disabled={saving} value={singleClass ? 'single' : 'all'} onChange={e => {setSingleClass(e.target.value === 'single'); setStudentImportPreview(null); setError('');}}>
              <option value="all">All classes in one workbook</option>
              <option value="single">Single class or older template</option>
            </select>
          </label>
            {singleClass ? <label>Class and session for new students<select disabled={rolling || progressionSaving || saving} value={selectedClassId} onChange={e=>{setStudentImportPreview(null);setSelectedClassId(e.target.value);setSelectedTermId('')}}><ClassOptions classes={classes} /></select></label> :
              <label>Academic session<select disabled={saving} value={selectedClass?.schoolYearId._id} onChange={e=>{
                setStudentImportPreview(null);
                setSelectedClassId(classes.find(c=>c.schoolYearId._id===e.target.value)!._id);
                setSelectedTermId('');
              }}>{sessions.map(y=><option key={y._id} value={y._id}>{y.name}</option>)}</select></label>}
            <label>Enrolment term<select disabled={saving||termsLoading||!terms.length} value={selectedTermId} onChange={e=>{setStudentImportPreview(null);setSelectedTermId(e.target.value)}}>{!terms.length&&<option value="">{termsLoading?'Loading…':'No terms available'}</option>}{terms.map(t=><option key={t._id} value={t._id}>{t.name}</option>)}</select></label>
          </div>
          <p>{singleClass ? 'Files without a class column use the selected class.' : 'Choose Class Name for each new student on the Roster sheet. The Classes sheet lists available classes and arms.'} Upload up to 5,000 rows in Excel or CSV. Leave login codes blank for new students. Existing codes update profiles only.</p>
          <button type="button" className="student-template-button" disabled={saving || !selectedClass} onClick={() => selectedClass && void downloadRosterWorkbook('students', {
            year: selectedClass.schoolYearId.name,
            yearId: selectedClass.schoolYearId._id,
            names: (singleClass ? [selectedClass] : sessionClasses).map(classLabel)
          }).catch((downloadError) => setError(downloadError instanceof Error ? downloadError.message : 'Unable to prepare the student workbook'))}>Download Excel template · {singleClass ? selectedClass?.name : sessionClasses.length + ' classes'}</button>
          <label className="student-file-picker">Choose completed CSV or Excel file<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void importStudents(event)} disabled={rolling || progressionSaving || saving || termsLoading || !selectedTermId || loadedRegisterClassId!==selectedClassId} /></label>
          {studentImportPreview && <section className="student-import-preview" aria-label="Student import preview">
            <header><div><small>IMPORT PREVIEW</small><h3>{validStudentImportCount} ready · {studentImportPreview.length - validStudentImportCount} need attention</h3></div><p>Rows with errors will be skipped. New account credentials will be downloaded separately.</p></header>
            <div className="roster-plan">{studentImportPreview.filter(r=>!r.issues.length&&!r.student.logincode).length} new · {studentImportPreview.filter(r=>!r.issues.length&&r.student.logincode).length} profile updates · {selectedClass?.schoolYearId.name} · {terms.find(t=>t._id===selectedTermId)?.name}</div>
            {!!classTotals.size && <details open={classTotals.size <= 6}><summary>New students by class ({classTotals.size})</summary>
              <p>{Array.from(classTotals, ([name,count])=>name+' ('+count+')').join(' · ')}</p>
            </details>}
            <ReviewTools rows={studentImportPreview} kind="student" filtered={flagged} toggle={filterRows} progress={progress}/>
            {!saving && <div className="student-import-preview-table"><table><thead><tr><th>Row</th><th>Student</th><th>Class</th><th>Login code</th><th>Validation</th></tr></thead><tbody>{studentImportPreview.filter(r=>!flagged||r.issues.length||r.warnings.length).map((row) => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td>{[row.student.firstname, row.student.middlename, row.student.lastname].filter(Boolean).join(' ') || '—'}</td><td>{row.className || '—'}</td><td>{row.student.logincode || 'New student'}</td><td>{row.issues.length ? row.issues.join(' ') : row.warnings.length ? 'Review · '+row.warnings.join(' ') : 'Ready to import'}</td></tr>)}</tbody></table></div>}
            <footer><button type="button" onClick={() => setStudentImportPreview(null)} disabled={saving}>Choose another file</button><button type="button" onClick={() => void commitStudentImport()} disabled={saving || validStudentImportCount === 0}>{saving ? 'Importing...' : `Import ${validStudentImportCount} valid row${validStudentImportCount === 1 ? '' : 's'}`}</button></footer>
          </section>}
        </section>}
      </div>
    </dialog>}
  </section>;
}
