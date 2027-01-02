import { guides, firstTasks } from './role-guides.js';
import { isSafeGeneralHelpQuestion, resolveHelpArticleWithAI } from './help-ai.js';
import { answerSchoolDataQuestion, isSchoolDataQuestion } from './help-data.js';

export type HelpArticle = {
  id: string;
  title: string;
  summary: string;
  keywords: string[];
  roles: string[];
  permissions: string[];
  prerequisites: string[];
  steps: string[];
  hrefByRole: Record<string, string>;
};

export type HelpSource = { title: string; href: string };
export type HelpChatAnswer = {
  answer: string;
  sources: HelpSource[];
  kind: 'verified' | 'data' | 'support' | 'ai-limited' | 'ai-unavailable';
  aiAssisted?: boolean;
};

const supportSource: HelpSource = { title: 'Support desk', href: '/support' };

export const unsupportedHelpAnswer = 'I can’t verify instructions for that task from the help available. Please contact the Support desk so the team can guide you.';

function supportAnswerWithAIStatus(status?: 'limited' | 'unavailable') {
  if (status === 'limited') {
    return `AI reasoning is temporarily unavailable because this deployment has reached its usage limit. ${unsupportedHelpAnswer}`;
  }
  if (status === 'unavailable') {
    return `The optional AI service is temporarily unavailable. ${unsupportedHelpAnswer}`;
  }
  return unsupportedHelpAnswer;
}

