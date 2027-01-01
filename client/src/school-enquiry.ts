export type SchoolEnquiry = {
  school: string;
  location: string;
  levels: string[];
  size: string;
  goal: string;
  needs: string[];
  name: string;
  role: string;
  timing: string;
  note: string;
};
export function enquiryMessage(data: SchoolEnquiry) {
  return [
    'Hello Marthington! ' +
      (data.goal === 'School onboarding'
        ? 'I’d like to onboard our school on Marthington SMS.'
        : 'I’d like to arrange a Marthington SMS demo for our school.'),
    '',
    'School: ' + data.school.trim(),
    'Location: ' + data.location.trim(),
    'Sections: ' + data.levels.join(', '),
    'Students: ' + data.size,
    'Priorities: ' + (data.needs.join(', ') || 'Please guide us'),
    'Preferred start: ' + data.timing,
    'Contact: ' + data.name.trim() + ' (' + data.role.trim() + ')',
    ...(data.note.trim() ? ['', data.note.trim()] : []),
    '',
    'Please share the next steps and pricing for our school. Thank you!',
  ].join('\n');
}
