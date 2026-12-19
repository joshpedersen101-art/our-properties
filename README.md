# Our Properties

A phone-first app for running our rental properties together: expenses, rent and bills, the monthly spending goal, settling up, taxes, home value, projects, and deals we're looking at. It replaces our house spreadsheet and works for more houses as we buy them.

- **Free.** GitHub Pages hosts the app; Supabase's free tier holds the data. No paid APIs. Receipt reading runs on the phone itself.
- **Private.** Every table has row-level security: only a property's owners can read or change its data. Personal taxes & investing are private to each person unless they choose to share. Receipt photos sit in a private bucket and open through short-lived links.
- **Installable.** Add it to the iPhone home screen and it opens like an app. It updates itself when we push changes.

## Using it

**Install on iPhone**
1. Open the app link in **Safari** (not Chrome).
2. Tap the **Share** button (the square with an arrow, at the bottom).
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Open it from the new home-screen icon. Sign in once and it remembers you.

**Kendall joining**
1. Josh: open **Setup → Owners** and copy the invite code.
2. Kendall: open the app link, tap **Create account**, and use Kendall's own email and password.
3. Confirm the email Supabase sends, then sign in.
4. Tap **Join with an invite code**, type the code, and pick **Kendall** from the owners list.
5. Done. Both phones see the same house, and changes show up on the other phone within seconds.

To bring in Kendall's own personal-tax figures from the sheet, Kendall opens **Personal taxes → Bring in my figures from the sheet**. They stay private to Kendall.

## Setting it up (one time)

1. **Supabase project.** At [supabase.com](https://supabase.com), create a **new** free project (separate from the Food Map one). Open **SQL Editor**, paste all of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql), and run it.
2. **Supabase sign-in links.** In **Authentication → URL Configuration**, set **Site URL** to `https://joshpedersen101-art.github.io/our-properties/` and add `http://localhost:5173/` under **Redirect URLs**.
3. **Keys to GitHub.** In Supabase **Project Settings → API**, copy the **Project URL** and the **publishable** key (it starts with `sb_publishable_`, or use the legacy `anon` key). **Never** use the `service_role` or secret key. In this GitHub repo, open **Settings → Secrets and variables → Actions** and add:
   - `VITE_SUPABASE_URL`: the Project URL
   - `VITE_SUPABASE_ANON_KEY`: the publishable key
4. **Pages.** In **Settings → Pages**, set **Source** to **GitHub Actions**. Then re-run the **Deploy to GitHub Pages** workflow from the **Actions** tab.
5. **Bring in the sheet.** In Google Sheets, open the sheet and choose **File → Download → Microsoft Excel (.xlsx)**. In the app, sign in and tap **Bring in our sheet**, then pick the file. The import runs on your phone or computer; the file is never uploaded anywhere else. Afterwards the app shows a line-by-line check against the sheet's own totals. The sheet itself is never changed.

The **Keep Supabase awake** workflow pings the project every 3 days so the free tier doesn't pause it.

## Developing

```bash
npm install
cp .env.example .env.local   # then fill in the two values
npm run dev                  # http://localhost:5173
npm test                     # calculation tests
SHEET_XLSX=path/to/sheet.xlsx npm test   # also checks every total against the real sheet
```

- `src/lib/calc.ts`: every number the app shows, figured like the spreadsheet (money is whole cents).
- `src/lib/importSheet.ts`: the one-time import plus the checks against the sheet.
- `supabase/migrations/0001_init.sql`: tables, row-level security, invite codes, storage.
- `supabase/test/rls_test.sql`: checks that strangers see nothing and partners see only what they should.

The tax summary is an organizer to bring to a tax preparer, not tax advice.
