import { configureSchools, schools, withSchool } from './config/school.js';
import { app } from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { syncDefaultRoles } from './models/Role.js';
import { autoClockOutStaffShifts } from './services/staff-auto-clock-out.js';

await connectDatabase();
configureSchools(process.env.SMS_SCHOOLS ?? '[]');
for (const school of schools()) await withSchool(school.id, syncDefaultRoles);

function runClockOut() {
  for (const school of schools()) {
    void withSchool(school.id, () => autoClockOutStaffShifts())
      .catch(error => console.error('Staff clock-out failed', school.id, error));
  }
}
setInterval(runClockOut, 60_000).unref();
runClockOut();
app.listen(env.PORT, () => console.log(`Marthington SMS API listening on port ${env.PORT}`));
