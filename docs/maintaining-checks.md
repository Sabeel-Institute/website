# Maintaining the checks on pull requests

For technical work on the preview, the visual comparison, the course check, and
the change scope: `.github/workflows/`, `scripts/visual-diff/`,
`scripts/course-check/`. How they are set up is in [deployment.md](deployment.md).

- Staff edit programs through AI agents that follow errors more reliably
  than prose, so the build checks the program conventions it can, each with an
  error that names the fix. `regularSessions` (`src/lib/schedule.ts`, from the
  program `superRefine`) finds one-session parts with the same time, label,
  format, and venue a day, a week, or two weeks apart and names the `repeat` to write;
  wider gaps are left alone (two dates five weeks apart are the second Sunday
  of two months). `ruleProblem` refuses a weekly rule without `BYDAY`, since
  without one ical.js repeats on `start`'s weekday and a wrong year passes.
  `assertProgramText` (`src/lib/content.ts`) refuses emoji (`EMOJI`: flags,
  emoji-presentation characters, and symbols with U+FE0F) in a program's data
  and body. `assertProgramDates` refuses a program that is not completed and
  whose `lastDay` is more than `ENDED_DAYS` (30) days before today in Houston,
  and a completed one whose `lastDay` is after today; it runs unless `CHECK_PROGRAM_DATES` is `false`, which `site.yml` sets for
  every build, so the date never stops a deploy or a preview. The required
  `build` check (`merge-checks.yml`) runs it, so the date does stop a merge. Flyers have no orientation check:
  the archive has square and landscape ones.
- Deploys, the Google identity pool, and every setting to change when the
  project, account, repository, branch, or domain moves are documented in
  `docs/deployment.md`. `preview.yml` runs from `main` via `workflow_run` and
  must never execute pull-request code.
- The visual comparison (`scripts/visual-diff/`, described in
  `docs/deployment.md`) screenshots only pages whose HTML differs between
  the builds (`classifyPages` in `run.mjs`). That relies on Astro naming what
  it generates under `_astro/` after a hash, so a changed asset changes the
  HTML that loads it; files outside `_astro/` (icons, sitemap) are not drawn
  on any page. If `build.assets` or the asset naming changes, or `public/`
  gains a file a page shows, update `classifyPages`. Its `main` is the
  `site` artifact of the push that built it, reused even while
  `deploy-live` runs or after it fails, and rebuilt when that push was in an
  earlier year, because the footer prints the build year; anything else
  that makes the build depend on the date must also rebuild `main` there.
  Tailwind reads class names only from `src/`
  outside `src/content/` (top of `global.css`), so content, docs, and tooling
  edits leave the stylesheet, and with it every other page's HTML, unchanged.
- Playwright takes the screenshots, both builds in one run, `CAPTURES` (4)
  at a time, each page in its own browser context; pixelmatch compares them
  exactly (threshold 0, anti-aliasing counted), after padding both to the
  larger size. Exact comparison works because capture is repeatable:
  screenshots use the Chromium build that matches the Playwright version in
  `scripts/visual-diff/package-lock.json`, not the system Chrome, which lays
  some full-page screenshots out at the wrong width when its version is far
  from Playwright's. To check repeatability, compare a build with a copy of
  itself whose HTML files each have a comment appended: every page must come
  out the same.
- `screenshot` in `run.mjs` sets reduced motion, a fixed clock, and a seeded
  `Math.random` before each page loads. `run.mjs`'s local server makes lazy
  images eager and gives sticky elements their own layer (`will-change`), so
  identical builds give identical screenshots; the live pages are unchanged.
  `settle`, run in the page, waits for the page's load event, for every
  visible image to be `complete` (`img.decode()` alone can reject before an
  image has loaded, for example when its request is replaced), and for
  fonts, each for at most 10 seconds, timed with `performance.now()` because
  the fixed clock freezes `Date.now()`. It decodes images one at a time:
  decoding every flyer on Past Programs at once, in several captures in
  parallel, can crash Chromium. If anything is still loading it returns the
  files, which `run.mjs` logs, and calls `window.stop()` (Playwright's
  screenshot otherwise waits for a font that never loads). It then finishes
  or cancels every Web Animation. A screenshot that fails, by a time limit
  or a crash, is reported as "could not capture"; when a crash closes the
  browser, the captures after it start a new one. Each step of the
  `visual-diff` job has its own time limit because a step that times out
  fails (covered by `continue-on-error`), while a job that times out is
  cancelled, which would stop the preview.
