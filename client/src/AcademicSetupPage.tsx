import { Weighting } from './Weighting';
import {Grading} from './Grading';
import { TeachingReset } from './TeachingReset';
import { reassignTeacher } from './api';
import { AutoTeachers } from './AutoPlan';
import { CalendarSharing } from './SchoolCalendar';
import { WeeklyTimetable } from './WeeklyTimetable';
import { AcademicReadiness } from './AcademicReadiness';
import { SessionPreparation } from './SessionPreparation';
import { AcademicWizard } from './AcademicWizard';
import { SubjectLibrary } from './SubjectLibrary';
import type { SubjectBand } from './api';
import { CalendarPlanner } from './CalendarPlanner';
import { ClassStructure } from './ClassStructure';
import { SessionSwitch } from './Rollover';
import { createSchoolSubject } from './api';
import { useLocation, useNavigate } from 'react-router-dom';
import { AcademicOverview, tasks, type Task } from './AcademicOverview';
import './academic-guide.css';
import { useEffect, useState } from 'react';
import {
  assignClassTeacher,
  type ClassSection,
  createSchoolTerm,
  createSchoolYear,
  createTeachingAssignment,
  deleteSchoolClass,
  deleteSchoolTerm,
  deleteSchoolYear,
  deleteTeachingAssignment,
  schoolClasses,
  schoolSubjects,
  schoolTeachers,
  schoolTerms,
  schoolYears,
  teachingAssignments,
  updateSchoolTerm,
  updateSchoolYear,
  type SchoolClass,
  type SchoolSubject,
  type SchoolTerm,
  type SchoolYear,
  type TeacherStaff,
  type TeachingAssignmentRecord,
} from './api';
import './class-assignment.css';

