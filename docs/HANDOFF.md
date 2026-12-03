# Handing the Org System to next year's board

The Org System is the club's website at org.deanzapbl.com. You run it from the site itself. No code is needed for anything below.

## Each year, in June or July

1. Go to **Club settings → Year**. After July 1 an officer's Home shows "Start 2027–28" (or whichever year is next), and it links here.
2. Under **Ready for the next board**, work through the checklist:
   - at least two officers;
   - the board is entered on Org chart;
   - the sign-up form is connected;
   - meetings are on the calendar;
   - competition dates are set.
3. Press **Start <next year>** and choose what to clear. Orgs, homework, notices, competition plans, client teams, member tags and the board are ticked by default. The sign-up form is not.
4. Type the year to confirm. The page downloads a full backup (JSON) first. Save that file in the club Drive.

Nothing is wiped without a copy:
- Members and their accounts stay.
- Events dated in the new year stay.
- A one-line summary of the old year goes under **Past years**.

## Officers

- **Add an officer:** go to Club settings → Year → Officers, enter their email and press Add. They become an officer the next time they open the site.
- **Remove an officer:** use the same list.
- You can't change your own access. Ask another officer to do it, so the club is never locked out.
- Keep at least two officers at all times. The page warns you when there is only one.

## This year's sheets

The attendance sheet, the SFBLC master sheet and the form response sheets change every year.

1. Paste each new sheet's link under Club settings → Year → **This year's sheets**.
2. Share each sheet with the club account (deanzacapbl).

Until a sheet is pasted, last year's copy is not read. Its strip shows "Add this year's sheet".

## Where things are edited

| What | Where on the site |
|---|---|
| Events, meetings | Calendar (officers can add and edit) |
| Board titles and names | EBOD → Org chart |
| Competition name, dates, city, events | Year checklist → "Competition dates set". The SFBLC tab appears once dates are set |
| Sign-up form questions | Club settings → Sign-up form |
| Look, join code, links | Club settings |
| Homework, Orgs, Org Cup | Orgs, Homework |

## For whoever maintains the code

- **Repository:** `org-draft`. The site is `index.html` plus `dash-app/*.js`.
  - Run `node build.mjs` to bundle it.
  - Vercel deploys `main` on every push.
  - Try changes in the demo first: `/?demo&as=officer`, or `/?demo&as=member`.
- **Backend:** the Apps Script project "Org System Backend" on the club account (`apps-script/Code.gs` and `Sync.gs`). Its data lives in the "Org System Data" sheet.
  - To ship backend changes, paste them into the editor, then go to **Deploy → Manage deployments → Edit → New version**.
  - To roll back, pick the previous version.
- **Tests:** run `for f in apps-script/test/*.test.js; do node "$f"; done`.
- **Built-in 2026–27 data:**
  - The data is `SFBLC_2026`, `SEASON` and the default board in `dash-app/core.js` and `pbl.js`, plus the linked sheet presets in `dash-app/sources.js`.
  - It applies only while the club year is 2026–27, so you don't have to delete it.
  - To add a new linked sheet, add a preset to `sources.js` with a `slot`. Officers can then paste that year's copy without a code change.
- See `SETUP.md` for first-time setup and `AUDIT-2026-12-02.md` for the most recent fixes.