- Pages that differ or fail are captured a second time, one at a time, and
  the second result stands, when there are at most `RECHECK_MAX` (40) of
  them. On GitHub's four-core runners a capture occasionally shows an image
  not yet painted, and the tallest pages (Past Programs, the staff guide)
  can crash Chromium while others are captured beside them; the second
  capture clears both.
- Whether a page differs is decided by the exact comparison alone;
  `changes.mjs` only explains a page that does, so a weakness in it can
  leave a change unexplained but never hides a page. It runs on the lists
  `collect()` (`collect.mjs`) writes beside each screenshot, so a markup
  change it cannot read shows as an Other area, not as nothing. Pixels
  within `CLOSE` (8) per channel count as the same, and an item may have
  `STRAYS` (8) pixels, or `STRAY_SHARE` of its pixels, beyond that: Chromium
  draws a rounded corner a little differently after a shift, and a gradient
  behind a section whose height changed shifts the colour behind its text.
  A text colour change is caught from its styles, not its pixels. A box
  whose size or pixels changed around a change inside it, and a new or
  removed box around new or removed content, is left out as explained by
  it. An area's `signature` (its changes' words, file names, changed style
  names, and for what is known only by its pixels, a hash of them) groups
  the same change across pages and screens; a size change is named without
  its values, which differ between screens. Text with `clip-path:
  inset(50%)` or a zero `clip` (the skip link) counts as hidden.
- The viewports and the 20-page cap are `VIEWPORTS` and `MAX_SHOWN` in
  `run.mjs`; the report's screen switch is generated from `VIEWPORTS`. Update
  the figures in `docs/deployment.md` and `docs/guides/pull-requests.md` when changing them.
- The ruleset requires `preview.yml`'s `preview` status (from GitHub
  Actions) as well as `build` and `change scope`, so a pull request cannot
  be merged before its preview is deployed. Staff agents often cannot start
  a browser, so the preview is often the only look anyone gets before a
  merge. Keep the status's context named `preview`, posted only after a
  successful deploy: if `deploy-preview` stops posting it, no routine pull
  request can be merged (the admin can still bypass).
- The course check (`scripts/course-check/`, described in
  `docs/deployment.md`) is a job in `preview.yml`, not a workflow of its own,
  because `find-pr` and the Actions event policy already cover that file. It
  runs `main`'s scripts with no packages installed, so nothing but Node and
  this repository's code runs beside the DeepSeek key; keep it that way.
  QR codes are therefore read in `site.yml`'s `build-site` job, which installs the
  packages and holds no key, by `scripts/flyer-codes.mjs` with `zxing-wasm`
  (ZXing compiled to WebAssembly, loaded from `node_modules`, not its CDN);
  `merge-checks.yml` runs it too, as the course check takes missing codes for
  a flyer without any;
  `gather.mjs` keeps only short strings from that file, as it comes from
  pull-request code, and reads a file the pull request deletes or renames
  away as missing. Every registration QR code on a flyer must agree with
  Register. Zeffy links are never fetched (Zeffy refuses scripts). Google
  Forms are compared only by the `/forms/d/e/` id: the editor's `/forms/d/`
  id is a different one for the same form. `typedDates` reads a time only
  with AM or PM, so verse numbers (“2:255”) are not times.
  The key goes to one step through `env`, `ai.mjs` never puts DeepSeek's own
  error text in its messages, and `plain` in `check.mjs` escapes Markdown
  and HTML, and puts a word joiner after `@`, `#`, `GH`, `://`, and `www`,
  in everything a page, a file name, or the AI says before it goes in the
  comment: GitHub links an issue reference even after a backslash. The
  AI's part ends `DEADLINE` (14 minutes) into the run, because a job that
  reaches its `timeout-minutes` is cancelled before the status is set.
- `flyer.md` makes the AI write down what the flyer, the facts, and the
  write-up each say about ten named facts before it judges them. Asking only
  for a list of differences found fewer of them from run to run. When
  changing it or `picture.md`, try it on every current program several times,
  and on copies of their pages with planted mistakes: on 2026-12-17 it found
  81 of 81, and nothing on the programs whose flyer and page agree.