export const helpArticles: HelpArticle[] = [
  {
    id: 'admin-home', title: 'Administrator dashboard',
    summary: 'Start with Today for pending work. Reports and Tools are beside it.',
    keywords: ['dashboard', 'how do I use the dashboard', 'administrator dashboard', 'needs attention', 'dashboard tools'],
    roles: ['admin','super_admin'], permissions: ['reports:read'], prerequisites: [],
    steps: [
      'Choose Today. Under Needs attention, tap a pending item to open its workspace.',
      'Choose Reports for fee collection, trends and attendance. Tap a heading to expand it.',
      'Choose Tools for your school sign-in link, shortcuts and pinned views.'
    ],
    hrefByRole: {admin:'/admin',super_admin:'/admin'}
  },
  {
    id: 'enroll-individual-student',
    title: 'Registering a new student',
    summary: 'Register one student from the class register for a selected class and term.',
    keywords: [
      'add a student',
      'add student',
      'register a student',
      'register new student',
      'enroll a student',
      'enrol a student',
      'enroll new student',
      'new student',
      'new student registration',
      'create student account',
      'add student to class'
    ],
    roles: ['teacher', 'head_teacher', 'secretary', 'registrar', 'admin', 'super_admin'],
    permissions: ['academics:enroll'],
    prerequisites: [
      'Your account needs student-enrollment access, and a class/session and term must be available.',
      'Have an initial password ready, or use the Generate button. If you enter guardian details, the guardian email and relationship are required.'
    ],
    steps: [
      'Open Students, Student enrollment, or Student register from your portal navigation.',
      'Choose the class/session and term.',
      'Select Register new student.',
      'Enter the student’s first name, surname, initial password, and registration date. Middle name, date of birth, gender, and address are optional.',
      'Optionally add a primary parent/guardian. If you start entering guardian details, provide both the guardian email and relationship.',
      'Select Register student and wait for the confirmation. Any login credentials shown are sensitive; share them securely.'
    ],
    hrefByRole: {
      head_teacher: '/staff/students',
      teacher: '/staff/students',
      secretary: '/staff/students',
      registrar: '/registrar/students',
      admin: '/admin/students',
      super_admin: '/admin/students'
    }
  },
  {
    id: 'take-class-attendance',
    title: 'Taking attendance in the staff portal',
    summary: 'Use the staff attendance register to record a class roll call.',
    keywords: ['attendance', 'take attendance', 'class attendance', 'attendance register', 'roll call', 'mark present absent late excused'],
    roles: ['teacher', 'head_teacher'],
    permissions: ['records:read', 'records:manage'],
    prerequisites: ['Your account needs access to the staff attendance register and an assigned class.'],
    steps: [
      'Open Attendance from the staff portal navigation.',
      'Choose your class and the date.',
      'For each student, choose Present, Absent, Late, or Excused.',
      'Select Save class roll call and wait for the saved confirmation.'
    ],
    hrefByRole: { teacher: '/staff/attendance', head_teacher: '/staff/attendance' }
  },
  {
    id: 'attendance-pulse',
    title: 'Reviewing class attendance',
    summary: 'Class Attendance summarizes class roll calls for a selected date and class.',
    keywords: ['attendance pulse', 'attendance overview', 'review class attendance', 'daily attendance totals'],
    roles: ['teacher', 'head_teacher', 'admin', 'super_admin'],
    permissions: ['records:read'],
    prerequisites: ['Your account only sees the attendance scope allowed by its role and permissions.'],
    steps: [
      'Open Class Attendance from your portal navigation.',
      'Choose a date and session, then open a section, level and class arm.',
      'Review register progress and filter students by attendance status.',
      'Use the absent-student and consecutive-absence sections for follow-up within your authorized scope.'
    ],
    hrefByRole: {
      teacher: '/staff/attendance-command',
      head_teacher: '/staff/attendance-command',
      admin: '/admin/attendance',
      super_admin: '/admin/attendance'
    }
  },
  {
    id: 'import-student-roster',
    title: 'Importing a student roster',
    summary: 'Register students using the spreadsheet import in your student register.',
    keywords: ['student roster', 'student roster import', 'import students', 'upload student roster', 'upload student spreadsheet', 'student csv', 'register students from spreadsheet'],
    roles: ['teacher', 'head_teacher', 'secretary', 'registrar', 'admin', 'super_admin'],
    permissions: ['academics:enroll'],
    prerequisites: ['Choose a class and term in the student register before importing.'],
    steps: [
      'Open the student register for your role.',
      'Choose Register from spreadsheet.',
      'Download the formatted Excel template, fill in one student per row, and keep the column headers unchanged. First name and last name are required.',
      'Choose the completed .xlsx workbook or .csv file.',
      'Review the import preview, correct any rows that need attention, then select Import for the valid rows.'
    ],
    hrefByRole: {
      head_teacher: '/staff/students?action=spreadsheet',
      teacher: '/staff/students?action=spreadsheet',
      secretary: '/staff/students?action=spreadsheet',
      registrar: '/registrar/students?action=spreadsheet',
      admin: '/admin/students?action=spreadsheet',
      super_admin: '/admin/students?action=spreadsheet'
    }
  },
  {
    id: 'import-staff-roster',
    title: 'Importing a staff roster',
    summary: 'The Users & Roles page provides a staff roster import for administrators.',
    keywords: ['import staff', 'staff roster import', 'upload staff spreadsheet', 'create staff account', 'add staff member'],
    roles: ['admin', 'super_admin'],
    permissions: ['users:manage'],
    prerequisites: ['You need permission to manage user accounts.'],
    steps: [
      'Open Users & Roles and choose Import staff.',
      'Download the formatted Excel template and enter one staff member per row, using a supported role.',
      'Choose the completed .xlsx workbook or .csv file.',
      'Review the import preview and correct rows that need attention.',
      'Select Create valid accounts. Credentials for successfully created accounts are downloaded separately; share them securely.'
    ],
    hrefByRole: { admin: '/admin/users#staff-import', super_admin: '/admin/users#staff-import' }
  },
  {
    id: 'import-parent-accounts',
    title: 'Importing parent accounts',
    summary: 'Administrators can import parent accounts from Users & Roles.',
    keywords: ['import parent accounts', 'parent roster import', 'upload parent spreadsheet', 'create parent account', 'add parent account', 'create guardian accounts'],
    roles: ['admin', 'super_admin'],
    permissions: ['users:manage'],
    prerequisites: ['You need permission to manage user accounts. Create the parent account before linking it to a student.'],
    steps: [
      'Open Users & Roles and scroll to Import parent and guardian accounts.',
      'Download the formatted Excel template and fill it in.',
      'Choose the completed .xlsx workbook or .csv file.',
      'Review the import preview and resolve any invalid rows.',
      'Select Create valid accounts. Then open Guardian contacts to link parent accounts to students.'
    ],
    hrefByRole: { admin: '/admin/users#parent-import', super_admin: '/admin/users#parent-import' }
  },
  {
    id: 'link-guardian-accounts',
    title: 'Linking a parent account to a student',
    summary: 'Guardian contacts lets authorized staff maintain parent-to-student links.',
    keywords: ['link guardian', 'link parent', 'link parent to student', 'guardian contacts', 'guardian link csv', 'import family links'],
    roles: ['secretary','registrar','admin','super_admin'],
    permissions: ['guardians:manage'],
    prerequisites: ['The student and an active parent account must already exist.'],
    steps: [
      'Open Guardian contacts.',
      'To add one link, select a student and parent account, enter the relationship, optionally add a phone number or mark the primary contact, then choose Add guardian.',
      'For multiple links, choose Download guardian-link template and fill in the student admission number, guardian email, relationship, phone number, and primary-contact fields.',
      'Choose the completed CSV file and review the import preview.',
      'Select Create valid links. Existing links and invalid rows are skipped.'
    ],
    hrefByRole: {
      registrar:'/registrar/guardians#guardian-import',
      secretary: '/staff/guardians#guardian-import',
      admin: '/admin/guardians#guardian-import',
      super_admin: '/admin/guardians#guardian-import'
    }
  },
  {
    id: 'publish-assignment',
    title: 'Publishing a class assignment',
    summary: 'Teachers can publish work for an assigned class from the assignment workspace.',
    keywords: ['publish assignment', 'create assignment', 'give homework', 'assign homework', 'assign work to class'],
    roles: ['teacher', 'head_teacher'],
    permissions: ['records:read', 'records:manage'],
    prerequisites: ['Your account needs an assigned class and subject.'],
    steps: [
      'Open Assignments in the staff portal.',
      'Choose a class and subject.',
      'Enter the title, due date, and instructions.',
      'Select Publish assignment. The published work appears in students’ Assignments page.'
    ],
    hrefByRole: { teacher: '/staff/assignments', head_teacher: '/staff/assignments' }
  },
  {
    id: 'submit-assignment',
    title: 'Submitting an assignment',
    summary: 'Students can review published work and submit an answer from their Assignments page.',
    keywords: ['my assignments','view assignments','submit assignment', 'student homework', 'answer assignment', 'turn in assignment'],
    roles: ['student'],
    permissions: ['records:read', 'records:submit'],
    prerequisites: ['The assignment must be published for your class.'],
    steps: [
      'Open Assignments in the student portal.',
      'Review the assignment instructions and due date.',
      'Enter your response in the Your answer box.',
      'Select Submit assignment and wait for the submission confirmation.'
    ],
    hrefByRole: { student: '/student/assignments' }
  },
  {
    id: 'record-student-grades',
    title: 'Creating assessments and recording grades',
    summary: 'The Grades & assessments workspace lets teachers create assessments and record scores.',
    keywords: ['record grades', 'save student grade', 'create assessment', 'enter exam score', 'teacher gradebook'],
    roles: ['teacher', 'head_teacher'],
    permissions: ['records:read', 'records:manage'],
    prerequisites: ['Your account needs an assigned class, and the subject and term must be available.'],
    steps: [
      'Open Grades in the staff portal and choose a class.',
      'To add an assessment, enter its title, type, subject, term, and maximum score; choose whether it is published to students, then select Create assessment.',
      'In Record student grade, choose the assessment and student.',
      'Enter the score and any optional grade or remarks, then select Save grade.'
    ],
    hrefByRole: { teacher: '/staff/grades', head_teacher: '/staff/grades' }
  },
  {
    id: 'academic-setup',
    title: 'Setting up school years, terms, and classes',
    summary: 'Academic setup organizes school years, terms, classes, and teaching assignments.',
    keywords: ['academic setup', 'add school year', 'add academic year', 'create school year', 'create term', 'add term', 'add class', 'class setup', 'assign class subject', 'assign subject'],
    roles: ['head_teacher','registrar', 'admin', 'super_admin'],
    permissions: ['academics:manage'],
    prerequisites: ['Create or select a school year before adding its terms or classes.'],
    steps: [
      'Open Academic setup from your portal navigation.',
      'Choose the active or planned session. Use New session only when you need to create another session.',
      'Check Session & terms, Classes & arms and Subject plans.',
      'Assign class and subject teachers, then review the Weekly timetable.'
    ],
    hrefByRole: {
      head_teacher:'/academic-setup',
      registrar: '/registrar/classes',
      admin: '/admin/academics',
      super_admin: '/admin/academics'
    }
  },
  {
    id: 'publish-report-card',
    title: 'Publishing a report card',
    summary: 'Authorized staff can select a student, school year, and term to publish a report card.',
    keywords: ['publish report card', 'report cards', 'publish student results', 'class broadsheet'],
    roles: ['head_teacher', 'registrar', 'admin', 'super_admin'],
    permissions: ['records:publish'],
    prerequisites: ['The student, school year, and term must be available.'],
    steps: [
      'Open Report cards or Records from your portal navigation.',
      'Choose the student, school year, and term.',
      'Add teacher or principal comments if needed.',
      'Select Publish report card. Published class results can be previewed and downloaded as a PDF broadsheet where available.'
    ],
    hrefByRole: {
      head_teacher: '/staff/report-cards',
      registrar: '/registrar/records',
      admin: '/admin/report-cards',
      super_admin: '/admin/report-cards'
    }
  },
  {
    id: 'review-admissions',
    title: 'Reviewing admissions inquiries',
    summary: 'The admissions workspace is available to staff with admissions-management access.',
    keywords: ['admissions inquiries', 'review admissions', 'prospective students', 'admission follow up'],
    roles: ['secretary', 'admin', 'super_admin'],
    permissions: ['admissions:manage'],
    prerequisites: ['Your account needs admissions-management access.'],
    steps: [
      'Open Admissions inquiries from your portal navigation.',
      'Use the status filters or Search inquiries to find an entry.',
      'Review its submitted message and Follow-up history.',
      'Choose a Status, add a Follow-up note, and select Save update. A note is required when closing an inquiry.'
    ],
    hrefByRole: { secretary: '/staff/admissions', admin: '/admin/admissions', super_admin: '/admin/admissions' }
  },
  {
    id: 'staff-time-clock',
    title: 'Using the staff time clock',
    summary: 'Staff can record their own clock-in and clock-out from the time-clock page.',
    keywords: ['staff time clock', 'clock in', 'clock out', 'record my shift'],
    roles: ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive', 'admin', 'super_admin'],
    permissions: ['staff:clock'],
    prerequisites: ['Staff clock-in must be enabled for your school.'],
    steps: [
      'Open Time clock from your portal navigation.',
      'Follow the on-screen action to clock in when your shift begins.',
      'Use the clock-out action when your shift ends.'
    ],
    hrefByRole: {
      teacher: '/operations/time-clock',
      bursar: '/operations/time-clock',
      registrar: '/operations/time-clock',
      secretary: '/operations/time-clock',
      head_teacher: '/operations/time-clock',
      school_nurse: '/operations/time-clock',
      pta_executive: '/operations/time-clock',
      admin: '/operations/time-clock',
      super_admin: '/operations/time-clock'
    }
  },
  ...guides
];

