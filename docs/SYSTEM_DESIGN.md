# System design

## Parts

```mermaid
flowchart LR
  S[Student] & O[5 offices] & R[Registrar] & M[MIS] --> W[Website on GitHub Pages]
  W -- HTTPS --> A[Supabase sign in]
  W -- HTTPS --> D[(Supabase database)]
  D --> F[Rules and functions]
```

The website is only the screen. The database decides everything, so a changed website still cannot clear a student.

## Clearance order

```mermaid
flowchart LR
  C[Cashier] & L[Library] --> B[SBO] --> K[CSC] --> N[Dean] --> G[Registrar checks]
```

## Security level

Tier 2 of the school's security baseline: online with many users, OWASP ASVS Level 1. It also has the activity log of Tier 3. Two-step sign in is not built. Add it for MIS and staff before the system holds more sensitive data.

## Who can do what

| | Own clearance | Any clearance | Own office step | Office records | Requests | Subjects | Accounts |
|---|---|---|---|---|---|---|---|
| Student | See | No | No | Own fees and grades | Send, cancel own | See | Own password |
| Office | No | See | Clear, hold, undo | Own office only | No | No | No |
| Registrar | No | See | No | No | Approve, decline | Change | No |
| MIS | No | See | No | No | No | No | Add, reset, disable |

Two more rules decide by the state of the record:

- An office can act only when clearance is open and the offices before it have cleared the student.
- Students see grades only when MIS has opened them.

All staff can read the basic details of every student, including email and mobile number. Ask your data privacy officer if every office needs these.

## Protections

| Risk | What stops it | Where |
|---|---|---|
| Reading or changing another person's data | Row rules on every table. No direct writes, only functions that check the role | `supabase/*.sql` |
| Injection | Functions use typed values, never joined text | `supabase/*.sql` |
| Foreign code in the page | Content Security Policy: only our own scripts, and only our own database | `vite.policy.ts` |
| Another website showing the portal in a frame | The live portal does not open in a frame | `src/shared/mount.tsx` |
| Guessing passwords | Supabase limits sign in. Five wrong tries in 15 minutes stop a password change | `supabase/security.sql` |
| Too many requests | 20 requests per student in 24 hours, 5 waiting of each kind | `supabase/security.sql`, `students.sql` |
| A shared office computer left open | Staff are signed out after 30 minutes. Sign in also ends when the tab closes | `src/shared/hooks.ts` |
| Stolen password list | Passwords are stored only as bcrypt hashes | Supabase |
| A package with a known problem | Publishing stops on a serious one | `.github/workflows/publish.yml` |
| "Who did this?" | The activity log. Only MIS reads it, and nobody can edit it in the portal | `supabase/mis.sql` |

Known limits:

- GitHub Pages cannot send security headers, so the policy is inside each page.
- Supabase lets a browser with a temporary password call the database before the new password is chosen. Give temporary passwords in person.
- The 30 minute limit works in the browser. It protects an unattended screen, not a stolen sign in.

## Backup and recovery

Targets: lose at most 24 hours of work, and be back within 4 hours.

Check which backups your Supabase plan includes at **Database**, then **Backups**. If it has none, make one yourself every school day during clearance week. You need PostgreSQL tools that are the same version as your project or newer.

1. In Supabase, press **Connect** and copy the **Session pooler** connection string.
2. Make the backup:

   ```bash
   pg_dump "YOUR-CONNECTION-STRING" -Fc -n public -n private -n auth -f clearance-backup.dump
   ```

3. Keep the file on an encrypted drive that only MIS can open. It has student data and password hashes. **Never put it in this repository, which is public.**

Once every semester, test a backup on a computer with PostgreSQL:

```bash
createdb clearance-test
```

```bash
pg_restore --no-owner --no-acl -d clearance-test clearance-backup.dump
```

Messages about missing Supabase roles and extensions are normal there. Count the rows in `students` and `clearance_steps` and compare them with the portal. Then delete the test database. Write down the date and who tested it. For a full recovery into a new Supabase project, follow Supabase's own restore guide.

## Before real use

Do the list at the end of `README.md`, run all five SQL files, and test one backup.