export function AcademicSetupPage() {
  const { hash, pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState(false);
  const [unfinished, filterMissing] = useState(false);
  const task: Task =
    hash === '#setup-terms'
      ? 'calendar'
      : Object.prototype.hasOwnProperty.call(tasks, hash.slice(1))
        ? (hash.slice(1) as keyof typeof tasks)
        : 'overview';
  useEffect(() => {
    document.getElementById('academic-top')?.scrollIntoView({ block: 'start' });
  }, [hash]);

  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [sections, setSections] = useState<ClassSection[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [teachers, setTeachers] = useState<TeacherStaff[]>([]);
  const [library, setLibrary] = useState<SubjectBand[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [teachingAssignmentsList, setTeachingAssignmentsList] = useState<
    TeachingAssignmentRecord[]
  >([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [yearName, setYearName] = useState('');
  const [yearStart, setYearStart] = useState('');
  const [yearEnd, setYearEnd] = useState('');
  const [termName, setTermName] = useState('First Term');
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');
  const [assignmentStaffId, setAssignmentStaffId] = useState('');
  const [assignmentClassId, setAssignmentClassId] = useState('');
  const [assignmentSubjectId, setAssignmentSubjectId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [editingYearId, setEditingYearId] = useState('');
  const [editingYearName, setEditingYearName] = useState('');
  const [editingYearStart, setEditingYearStart] = useState('');
  const [editingYearEnd, setEditingYearEnd] = useState('');
  const [editingYearStatus, setEditingYearStatus] =
    useState<SchoolYear['status']>('planned');
  const [editingTermId, setEditingTermId] = useState('');
  const [editingTermName, setEditingTermName] = useState('');
  const [editingTermOrder, setEditingTermOrder] = useState(1);
  const [editingTermStart, setEditingTermStart] = useState('');
  const [editingTermEnd, setEditingTermEnd] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      schoolYears(),
      schoolTerms(),
      schoolClasses(),
      schoolTeachers(),
      schoolSubjects(),
      teachingAssignments(),
    ])
      .then(
        ([
          yearData,
          termData,
          classData,
          teacherData,
          subjectData,
          assignmentData,
        ]) => {
          if (!active) return;
          setYears(yearData.schoolYears);
          setTerms(termData.terms);
          setClasses(classData.classes);
          setSections(classData.sections ?? []);
          setTeachers(teacherData.teachers);
          setSubjects(subjectData.subjects);
          setLibrary(subjectData.library ?? []);
          setTeachingAssignmentsList(assignmentData.assignments);
          setLoaded(true);
          setSelectedYear((current) =>
            yearData.schoolYears.some((y) => y._id === current)
              ? current
              : yearData.schoolYears.find((y) => y.status === 'active')?._id ||
                yearData.schoolYears.find((y) => y.status === 'planned')?._id ||
                yearData.schoolYears[0]?._id ||
                '',
          );
        },
      )
      .catch((loadError) => {
        if (active)
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load academic setup',
          );
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const selectedYearTerms = terms.filter(
    (term) => term.schoolYearId === selectedYear,
  );
  const selectedYearClasses = classes.filter(
    (schoolClass) => schoolClass.schoolYearId === selectedYear,
  );
  const year = years.find((y) => y._id === selectedYear);
  const hasTeacher = (c: SchoolClass) =>
    teachers.some(
      (t) =>
        t._id ===
        (typeof c.classTeacherId === 'string'
          ? c.classTeacherId
          : c.classTeacherId?._id),
    );
  const sessionAssignments = teachingAssignmentsList.filter((a) =>
    selectedYearClasses.some((c) => c._id === a.classId?._id),
  );
  const [query, setQuery] = useState('');
  const [limit, more] = useState(20);
  const [replacement, replace] = useState('');
  const filtered = sessionAssignments.filter((a) =>
    [
      a.staffId?.userId?.firstName,
      a.staffId?.userId?.lastName,
      a.staffId?.employeeNumber,
      a.subjectId?.name,
      a.classId?.name,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function switchYear(id: string) {
    setQuery('');
    more(20);
    replace('');
    setSelectedYear(id);
    setEditingTermId('');
    setEditingYearId('');
    setAssignmentClassId('');
    setAssignmentSubjectId('');
    setAssignmentStaffId('');
    setTermStart('');
    setTermEnd('');
    setError('');
    filterMissing(false);
  }
  function openTask(destination: Task, target?: string) {
    setError('');
    if (destination === 'teaching') {
      setAssignmentClassId(target ?? '');
      setAssignmentSubjectId('');
    }
    navigate(
      {
        pathname,
        search,
        hash: destination === 'overview' ? '' : '#' + destination,
      },
      {
        state: {
          ...state,
          initialTerm: destination === 'timetable' ? target : undefined,
        },
      },
    );
  }
  function saved(id: string) {
    switchYear(id);
    setReloadKey((k) => k + 1);
    openTask('overview');
  }

  const planned =
    classes.find((c) => c._id === assignmentClassId)?.plannedSubjects ?? [];
  async function submit(
    event: React.FormEvent,
    action: () => Promise<unknown>,
  ) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await action();
      setReloadKey((key) => key + 1);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to save academic setup',
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeClassTeacher(
    schoolClass: SchoolClass,
    teacherId: string,
  ) {
    setBusy(true);
    setError('');
    try {
      await assignClassTeacher(schoolClass._id, teacherId || null);
      setReloadKey((key) => key + 1);
    } catch (assignmentError) {
      setError(
        assignmentError instanceof Error
          ? assignmentError.message
          : 'Unable to assign class teacher',
      );
    } finally {
      setBusy(false);
    }
  }

  const dateValue = (date?: string) =>
    date ? new Date(date).toLocaleDateString() : '';
  const dateInputValue = (date?: string) =>
    date ? new Date(date).toISOString().slice(0, 10) : '';

  async function removeRecord(action: () => Promise<unknown>) {
    if (
      !window.confirm(
        'Delete this academic record? Linked records cannot be deleted.',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await action();
      setReloadKey((key) => key + 1);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Unable to delete academic record',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="academic-setup" id="academic-top">
      {error && (
        <p role="alert" className="form-error">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              setReloadKey((k) => k + 1);
            }}
          >
            Reload
          </button>
        </p>
      )}
      {!loaded && !error && <p>Loading sessions…</p>}
      {loaded && (
        <>
          {task !== 'overview' && (
            <div className="guide-heading">
              <button onClick={() => openTask('overview')}>
                ← Session overview
              </button>
              <strong>{tasks[task]}</strong>
            </div>
          )}
          {year && task !== 'grading' && task !== 'weighting' &&  task !== 'wizard' && (
            <div className="guide-picker">
              <label htmlFor="academic-year">Working session</label>
              <select
                id="academic-year"
                disabled={busy}
                value={selectedYear}
                onChange={(e) => switchYear(e.target.value)}
              >
                {years.map((y) => (
                  <option key={y._id} value={y._id}>
                    {y.name} · {y.status}
                  </option>
                ))}
              </select>
              {task === 'overview' && (
                <button onClick={() => openTask('wizard')}>
                  + New session
                </button>
              )}
            </div>
          )}
          {!year && task !== 'sessions' && task !== 'wizard' && (
            <div className="guide-next">
              <h2>Set up your first session</h2>
              <p>Choose dates, classes and subjects in the guided setup.</p>
              <button onClick={() => openTask('wizard')}>
                Set up session →
              </button>{' '}
              <button onClick={() => openTask('sessions')}>Manual setup</button>
            </div>
          )}
          {task === 'grading' && <Grading />}
          {task === 'weighting' && <Weighting />}
          {year && task === 'overview' && (
            <AcademicOverview
              key={selectedYear + reloadKey}
              year={year}
              terms={selectedYearTerms.sort((a, b) => a.order - b.order)}
              open={openTask}
              teacherCount={teachers.length}
              hasPrevious={years.some((y) => y.endsAt < year.startsAt)}
              refresh={() => setReloadKey((k) => k + 1)}
              canAddStaff={pathname.startsWith('/admin/')}
            />
          )}
          {year && task === 'teachers' && (
            <section className="academic-panel">
              <h2>Choose a class teacher for each class</h2>
              <p>
                Changes save automatically. Subject teaching is assigned
                separately.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={unfinished}
                  onChange={(e) => filterMissing(e.target.checked)}
                />{' '}
                Only show unassigned classes
              </label>
              {!selectedYearClasses.length ? (
                <button onClick={() => openTask('classes')}>
                  Set up classes
                </button>
              ) : unfinished && selectedYearClasses.every(hasTeacher) ? (
                <p>All classes have a teacher.</p>
              ) : null}
              {selectedYearClasses
                .filter((c) => !unfinished || !hasTeacher(c))
                .map((c) => (
                  <label className="guide-row" key={c._id}>
                    {c.name}
                    <select
                      disabled={busy || year.status === 'closed'}
                      value={
                        (typeof c.classTeacherId === 'string'
                          ? c.classTeacherId
                          : c.classTeacherId?._id) ?? ''
                      }
                      onChange={(e) =>
                        void changeClassTeacher(c, e.target.value)
                      }
                    >
                      <option value="">Unassigned</option>
                      {teachers.map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.userId.firstName} {t.userId.lastName}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
            </section>
          )}
          {task === 'wizard' && (
            <>
              {' '}
              <AcademicWizard
                sections={sections}
                library={library}
                years={years}
                subjects={subjects}
                saved={saved}
              />
            </>
          )}
          {year && task === 'readiness' && (
            <>
              {' '}
              {years
                .filter((y) => y._id === selectedYear && y.status !== 'closed')
                .map((year) => (
                  <AcademicReadiness key={year._id + reloadKey} year={year} />
                ))}
            </>
          )}
          {year && task === 'timetable' && (
            <>
              {' '}
              {years
                .filter((y) => y._id === selectedYear)
                .map((year) => (
                  <WeeklyTimetable
                    initialTerm={state?.initialTerm}
                    key={selectedYear + reloadKey}
                    year={year}
                    terms={selectedYearTerms}
                    classes={selectedYearClasses}
                    teachers={teachers}
                    assignments={teachingAssignmentsList}
                    subjects={subjects}
                  />
                ))}
            </>
          )}
          {year && task === 'calendar' && (
            <>
              {' '}
              <CalendarPlanner
                key={selectedYear + ':' + reloadKey}
                selected={years.find((y) => y._id === selectedYear)}
                terms={selectedYearTerms}
                saved={saved}
              />
            </>
          )}
          {year && task === 'publish' && (
            <>
              {' '}
              {years
                .filter((y) => y._id === selectedYear && y.status !== 'closed')
                .map((y) => (
                  <CalendarSharing year={y._id} key={y._id + reloadKey} />
                ))}
            </>
          )}
          {task === 'sessions' && (
            <>
              {' '}
              {years
                .filter((y) => y._id === selectedYear)
                .map((target) => (
                  <SessionPreparation
                    key={target._id}
                    years={years}
                    target={target}
                    refresh={() => setReloadKey((k) => k + 1)}
                  />
                ))}
              <SessionSwitch
                key={selectedYear}
                years={years}
                selected={selectedYear}
                terms={selectedYearTerms.length}
                classes={selectedYearClasses.length}
                refresh={() => {
                  setEditingYearId('');
                  setReloadKey((k) => k + 1);
                }}
              />
            </>
          )}{' '}
          <div className="academic-setup-grid">
            {task === 'sessions' && (
              <>
                {' '}
                <section className="academic-panel">
                  <header>
                    <h2>Saved sessions</h2>
                  </header>
                  <details>
                    <summary>Add a session manually</summary>
                    <form
                      onSubmit={(event) =>
                        submit(event, async () => {
                          const result = await createSchoolYear({
                            name: yearName,
                            startsAt: yearStart,
                            endsAt: yearEnd,
                            status: 'planned',
                          });
                          switchYear(result.schoolYear._id);
                          setYearName('');
                          setYearStart('');
                          setYearEnd('');
                        })
                      }
                    >
                      <label>
                        Session name
                        <input
                          placeholder="2026-2027"
                          value={yearName}
                          onChange={(event) => setYearName(event.target.value)}
                          required
                        />
                      </label>
                      <div className="academic-date-fields">
                        <label>
                          Starts
                          <input
                            type="date"
                            value={yearStart}
                            onChange={(event) =>
                              setYearStart(event.target.value)
                            }
                            required
                          />
                        </label>
                        <label>
                          Ends
                          <input
                            type="date"
                            value={yearEnd}
                            onChange={(event) => setYearEnd(event.target.value)}
                            required
                          />
                        </label>
                      </div>
                      <button className="primary" disabled={busy}>
                        {busy ? 'Saving...' : 'Add school year'}
                      </button>
                    </form>
                  </details>
                  <ul className="academic-record-list">
                    {years.map((year) => (
                      <li key={year._id}>
                        {editingYearId === year._id ? (
                          <form
                            className="academic-edit-form"
                            onSubmit={(event) =>
                              submit(event, async () => {
                                await updateSchoolYear(year._id, {
                                  name: editingYearName,
                                  startsAt: editingYearStart,
                                  endsAt: editingYearEnd,
                                  status: editingYearStatus,
                                });
                                setEditingYearId('');
                              })
                            }
                          >
                            <label>
                              Session name
                              <input
                                value={editingYearName}
                                onChange={(event) =>
                                  setEditingYearName(event.target.value)
                                }
                                required
                              />
                            </label>
                            <label>
                              Starts
                              <input
                                type="date"
                                value={editingYearStart}
                                onChange={(event) =>
                                  setEditingYearStart(event.target.value)
                                }
                                required
                              />
                            </label>
                            <label>
                              Ends
                              <input
                                type="date"
                                value={editingYearEnd}
                                onChange={(event) =>
                                  setEditingYearEnd(event.target.value)
                                }
                                required
                              />
                            </label>
                            <label>
                              Status
                              <select
                                value={editingYearStatus}
                                onChange={(event) =>
                                  setEditingYearStatus(
                                    event.target.value as SchoolYear['status'],
                                  )
                                }
                              >
                                <option value="planned">Planned</option>
                                <option value="active">Active</option>
                                <option value="closed">Closed</option>
                              </select>
                            </label>
                            <div className="academic-record-actions">
                              <button type="submit" disabled={busy}>
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingYearId('')}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <span>
                              <strong>{year.name}</strong>
                              <small>
                                {dateValue(year.startsAt)} –{' '}
                                {dateValue(year.endsAt)}
                              </small>
                            </span>
                            <div className="academic-record-actions">
                              <small>{year.status}</small>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingYearId(year._id);
                                  setEditingYearName(year.name);
                                  setEditingYearStart(
                                    dateInputValue(year.startsAt),
                                  );
                                  setEditingYearEnd(
                                    dateInputValue(year.endsAt),
                                  );
                                  setEditingYearStatus(year.status);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="danger"
                                disabled={busy}
                                onClick={() =>
                                  void removeRecord(() =>
                                    deleteSchoolYear(year._id),
                                  )
                                }
                              >
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
            {year && task === 'calendar' && (
              <>
                {' '}
                <section id="setup-terms" className="academic-panel">
                  <header>
                    <h2>Saved terms</h2>
                  </header>
                  <details open={hash === '#setup-terms'}>
                    <summary>Add a term manually</summary>
                    <form
                      onSubmit={(event) =>
                        submit(event, async () => {
                          if (!selectedYear)
                            throw new Error(
                              'Create or select a school year first',
                            );
                          const order =
                            ['First Term', 'Second Term', 'Third Term'].indexOf(
                              termName,
                            ) + 1;
                          await createSchoolTerm({
                            name: termName,
                            schoolYearId: selectedYear,
                            order,
                            ...(termStart ? { startsAt: termStart } : {}),
                            ...(termEnd ? { endsAt: termEnd } : {}),
                          });
                          setTermStart('');
                          setTermEnd('');
                        })
                      }
                    >
                      <label>
                        Term
                        <select
                          value={termName}
                          onChange={(event) => setTermName(event.target.value)}
                        >
                          {['First Term', 'Second Term', 'Third Term'].map(
                            (name) => (
                              <option key={name}>{name}</option>
                            ),
                          )}
                        </select>
                      </label>
                      <div className="academic-date-fields">
                        <label>
                          Starts
                          <input
                            type="date"
                            value={termStart}
                            onChange={(event) =>
                              setTermStart(event.target.value)
                            }
                          />
                        </label>
                        <label>
                          Ends
                          <input
                            type="date"
                            value={termEnd}
                            onChange={(event) => setTermEnd(event.target.value)}
                          />
                        </label>
                      </div>
                      <button
                        className="primary"
                        disabled={busy || !selectedYear}
                      >
                        {busy ? 'Saving...' : 'Add term'}
                      </button>
                    </form>
                  </details>
                  <ul className="academic-record-list">
                    {selectedYearTerms.map((term) => (
                      <li key={term._id}>
                        {editingTermId === term._id ? (
                          <form
                            className="academic-edit-form"
                            onSubmit={(event) =>
                              submit(event, async () => {
                                await updateSchoolTerm(term._id, {
                                  name: editingTermName,
                                  order: editingTermOrder,
                                  startsAt: editingTermStart || null,
                                  endsAt: editingTermEnd || null,
                                });
                                setEditingTermId('');
                              })
                            }
                          >
                            <label>
                              Term name
                              <input
                                value={editingTermName}
                                onChange={(event) =>
                                  setEditingTermName(event.target.value)
                                }
                                required
                              />
                            </label>
                            <label>
                              Order
                              <select
                                value={editingTermOrder}
                                onChange={(event) =>
                                  setEditingTermOrder(
                                    Number(event.target.value),
                                  )
                                }
                              >
                                {[1, 2, 3].map((order) => (
                                  <option key={order} value={order}>
                                    {order}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Starts
                              <input
                                type="date"
                                value={editingTermStart}
                                onChange={(event) =>
                                  setEditingTermStart(event.target.value)
                                }
                              />
                            </label>
                            <label>
                              Ends
                              <input
                                type="date"
                                value={editingTermEnd}
                                onChange={(event) =>
                                  setEditingTermEnd(event.target.value)
                                }
                              />
                            </label>
                            <div className="academic-record-actions">
                              <button type="submit" disabled={busy}>
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTermId('')}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <span>
                              <strong>{term.name}</strong>
                              <small>
                                {[
                                  dateValue(term.startsAt),
                                  dateValue(term.endsAt),
                                ]
                                  .filter(Boolean)
                                  .join(' – ') || 'Dates not set'}
                              </small>
                            </span>
                            <div className="academic-record-actions">
                              <small>TERM {term.order}</small>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTermId(term._id);
                                  setEditingTermName(term.name);
                                  setEditingTermOrder(term.order);
                                  setEditingTermStart(
                                    dateInputValue(term.startsAt),
                                  );
                                  setEditingTermEnd(
                                    dateInputValue(term.endsAt),
                                  );
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="danger"
                                disabled={busy}
                                onClick={() =>
                                  void removeRecord(() =>
                                    deleteSchoolTerm(term._id),
                                  )
                                }
                              >
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
            {year && task === 'classes' && (
              <>
                {' '}
                <section
                  id="classes"
                  className="academic-panel academic-panel-wide"
                >
                  <ClassStructure
                    key={selectedYear}
                    year={years.find((y) => y._id === selectedYear)}
                    sections={sections}
                    groups={selectedYearClasses}
                    teachers={teachers}
                    busy={busy}
                    assign={changeClassTeacher}
                    remove={(id) => removeRecord(() => deleteSchoolClass(id))}
                    reload={() => setReloadKey((k) => k + 1)}
                  />
                </section>
              </>
            )}
            {year && task === 'subjects' && (
              <>
                {' '}
                <section
                  id="subjects"
                  className="academic-panel academic-panel-wide"
                >
                  <SubjectLibrary
                    key={selectedYear}
                    library={library}
                    subjects={subjects}
                    year={years.find((y) => y._id === selectedYear)}
                    classes={selectedYearClasses}
                    refresh={() => setReloadKey((k) => k + 1)}
                  />
                  <details>
                    <summary>Add a custom subject</summary>
                    <form
                      onSubmit={(event) =>
                        submit(event, async () => {
                          const code = subjectCode.trim().toUpperCase();
                          if (!subjectName.trim() || !code)
                            throw new Error('Enter a subject name and code.');
                          if (subjects.some((s) => s.code === code))
                            throw new Error(
                              'This subject code is already in use.',
                            );
                          await createSchoolSubject(subjectName.trim(), code);
                          setSubjectName('');
                          setSubjectCode('');
                        })
                      }
                    >
                      <label>
                        Subject name
                        <input
                          required
                          value={subjectName}
                          onChange={(e) => setSubjectName(e.target.value)}
                          placeholder="Mathematics"
                        />
                      </label>
                      <label>
                        Subject code
                        <input
                          required
                          value={subjectCode}
                          onChange={(e) => setSubjectCode(e.target.value)}
                          placeholder="MTH"
                        />
                      </label>
                      {error && hash === '#subjects' && (
                        <p role="alert">{error}</p>
                      )}
                      <button className="primary" disabled={busy}>
                        Add subject
                      </button>
                    </form>
                  </details>
                  <details>
                    <summary>Saved subjects ({subjects.length})</summary>
                    <ul>
                      {subjects.map((s) => (
                        <li key={s._id}>
                          {s.name} · {s.code}
                        </li>
                      ))}
                    </ul>
                  </details>
                </section>
              </>
            )}
            {year && task === 'teaching' && (
              <>
                {' '}
                <section
                  id="teaching"
                  className="academic-panel academic-panel-wide"
                >
                  <div className="ta-heading">
                    <div>
                      <h2>Subject teachers</h2>
                      <p>
                        {teachers.length} active teachers ·{' '}
                        {selectedYearClasses.length} classes
                      </p>
                    </div>
                    {year.status !== 'closed' && (
                      <TeachingReset
                        key={selectedYear}
                        year={year}
                        busy={busy}
                        wait={setBusy}
                        reload={() => setReloadKey((k) => k + 1)}
                      />
                    )}
                  </div>
                  {!teachers.length && (
                    <p role="status">
                      No active teachers found. Ask the administrator to check
                      staff profiles, active accounts and Teacher roles.
                    </p>
                  )}
                  {year.status !== 'closed' && (
                    <AutoTeachers
                      key={
                        selectedYear +
                        sessionAssignments
                          .map((a) => a._id + a.staffId?._id)
                          .join()
                      }
                      classes={selectedYearClasses}
                      teachers={teachers}
                      subjects={subjects}
                      assignments={sessionAssignments}
                      busy={busy}
                      wait={setBusy}
                      reload={() => setReloadKey((k) => k + 1)}
                    />
                  )}
                  {year.status !== 'closed' && (
                    <details className="ta-manual" open={!!assignmentClassId}>
                      <summary>Assign a teacher manually</summary>
                      {assignmentClassId && planned.length > 0 && (
                        <p>
                          Still to assign:{' '}
                          {subjects
                            .filter(
                              (s) =>
                                planned.includes(s._id) &&
                                !sessionAssignments.some(
                                  (a) =>
                                    a.classId._id === assignmentClassId &&
                                    teachers.some(
                                      (t) => t._id === a.staffId?._id,
                                    ) &&
                                    a.subjectId?._id === s._id,
                                ),
                            )
                            .map((s) => s.name)
                            .join(', ') || 'All planned subjects covered'}
                        </p>
                      )}
                      <p className="muted">
                        Teachers can access records and assessments only for the
                        class and subject assignments listed here. Class
                        teachers retain class-register access for their assigned
                        class.
                      </p>
                      <form
                        className="academic-class-form"
                        onSubmit={(event) =>
                          submit(event, async () => {
                            if (
                              !assignmentStaffId ||
                              !assignmentClassId ||
                              !assignmentSubjectId
                            )
                              throw new Error(
                                'Select a teacher, class, and subject',
                              );
                            await createTeachingAssignment({
                              staffId: assignmentStaffId,
                              classId: assignmentClassId,
                              subjectId: assignmentSubjectId,
                            });
                          })
                        }
                      >
                        <label>
                          Teacher
                          <select
                            value={assignmentStaffId}
                            onChange={(event) =>
                              setAssignmentStaffId(event.target.value)
                            }
                            required
                          >
                            <option value="">Select a teacher</option>
                            {teachers.map((teacher) => (
                              <option key={teacher._id} value={teacher._id}>
                                {teacher.userId.firstName}{' '}
                                {teacher.userId.lastName}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Class
                          <select
                            value={assignmentClassId}
                            onChange={(event) => {
                              setAssignmentClassId(event.target.value);
                              setAssignmentSubjectId('');
                            }}
                            required
                          >
                            <option value="">Select a class</option>
                            {selectedYearClasses.map((schoolClass) => (
                              <option
                                key={schoolClass._id}
                                value={schoolClass._id}
                              >
                                {schoolClass.name} · {schoolClass.level}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Subject
                          <select
                            value={assignmentSubjectId}
                            onChange={(event) =>
                              setAssignmentSubjectId(event.target.value)
                            }
                            required
                          >
                            <option value="">Select a subject</option>
                            {[...subjects]
                              .sort(
                                (a, b) =>
                                  Number(planned.includes(b._id)) -
                                  Number(planned.includes(a._id)),
                              )
                              .map((subject) => (
                                <option key={subject._id} value={subject._id}>
                                  {subject.name} · {subject.code}
                                  {planned.includes(subject._id)
                                    ? ' · Planned'
                                    : ''}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          className="primary"
                          disabled={
                            busy ||
                            !teachers.length ||
                            !selectedYearClasses.length ||
                            !subjects.length
                          }
                        >
                          {busy ? 'Saving...' : 'Assign subject'}
                        </button>
                      </form>
                    </details>
                  )}
                  <div className="ta-saved">
                    <h3>
                      Saved assignments <span>{filtered.length}</span>
                    </h3>
                    <label>
                      Search saved assignments
                      <input
                        type="search"
                        placeholder="Teacher, ID, class or subject"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          more(20);
                        }}
                      />
                    </label>
                    {query && !filtered.length && (
                      <p>No matching assignments.</p>
                    )}
                    <ul className="ta-list">
                      {filtered.slice(0, limit).map((assignment) => (
                        <li key={assignment._id}>
                          <span className="ta-name">
                            <strong>
                              {assignment.staffId.userId.firstName}{' '}
                              {assignment.staffId.userId.lastName}
                            </strong>
                            <small>
                              {assignment.classId.name} ·{' '}
                              {assignment.subjectId.name}
                            </small>
                          </span>
                          {year.status !== 'closed' &&
                            (replacement === assignment._id ? (
                              <select
                                aria-label="Replacement teacher"
                                disabled={busy}
                                value=""
                                onChange={(e) => {
                                  const staffId = e.target.value;
                                  if (staffId === 'cancel') {
                                    replace('');
                                    return;
                                  }
                                  if (
                                    !confirm(
                                      'Transfer teaching access for this class and subject to the selected teacher?',
                                    )
                                  )
                                    return;
                                  void submit(e, async () => {
                                    await reassignTeacher(
                                      assignment._id,
                                      assignment.staffId._id,
                                      staffId,
                                    );
                                    replace('');
                                  });
                                }}
                              >
                                <option value="" disabled>
                                  Choose teacher
                                </option>
                                <option value="cancel">Cancel</option>
                                {teachers
                                  .filter(
                                    (t) => t._id !== assignment.staffId._id,
                                  )
                                  .map((t) => (
                                    <option key={t._id} value={t._id}>
                                      {t.userId.firstName} {t.userId.lastName} ·{' '}
                                      {t.employeeNumber}
                                    </option>
                                  ))}
                              </select>
                            ) : (
                              <button
                                disabled={busy}
                                onClick={() => replace(assignment._id)}
                              >
                                Reassign
                              </button>
                            ))}
                          <button
                            type="button"
                            className="danger"
                            disabled={busy || year.status === 'closed'}
                            onClick={() =>
                              void removeRecord(() =>
                                deleteTeachingAssignment(assignment._id),
                              )
                            }
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                    {filtered.length > limit && (
                      <button onClick={() => more(limit + 20)}>
                        Load more ({filtered.length - limit} remaining)
                      </button>
                    )}
                    {!sessionAssignments.length && (
                      <p className="muted">No class-subject assignments yet.</p>
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