const stopWords = new Set(['a', 'an', 'and', 'can', 'do', 'for', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'the', 'to', 'what', 'where', 'with']);
const wordAliases: Record<string, string> = {
  add: 'enroll',
  added: 'enroll',
  adding: 'enroll',
  adds: 'enroll',
  create: 'enroll',
  created: 'enroll',
  creating: 'enroll',
  creates: 'enroll',
  enrol: 'enroll',
  enrolled: 'enroll',
  enrolling: 'enroll',
  enroll: 'enroll',
  enrollment: 'enroll',
  enrolment: 'enroll',
  register: 'enroll',
  registered: 'enroll',
  registering: 'enroll',
  registers: 'enroll',
  registration: 'enroll',
  learner: 'student',
  learners: 'student',
  pupil: 'student',
  pupils: 'student',
  students: 'student'
};

function normalizeHelpWord(word: string) {
  const singular = word.endsWith('ies') && word.length > 4
    ? `${word.slice(0, -3)}y`
    : word.endsWith('sses')
      ? word.slice(0, -2)
      : word.endsWith('s') && !word.endsWith('ss')
        ? word.slice(0, -1)
        : word;
  return wordAliases[word] ?? wordAliases[singular] ?? singular;
}

function words(value: string) {
  return value.toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !stopWords.has(word))
    .map(normalizeHelpWord);
}

