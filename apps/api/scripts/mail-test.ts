// Checks the SMTP settings in the root .env by sending ONE real test email. Run it by hand:
//   npm run mail:test -- you@example.com
// It never prints the password. Automated tests never run this file.
import { config } from 'dotenv';
import { runMailTest } from '../src/core/mail/mail-test.js';

config({ path: '../../.env', quiet: true });
process.exitCode = await runMailTest(process.argv.slice(2), process.env, console.log);
