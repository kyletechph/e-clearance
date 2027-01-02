# E-Clearance

Paperless school clearance with eight separate portals that share one clearance record.

| Portal | Address |
|---|---|
| Student Portal | `/student/` |
| Cashier, Library | `/cashier/`, `/library/` |
| SBO, CSC, Dean | `/sbo/`, `/csc/`, `/dean/` |
| Registrar | `/registrar/` |
| MIS Admin | `/mis/` |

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
4. Do the same with `supabase/mis.sql`. It adds the MIS admin and its login, `mis`. Then run `supabase/records.sql`, which lets offices add records, and `supabase/students.sql`, which adds subjects and student requests. Last, run `supabase/security.sql`, which limits wrong password tries and too many requests. If you ran some of these files before, run only the ones you have not run. They keep your data.
5. In the project, copy `.env.example` and name the copy `.env.local`.
6. In Supabase, press **Connect** and copy the project URL and the publishable (or anon) key into `.env.local`. Never use the secret or service_role key.
7. Stop the app and run `npm run dev` again. The demo bar disappears when Supabase is connected.

Sign in with `cashier`, `library`, `sbo`, `csc`, `dean`, `registrar` or `mis`, or a student ID such as `2026-9305-1`, and the password you typed in step 2 (step 4 for `mis`).

## Put it online

GitHub Pages hosts the site for free. Do **Connect Supabase** and **Before real use** first, because anyone can open the address.

1. In this repository on GitHub, open **Settings**, then **Pages**. Under **Source**, choose **GitHub Actions**.
2. Open **Settings**, then **Secrets and variables**, then **Actions**, then the **Variables** tab. Add these two with **New repository variable**:
   - `VITE_SUPABASE_URL`: the project URL, like `https://abcdefgh.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: the publishable (or anon) key. Never the secret or service_role key.
3. Open the **Actions** tab, choose **Publish portal** and press **Run workflow**.

The site opens at `https://<your GitHub name>.github.io/e-clearance/`, and each portal has its own address after that, like `/student/`. Every push to `main` updates it.

## Student app on the home screen

Once the site is online, students open `/student/` on their phone, then **Menu** and **Add to Home Screen**. It gets its own icon and opens full screen. There is nothing to publish in an app store, and it needs internet like the website does. The name and icons are in `public/app/`.

## What MIS does

Sign in at `/mis/` to add or import students, add staff, reset passwords, disable accounts, change the clearance dates, start a new semester, post announcements, open or close clearance, grades and student requests, set the most units a student can take, and see the activity log.

A new or reset account gets a temporary password that is shown once. The person must choose their own password when they sign in.

## What offices add

Each office adds its own records from its list page: the Cashier adds fees, the Library adds borrowed books, SBO adds fines, CSC adds event attendance and the Dean adds grades. Fill in the record once, then tick one student or a whole class. Adding a record never clears or holds a student. In a new semester, only records that are still open carry over.

## Subjects and student requests

The Registrar lists the subjects of the semester at `/registrar/` under Subjects and ticks the students in each one. Students ask to add or drop a subject, petition a subject or shift program, and the Registrar approves or declines under Requests. An approved add or drop changes the student's subjects right away. After an approved shift, MIS changes the program in the student's details. None of this changes a clearance.

Until the new classes start (the date MIS sets), students see the subjects of the semester before the clearance.

## Where things are

- `supabase/setup.sql` has the tables, who can see what, and the clearance rules.
- `supabase/mis.sql` adds what MIS can read and change. MIS can never clear a student.
- `supabase/records.sql` lets each office add and remove its own records.
- `supabase/students.sql` adds subjects, requests, the permanent record and account activity.
- `supabase/security.sql` adds limits on wrong passwords and requests. Run it again if you ever run `mis.sql` again.
- `docs/DESIGN_GUIDELINES.md` has the design rules, and `src/tokens.css` has every color and size.
- `docs/SYSTEM_DESIGN.md` has who can do what, the protections and the backup steps.
- `src/data/clearanceService.ts` chooses Supabase or sample data. Screens use only this file.
- `src/data/supabaseService.ts` reads and saves in Supabase. `src/data/sampleService.ts` does the same in the browser.
- `public/app/` has the name and icons of the student home screen app.
- `src/portals/` has the Student, Office, Registrar and MIS portals. `src/entries/` starts each one.

## Before real use

- Run `supabase/security.sql`, and make and test a backup. The steps are in `docs/SYSTEM_DESIGN.md`.
- Remove the sample students and subjects and give every person their own password. The sample logins all share one.
- In Supabase, turn off new sign ups under Authentication. A stranger's account sees nothing, but there is no reason to allow it.
- Use the HTTPS address, because phone cameras need it. GitHub Pages already uses HTTPS.
- Get your school's written approval before you use its name and real student records online.
- Handle student data under your school's privacy rules (Data Privacy Act of 2012).
