export const names = ['Ada Okoro', 'Tobi Bello', 'Zainab Musa'];
export const money = (n: number) => '₦' + n.toLocaleString('en-NG');
export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const subjects = ['Maths', 'English', 'Science', 'ICT', 'Civic Ed.'];
export function timetable(offset: number) {
  return days.map((day, i) => [
    day,
    ...Array.from(
      { length: 4 },
      (_, j) => subjects[(i + j + offset) % subjects.length],
    ),
  ]);
}
export const grade = (n: number) =>
  n >= 70 ? 'A' : n >= 60 ? 'B' : n >= 50 ? 'C' : n >= 40 ? 'D' : 'F';
export const quiz = [
  { prompt: 'What is ¾ of 20?', options: ['12', '15', '18'], answer: '15' },
  {
    prompt: 'Which fraction equals 0.5?',
    options: ['½', '⅓', '¼'],
    answer: '½',
  },
];
export function sampleRecords(
  paid: number,
  exam: number,
  attendance: string[],
  offset: number,
) {
  const total = 16 + exam;
  return [
    {
      title: 'School fee invoice',
      caption: 'Ada Okoro · INV-001',
      rows: [
        ['Charge', 'Amount'],
        ['Tuition', money(100000)],
        ['Books', money(15000)],
        ['Activities', money(5000)],
        ['Total', money(120000)],
      ],
    },
    {
      title: 'Payment receipt',
      caption: 'Ada Okoro · INV-001 · Bank transfer',
      rows: [
        ['Item', 'Amount'],
        ['Invoice', money(120000)],
        ['Total received', money(paid)],
        ['Balance', money(120000 - paid)],
      ],
    },
    {
      title: 'Attendance report',
      caption: 'Morning register · Monday',
      rows: [
        ['Student', 'Status'],
        ...names.map((name, i) => [name, attendance[i]]),
        [
          'Present',
          attendance.filter((a) => a === 'Present').length +
            ' of ' +
            names.length,
        ],
      ],
    },
    {
      title: 'Report card',
      caption: 'Ada Okoro · First term assessment',
      rows: [
        ['Subject', 'Test /20', 'Exam /80', 'Total', 'Grade'],
        ['Mathematics', '16', String(exam), String(total), grade(total)],
        ['English', '15', '61', '76', 'A'],
        ['Science', '12', '55', '67', 'B'],
      ],
    },
    {
      title: 'Weekly timetable',
      caption: 'Morning lessons · 40 minutes each',
      rows: [['Day', '8:00', '8:40', '9:20', '10:00'], ...timetable(offset)],
    },
  ];
}
export type SampleRecord = ReturnType<typeof sampleRecords>[number];
export function downloadSample(record: SampleRecord) {
  const escape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const table = record.rows
    .map(
      (row, i) =>
        '<tr>' +
        row
          .map((v) =>
            i ? '<td>' + escape(v) + '</td>' : '<th>' + escape(v) + '</th>',
          )
          .join('') +
        '</tr>',
    )
    .join('');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sample · ${escape(record.title)}</title><style>body{font:16px/1.6 system-ui;color:#103e36;max-width:760px;margin:6% auto;padding:4%}header{border-top:6px solid #087259;padding-top:18px}b{color:#874311}table{border-collapse:collapse;width:100%;font-size:clamp(10px,2.5vw,16px);margin:30px 0}th,td{text-align:left;padding:1.4%;border-bottom:1px solid #aac7bc}th{background:#daf0e3}footer{margin-top:50px;border-top:2px solid #087259;padding-top:12px}</style><header>MARTHINGTON SMS &nbsp; / &nbsp; <b>SAMPLE ONLY · NO FINANCIAL VALUE</b></header><h1>${escape(record.title)}</h1><strong>Meadow School · JSS 1A · First term</strong><p>${escape(record.caption)}</p><table>${table}</table><footer>Fictional school and student data · Demonstration only</footer></html>`;
  const url = URL.createObjectURL(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Sample-' + record.title.replace(/ /g, '-') + '.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
