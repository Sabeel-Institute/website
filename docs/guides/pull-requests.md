# From a change to the live site

## Working in this repository

Keep every change easy to review and merge:

1. **Work as the person you are helping, on GitHub.** Before your first
   commit in a session, run `gh api user --jq .login` and
   `git config user.email`, and ask the person whether that GitHub username
   and email are theirs. If either is someone else's, or `gh` is not signed
   in, stop: have them run `gh auth login` and sign in as themselves (and
   `gh auth logout --user <the other username>` for an account that is not
   theirs), set `git config user.name` and `git config user.email` to their
   own name and work email, and check again. Every pull request, commit, and
   merge is recorded under that account, so it must be theirs.
2. **Start from the latest `main`** and create a branch for one task.
3. **One concern per pull request.** Keep a content update separate from a
   layout change. Many changes touch the same components (`ProgramCard`,
   `CurrentPrograms`); small, focused diffs merge cleanly alongside each
   other.
4. **Change only what the task needs.** Do not reformat, reorder, or rename
   unrelated code, and do not rewrite whole files to change a few lines.
5. **Do not commit** screenshots, notes, scratch files, `dist/`,
   `node_modules/`, or `.astro/`. Put screenshots in the pull-request
   description instead. The one exception is the staff guide's pictures in
   `src/assets/course-guide/`.
6. **Leave deployment alone** (`.github/workflows/`, `firebase.json` hosting
   settings, `.firebaserc`, `scripts/visual-diff/`) unless the task is about
   deploying; see docs/deployment.md. Adding a redirect for a moved page to
   `firebase.json` is fine.
7. **Update docs with the change.** If you add a field, component, page, or
   convention, update its guide in `docs/guides/` in the same pull request. If you change what
   a program can show (a field, the program page, its card, or the
   listings), also update the staff guide and retake the pictures it shows
   (see Staff guide in [pages.md](pages.md)).
8. **Verify** (below), then open a pull request that says what changed and
   why. Within a few minutes, every pull request gets a
   comment with a preview link and a **Visual changes** line, and one that
   changes a program gets a **Course check** comment. The preview can appear
   while the `build` check fails: read that check's error and fix it before
   merging.
9. **Merging deploys the live site.** Any member of the organization can
   merge a routine pull request once its checks pass; only the repository
   admin merges a structural one (see Routine and structural changes). Merge
   only when the person you are working for asks you to, and only after the
   pull request's preview has been checked (see After you open a pull
   request).

If `main` has moved and your branch conflicts, update the branch from `main`
and resolve the conflicts, keeping other people’s changes.

## Routine and structural changes

A pull request is **routine** when it changes only content staff maintain,
the paths `.github/CODEOWNERS` leaves without an owner:

- `src/content/programs/` (programs, their flyers and images)
- `src/content/team/`
- `src/content/testimonials.yaml` and `src/content/venues.yaml`
- `src/content/gallery.yaml` and `src/content/gallery/`
- `src/assets/photos/`

Any member of the organization can merge a routine pull request once its
checks pass. Any other file makes it **structural**: pages (including the
Youth & Children series lists and the staff guide), components, layouts,
styles, the schemas,
`src/site.config.ts`, `firebase.json` (redirects included), workflows,
scripts, packages, and the docs. `.github/CODEOWNERS` makes the repository
admin the owner of those files. The Change scope workflow
(`.github/workflows/scope.yml`) gives a structural pull request the
`structural` label, a comment naming the files that make it so, and a failing
`change scope` check, so only the admin can merge it. When a request needs a
structural change, such as a new field, a layout change, a menu, contact
details, a redirect, or a new edition in a Youth & Children series, tell the
person asking, and keep it in its own pull request, apart from routine
content, so the routine part can go live without waiting.

## Before you open a pull request

1. `npm run build` ends with `0 errors`, and `npm test` passes if you
   changed anything outside `src/content/`.
2. Every changed page looks right in `npm run dev` at desktop and phone width,
   with no horizontal scrolling. If no browser will start on this computer,
   say so in the pull request's description; the person then checks the
   preview themselves before it is merged (see After you open a pull
   request).
3. Links you added work (internal links end in `/`).
4. Every date, fee, name, and link you added comes from a real source.
5. A program change has been through the Program checklist, and the pull
   request's description has the output of
   `npm run --silent facts -- <folder>`,
   pasted unchanged, for each program it changes.
6. The guide is updated if you changed a convention.

## After you open a pull request

1. Open the link after **Visual changes:** in the preview comment. The
   report starts with what changed: each change once, with the pages it is
   on, described in words (text added, removed, or edited, an image
   replaced, a style changed) and shown in pictures of that part of the page
   before and after, with the changes outlined. Content that only moved,
   because something above it changed, is not marked. Below that come
   whole-page screenshots of up to 20 changed pages, on a phone and a
   desktop screen, to compare with a slider, side by side, or with the
   changed pixels marked, and then new and removed pages. Check that each
   change is one you meant, and that every page a change is on follows from
   it (editing a person's role, for example, also changes each program page
   that shows them). If the comment says “comparison unavailable” or that
   pages could not be captured, see Troubleshooting in docs/deployment.md.
2. If a page changed that should not have, find the cause (usually a shared
   component or style) and fix it in the same pull request.
3. Open the preview link and click through the pages you changed.
4. When the pull request changes a program, read the **Course check**
   comment, which comes with the preview. Code measures new images, looks
   for dates typed in descriptions, and reads the flyer's QR code; an AI
   compares the flyer with the page, looks at the course picture, and looks
   for typing slips.
   - **Typing slips** (under Please look): misspelled or doubled words, or a
     teacher's name or title not as in the team files, in text this pull
     request adds. Ask the person before correcting them, as their words are
     copied as given.
   - **Fix before merging**: something is wrong, such as a time on the page
     that is not the flyer's. Only the admin can merge until it is
     corrected. Show the person both versions, ask which is right, and
     correct that one; never choose for them, and never reword a page only to
     satisfy the check. A wrong flyer goes back to its designer. When both
     are right, or the check is mistaken, tell the person to ask the admin.
   - **Please look**: tell the person. It does not stop the merge.
   - If it says the AI did not run, compare the flyer with the page yourself.
5. **Do not merge before the preview has been checked.** GitHub keeps the
   merge button grey until every required check has passed, `build` and
   `preview` among them. Wait for the preview comment, then:
   - If you looked at the preview and the Visual changes report yourself,
     tell the person what you checked, give them both links, and ask them to
     look too before you merge.
   - If you could not (no browser will start on this computer), say so
     plainly, give the person both links, and ask them to open each one
     (the pages they asked to change, on their phone as well) and tell you
     the pages look right. Merge only after they do.
   If no preview comment appears within 15 minutes of the last push,
   do not look for a way around it: tell the person, and see
   Troubleshooting in docs/deployment.md.