function isOneEditApart(first: string, second: string) {
  if (Math.abs(first.length - second.length) > 1) return false;
  let firstIndex = 0;
  let secondIndex = 0;
  let edits = 0;
  while (firstIndex < first.length && secondIndex < second.length) {
    if (first[firstIndex] === second[secondIndex]) {
      firstIndex++;
      secondIndex++;
      continue;
    }
    if (++edits > 1) return false;
    if (first.length === second.length) {
      if (first[firstIndex] === second[secondIndex + 1] && first[firstIndex + 1] === second[secondIndex]) {
        firstIndex += 2;
        secondIndex += 2;
        continue;
      }
      firstIndex++;
      secondIndex++;
    } else if (first.length > second.length) {
      firstIndex++;
    } else {
      secondIndex++;
    }
  }
  return edits + Number(firstIndex < first.length || secondIndex < second.length) <= 1;
}

function includesHelpWord(queryWords: string[], keywordWord: string) {
  return queryWords.some((queryWord) =>
    queryWord === keywordWord
    || (queryWord.length >= 5 && keywordWord.length >= 5 && isOneEditApart(queryWord, keywordWord))
  );
}

export function availableHelpArticles(roleNames: string[], permissions: string[]) {
  return helpArticles.filter((article) =>
    article.roles.some((role) => roleNames.includes(role))
    && article.permissions.every((permission) => permissions.includes(permission))
  );
}

