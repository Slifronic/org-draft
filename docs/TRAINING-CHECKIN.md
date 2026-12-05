# EBOD training and QR check-in (Dec 2026)

Branch `training-attendance`. Neither feature is live yet: the backend is not deployed and the branch is not pushed.

## What was built

**Training (officers only).** Training is a new item in the sidebar, under EBOD. It has three tabs:
- **Lessons** reads one Google Drive folder. Each subfolder is a module and each file is a lesson. A number at the start of a name sets the order (`01 Welcome`, `1.2 Budgets`, `3) Wrap-up`). The number and the file extension are dropped from the title.
- Videos and PDFs play in a wide sheet through Drive's preview player. Docs, Slides and Sheets open in Google.
- Each officer ticks the lessons they have finished. The page shows their progress and an "Up next" button.
- **Board progress** shows every officer's ticks, per module.
- **Folder** is where the folder link is pasted. It also explains the naming rules.
- Files in a sub-subfolder go into their module, under a group label. Trashed files and empty modules are skipped. Drive shortcuts open the file they point to.

**QR check-in.** There is a new tab, Attendance → **QR check-in**. An officer enters:
- the meeting (default `Meeting M/D`, so the check-ins also land on the chapter's attendance sheet tab);
- the start time;
- the late cut-off (default 10 min);
- the place: MLC, Don Bautista Room, or "Where I am", which can be saved as a place;
- the radius: 75 m for MLC and 70 m for Don Bautista by default. Picking a place sets its radius, and the slider still changes it. At 150 m, the Library (138 m from MLC) counted as in the room.

The officer then presses **Show the code**:
- The code changes every 30 s. It has a countdown bar, a full-screen mode for the projector, and a live list of who checked in that refreshes every 12 s.
- Officers can filter the list by Everyone, To review and Late, and press **Keep** or **Remove** on flagged check-ins.
- Earlier sessions stay listed for review.

**What members see.** Scanning the code opens `/#checkin?t=…`. The member taps **Check me in**, and the phone asks for its location once.
- The member is marked **Present**, or **Unexcused Late** after the cut-off. The row goes on the club's Attendance tab and syncs to the meeting's sheet tab within about a minute.
- A check-in with a rough location (accuracy over 250 m, which is what an iPhone sends with Precise Location off) is flagged, and the member is told how to turn Precise Location on.
- A check-in from outside the radius (with up to 50 m of the phone's error forgiven), or with location denied, unavailable or timed out, is **accepted and flagged** for an officer to review.
- A row that already says the member came is left alone. A marked absence is replaced by the check-in.
- A check-in an officer removed cannot be added back by scanning again.
- If the code is lost while signing in, it is saved in sessionStorage for 15 minutes, so the member comes back to the check-in after signing in.

**Demo.** `/?demo#training/lessons` uses the site's own demo clips as videos. `/?demo#attendance/checkin` shows a past meeting with flagged check-ins. Open a new session there and demo members "scan" as the list refreshes. "Open as a member (demo)" opens the member page.

## Backend actions added (apps-script/Code.gs)

| Action | Role | Read-only (batch) | What it does |
|---|---|---|---|
| `trainList` | admin | yes | Folder tree from `cfg.trainFolder`, cached under the folder's last-edited time for 30 min. `{fresh:true}` reads it again. Also returns everyone's ticks. |
| `trainMark` | admin | no | `{id, done}`. Saves this officer's tick, keyed by email (Config row `trainseen:<club>`). Does not bump the club cache. |
| `ciStart` | admin | no | `{event, start, late, place:{name,lat,lng,r}}`. Opens a session (Config row `ci:<club>`) and returns 20 tokens (10 min). Opening the same meeting again closes the earlier session. |
| `ciTokens` | admin | yes | `{id}`. The next 20 tokens while the session is open. |
| `ciList` | admin | yes | Recent sessions, plus the log of the open one (or the one asked for). |
| `ciEnd` | admin | no | Closes the session and runs one attendance sync for `Meeting M/D`. |
| `ciReview` | admin | no | `{id, who, keep}`. Keep clears the flag. Remove takes the row off Attendance, unless the row was there before the check-in. |
| `ciCheckIn` | member | no | `{t, geo, lat, lng, acc}`. Checks the HMAC token, then writes Attendance and the log (`cilog:<club>:<session>`). Books a debounced sync, like `syncOnChange`. Does not bump the club cache; `ciEnd` and `ciReview` do. |

How tokens work:
- A token is `session.window.mac`, where `mac` is the first 16 characters of an HMAC-SHA256 over `ci|club|session|window`, using `SESSION_SECRET`.
- The page shows tokens but cannot make them.
- A token is accepted from 3 windows back to 1 ahead. A photo of the code works for about 1.5 to 2 minutes, then shows "That code has expired".
- `trainFolder` and `ciPlaces` are added to `MEMBER_HIDDEN_CFG_`.

Tests: `apps-script/test/training-checkin.test.js` (18 checks), using a fake Drive and an in-memory sheet. All 15 suites pass.

## What Bryant does to ship

1. **Code.gs.** Hash the live editor model against `main` first, as usual. Then layer this branch's Code.gs diff (`git diff origin/main training-attendance -- apps-script/Code.gs`) onto the live file. Save, then go to Deploy → Manage deployments → pencil → **New version**. Roll back by picking the previous version. No new scopes should be needed: DriveApp, ScriptApp triggers and HMAC are already used. If the editor asks, run `authorize` once. Sync.gs is unchanged.
2. **Push.** Merge `training-attendance` into `main` and push. Vercel deploys the dashboard and the new `vercel.json` headers. Check `git log origin/main..HEAD` first.
3. The frontend is safe on the old backend: both screens show "needs the backend update" instead of failing.

**`vercel.json` must ship.** Production sent `Permissions-Policy: geolocation=()`, which blocks location for every page. It is now `geolocation=(self)`. `frame-src` also gained `https://drive.google.com` for the video player.

## Setup

1. **Training folder.** Make a folder in Drive, for example "EBOD Training", with one subfolder per module (`01 Welcome to EBOD`, `02 Running a meeting`, …). Put the videos and docs inside, numbered.
2. **Share the folder with the club account** (deanzacapbl) as a **Viewer**, so the site can list it.
3. **Share it with the officers too**, or set it to anyone at the college with the link. Drive's player only plays for someone signed in to Google with access to the file.
4. Paste the folder link under **Training → Folder** and press Save. Changes inside subfolders can take up to 30 minutes to show. **Read the folder again** shows them at once.
5. **Check-in place.** The MLC point comes from the building's OpenStreetMap outline. The Don Bautista Room point is a guess: the centre of the Hinson Campus Center. At the first meeting there, choose **Where I am** in the room and **Save this place**, or check both presets with "Check on a map".

## Unverified

- Nothing has run against the live backend: Drive listing, the trigger-based sync after a check-in, or real HMAC timing in Apps Script.
- Drive's preview player inside the site (needs the CSP change live). The demo plays local mp4s instead.
- Location on real phones (iOS Safari and Android Chrome) over HTTPS. The Browser pane denied location, so the "no location" path was checked live. The inside and outside paths were checked with a stubbed location and in the unit tests.
- Full screen mode (needs a real click). A real phone camera scanning the code from a projector.
- Load: every check-in is a write that waits for the script lock (about 1 to 2 s each). Forty members scanning at once queue for up to about a minute, and the page retries on "busy".
- Late is marked **Unexcused Late**, because the chapter sheet has no plain "Late". Officers excuse it through tickets or Take attendance.
