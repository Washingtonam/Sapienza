import {startPush} from './services/browser-push.js';
import {startImports} from './routes/imports.js';
import { startDirectory, refreshDirectory } from './services/directory.js';
import { schools, withSchool } from './config/school.js';
import { app } from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { syncDefaultRoles } from './models/Role.js';
import { autoClockOutStaffShifts } from './services/staff-auto-clock-out.js';

await connectDatabase();
await startDirectory();
for (const school of schools()) await withSchool(school.id, syncDefaultRoles);

async function runClockOut() {
  try {
    await refreshDirectory();
  } catch (error) {
    console.error('Directory unavailable', error);
    return;
  }
  for (const school of schools()) {
    void withSchool(school.id, () => autoClockOutStaffShifts()).catch((error) =>
      console.error('Staff clock-out failed', school.id, error),
    );
  }
}
setInterval(runClockOut, 60_000).unref();
runClockOut();
startImports();
startPush();
app.listen(env.PORT, () =>
  console.log(`Marthington SMS API listening on port ${env.PORT}`),
);