- `deepseek-flash` is DeepSeek's name for its latest Flash model, not a
  fixed version (DeepSeek-V4.1-Flash-1214 when the prompts were tested, on
  2026-12-17). If the course check's findings change with no change to
  its files, a new model is the likely cause; DeepSeek's change log
  (api-docs.deepseek.com/updates) lists them.
- `text.md` (proofreading) is meant to let things through: it names three
  slips, lists what never to report, and says an empty answer is usual. On
  2026-12-17 it found every planted slip and reported nothing in three
  readings of each of the 89 program pages. `proofread` keeps only slips
  quoted exactly from the page, and `checkProgram` only those the live page
  does not have.
- `alreadyLive` in `check.mjs` compares what a finding quotes with the live
  page, so someone who edits one line of a program is not held up by an
  older disagreement. A new flyer is never treated as already live.
- `scripts/program-page.mjs` reads a program's built page for both
  `npm run facts` and the course check, by its markup: `h1`, the `eyebrow`
  above it, `FactsBar`'s `dl`, and `data-highlight` on the highlight, the one
  line of a page meant to carry a typed date. A change to those needs the
  same change there.
- `scope.yml`'s `change scope` status is what holds a structural pull
  request: the ruleset requires it from GitHub Actions, and only the admin
  can bypass it. The ruleset's code-owner review (0 required approvals)
  cannot do it alone: a structural pull request opened from the admin's
  account, which is the only code owner, was mergeable without review when
  tested on 2026-10-10, and the admin's account opens pull requests too.
  The workflow judges a pull request by its changed files' paths alone,
  from `main`, against CODEOWNERS on the base branch, as GitHub does: the
  last pattern that matches a file decides, and a file with no owner is
  routine. It reads only `*`, `/folder/`, and `/file` patterns, and fails on
  any other rather than misjudge. It reports through a commit status on the
  pull request's head commit, and its own job passes either way, so a
  structural pull request does not send its author a failed-run email. A
  pull request it has not judged, such as one moved onto `main` from another
  base branch, has no status and cannot be merged until a push, or closing
  and reopening it, runs the workflow, which also runs every other check
  against `main` again. The list under
  "Routine and structural changes" in
  `docs/guides/pull-requests.md` and the comment's
  description of routine content must match CODEOWNERS.
- `scope.yml` and `preview.yml`'s `delete-preview` run on
  `pull_request_target`, which GitHub blocks in public repositories without
  an Actions event policy of their own. The repository's policy (in the
  settings table in `docs/deployment.md`) allows it for those two files
  only, and lists `workflow_run` too, which `preview.yml` also runs on. A
  blocked run ends in `startup_failure` with no jobs and cannot be re-run;
  closing and reopening the pull request starts new runs. Because an
  applicable policy exists, GitHub's default block no longer covers other
  workflow files, so a new `pull_request_target` workflow needs the same
  review as these two. The Playwright browser cache is scoped to each pull
  request's merge ref, so it speeds up a pull request's later runs, not a
  new pull request.
- `preview.yml`'s `delete-preview` job runs on `pull_request_target`, which
  GitHub runs from `main` with `ref` set to `refs/heads/main`, so the identity
  pool's condition accepts it. It checks out only `main`'s Firebase settings
  and must never check out or run pull-request code. `deploy-preview` sets its
  channel's `retainedReleaseCount` to 1 through the Hosting API, with the
  access token the auth step mints.
- `preview.yml` treats the `visual-diff` artifact as untrusted: it publishes
  only static files, drops the report if it is over 50 MB, and reads nothing
  from it except the five whole-number counts in `summary.json`, which must
  be the file's only JSON value. Adding a count means changing the key list
  in `preview.yml` in the same pull request.
- Every run of a pull request's report is published at the same preview
  address, and Firebase lets browsers keep files for an hour unless told
  otherwise. So `publish` in `run.mjs` names each report image after a hash of
  its content, and `firebase.json` serves `/_visual-diff/**` with
  `Cache-Control: no-cache`; without them, a reopened report can show an
  earlier run's image under another page's heading.