function keywordScore(question: string, keyword: string) {
  const queryWords = words(question);
  const keywordWords = words(keyword);
  if (!keywordWords.length) return 0;
  if (keywordWords.length === 1) return includesHelpWord(queryWords, keywordWords[0]) ? 3 : 0;
  if (keywordWords.every((word) => includesHelpWord(queryWords, word))) return keywordWords.length + 3;
  return 0;
}

export function bestHelpArticle(question: string, articles: HelpArticle[], currentPage?: string) {
  const queryWords = words(question);
  if (queryWords.some((word) => word === 'transcript' || word === 'transcripts')) return undefined;

  const importIntent = /\b(?:students?|pupils?|learners?)\b/i.test(question) && /\b(?:spreadsheet|csv|excel|template|upload|import|bulk|roster)\b/i.test(question);
  const ranked = articles.map((article) => ({
    article,
    score: Math.max(0, ...article.keywords.map((keyword) => keywordScore(question, keyword)))
      + (importIntent && article.id === 'import-student-roster' ? 8 : 0)
  })).sort((first, second) => second.score - first.score);
  const best = ranked[0];
  if (!best || best.score < 3) return undefined;
  const tied = ranked.filter((candidate) => candidate.score === best.score);
  if (tied.length === 1) return best.article;
  if(tied.some(c=>c.article.id==='classes')&&tied.some(c=>c.article.id==='register'))return tied.find(c=>c.article.id==='classes')?.article;
  return tied.find((candidate) => candidate.article.title === currentPage)?.article;
}

export function helpSourceFor(article: HelpArticle, roleNames: string[]): HelpSource | undefined {
  const role = roleNames.find((name) => article.hrefByRole[name]);
  return role ? { title: article.title, href: article.hrefByRole[role] } : undefined;
}

export function accessibleHelpPage(path: string, roleNames: string[], permissions: string[]) {
  const pagePath = path.split('?')[0];
  const article = availableHelpArticles(roleNames, permissions).find((candidate) =>
    roleNames.some((role) => {
      const href = candidate.hrefByRole[role];
      return href !== undefined && href.split('?')[0].split('#')[0] === pagePath;
    })
  );
  return article?.title;
}

