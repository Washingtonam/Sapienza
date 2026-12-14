import { app } from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { syncDefaultRoles } from './models/Role.js';
import { autoClockOutStaffShifts } from './services/staff-auto-clock-out.js';

await connectDatabase();
await syncDefaultRoles();
const autoClockOutTimer = setInterval(() => {
  void autoClockOutStaffShifts().catch((error) => console.error('Unable to run scheduled staff clock-out:', error));
}, 60_000);
autoClockOutTimer.unref();
void autoClockOutStaffShifts().catch((error) => console.error('Unable to run scheduled staff clock-out:', error));
app.listen(env.PORT, () => console.log(`Sapienza API listening on port ${env.PORT}`));
