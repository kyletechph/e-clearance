# E-Clearance

Paperless school clearance with seven separate portals that share one clearance record.

| Portal | Address |
|---|---|
| Student Portal | `/student/` |
| Cashier, Library | `/cashier/`, `/library/` |
| SBO, CSC, Dean | `/sbo/`, `/csc/`, `/dean/` |
| Registrar | `/registrar/` |

Order: Cashier and Library (either order), then SBO, CSC, Dean, then the Registrar checks.

## Run it

You need Node.js 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173/. Every portal has its own sign in. Without Supabase it uses sample data in your browser, and the demo password is `demo1234`.

- `npm test` checks the clearance rules.
- `npm run build` makes the website in `dist/`.
- `npm run build:demo` makes one file, `dist-demo/demo.html`, that opens with a double click.

## Connect Supabase

1. In Supabase, make a new project. Use a new one, not one that already has other data.
2. Open `supabase/setup.sql`. Near the top, replace `TYPE-A-PASSWORD-HERE` with your own password (8 or more characters).
3. In Supabase, open **SQL Editor**, paste the whole file and press **Run**. It should show 8 students and 14 logins.
4. In the project, copy `.env.example` and name the copy `.env.local`.
5. In Supabase, press **Connect** and copy the project URL and the publishable (or anon) key into `.env.local`. Never use the secret or service_role key.
6. Stop the app and run `npm run dev` again. The demo bar disappears when Supabase is connected.

Sign in with `cashier`, `library`, `sbo`, `csc`, `dean` or `registrar`, or a student ID such as `2026-9305-1`, and the password you typed in step 2.

To add a student, add a row to the `students` table, then run this in the SQL Editor. For office staff, use a username and their portal, such as `cashier`.

```sql
select private.create_login('2026-0001-1', 'their password', 'Juan Dela Cruz', 'student');
```

## Where things are

- `supabase/setup.sql` has the tables, who can see what, and the clearance rules.
- `src/data/clearanceService.ts` chooses Supabase or sample data. Screens use only this file.
- `src/data/supabaseService.ts` reads and saves in Supabase. `src/data/sampleService.ts` does the same in the browser.
- `src/portals/` has the Student, Office and Registrar portals. `src/entries/` starts each one.

## Before real use

- Remove the sample students and give every person their own password. The sample logins all share one.
- In Supabase, turn off new sign ups under Authentication. A stranger's account sees nothing, but there is no reason to allow it.
- Put the site on HTTPS, because phone cameras need it.
- Password reset is not built yet. Reset passwords from Supabase.
- Handle student data under your school's privacy rules (Data Privacy Act of 2012).