export async function answerHelpQuestion(input: {
  question: string;
  currentPath: string;
  roleNames: string[];
  permissions: string[];
  userId: string;
}): Promise<HelpChatAnswer> {
  const currentPage = accessibleHelpPage(input.currentPath, input.roleNames, input.permissions);
  const articles = availableHelpArticles(input.roleNames, input.permissions);
  const q=input.question.toLowerCase().replace(/[’']/g,'').trim();
  const start=/^(?:i am (?:the |a )?head(?:mistress| ?teacher)[, .]+)?(?:hello|hi|help|what can i do|what should i do|where (?:do|should) i (?:start|begin)|how do i get started|what can you do|im (?:lost|new)|i am (?:lost|new)|i dont know (?:where to start|what to do)|what is my role|what are my duties|what can i do here|how do i use this page|i need help|guide me|what do i do|what is my job)\b/.test(q);
  const blocked=/\b(?:access denied|permission denied|insufficient permissions?|necessary permissions?|(?:dont|do not) have (?:the )?(?:access|permission)|not authori[sz]ed|unable to access|cannot access|cant access|cant see|cannot see|no access|no permission)\b/.test(q);
  if((start||blocked)&&!isSchoolDataQuestion(q.replace(/^why /,''))){
    const ids=input.roleNames.flatMap(r=>firstTasks[r==='super_admin'?'admin':r]??[]);
    const focus=bestHelpArticle(q,articles,currentPage)??articles.find(a=>a.title===currentPage);
    const sources=[...new Set([focus,...ids.map(id=>articles.find(a=>a.id===id))])].flatMap(a=>a?helpSourceFor(a,input.roleNames)??[]:[]).slice(0,5);
    if(!sources.length)return {kind:'support',answer:unsupportedHelpAnswer,sources:[supportSource]};
    const opening=blocked?'Check that you signed in to the right school and office. If a class is missing, check the session and ask the head teacher or registrar to verify your assignment. For a permission error, ask the school administrator to check your role.':focus?focus.summary:'Here are useful starting points for your role. Choose a task below to open it.';
    return {kind:'verified',answer:[opening,...sources.map((s,i)=>String(i+1)+'. '+s.title+' — '+(articles.find(a=>a.title===s.title)?.steps[0]??''))].join('\n'),sources};
  }
  const dataAnswer = await answerSchoolDataQuestion({
    question: input.question,
    roleNames: input.roleNames,
    permissions: input.permissions,
    userId: input.userId
  });
  if (dataAnswer) return { answer: dataAnswer.answer, sources: [dataAnswer.source], kind: 'data' };
  if (isSchoolDataQuestion(input.question) && !/^(?:how (?:do|can) i|where (?:do|can) i) (?:find|open|view|check|see) (?:my |the )?(?:school fees|fee balance|classes|student register|grades|report cards?|timetable|assignments)\??$/.test(q)) {
    return { answer: unsupportedHelpAnswer, sources: [supportSource], kind: 'support' };
  }

  let article = bestHelpArticle(input.question, articles, currentPage);
  let aiStatus: 'disabled' | 'limited' | 'unavailable' | 'unmatched' | 'selected' = 'disabled';
  if (!article && isSafeGeneralHelpQuestion(input.question)) {
    const resolution = await resolveHelpArticleWithAI({
      question: input.question,
      currentPage,
      actorId: input.userId,
      articles: articles.map(({ id, title, summary, keywords }) => ({ id, title, summary, keywords }))
    });
    aiStatus = resolution.status;
    if (resolution.status === 'selected') {
      article = articles.find((candidate) => candidate.id === resolution.articleId);
    }
  }
  if (!article) {
    const kind = aiStatus === 'limited' ? 'ai-limited' : aiStatus === 'unavailable' ? 'ai-unavailable' : 'support';
    const aiFailure = aiStatus === 'limited' || aiStatus === 'unavailable' ? aiStatus : undefined;
    return { answer: supportAnswerWithAIStatus(aiFailure), sources: [supportSource], kind };
  }

  const source = helpSourceFor(article, input.roleNames);
  if (!source) return { answer: unsupportedHelpAnswer, sources: [supportSource], kind: 'support' };

  const opening = currentPage === article.title
    ? `You are already on ${article.title}.`
    : article.summary;
  const answer = [
    opening,
    ...article.prerequisites,
    ...article.steps.map((step, index) => `${index + 1}. ${step}`)
  ].join('\n');

  return {
    answer,
    sources: [source],
    kind: 'verified',
    ...(aiStatus === 'selected' ? { aiAssisted: true } : {})
  };
}
