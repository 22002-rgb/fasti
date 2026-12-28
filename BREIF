# Fasti: design brief

Draft 2 · 29 December 2026 · Fasti is named after the Roman calendar

## What it is

One app for phone and computer that shows today at a glance and plans the year behind it. It has three screens: **Hodie** (today), **Annus** (the year) and **Expeditiones** (campaigns). It takes over from Res Gestae.

Five rules settle any design argument:

1. **Open it and know what to do now.** No menus between you and today.
2. **Intent, not micromanagement.** A three-hour block called “Learning” is as valid as a 15-minute one.
3. **Ink and pencil.** Fixed commitments are solid (ink). Plans you may move are dashed (pencil).
4. **A missed check-in breaks nothing.** Only a slip you confirm counts.
5. **Short on the surface, rich on opening.** Titles stay short; details sit one tap away.

## Look and names

It should feel like Notion: clean pages, open space and quiet controls. The imperial flavour comes from type, one colour and a few Latin names.

- **Colour:** off-white paper (#FAF9F7), near-black ink (#1F1D1B), stone lines (#E8E5DF) and oxblood (#6E1F24) as the one accent. Bronze (#9A7B3F) appears only on things you have earned.
- **Type:** Roman capitals for screen titles only; a plain sans for everything else.
- **Not wanted:** gradients, mountains, decorative objects and quotes.

| Latin name | What it is |
| --- | --- |
| Hodie | The day screen |
| Annus | The year screen |
| Expeditiones | Campaigns, your long goals |
| Vota | Vows, your daily habits |
| Ordo | Templates and repeating cycles |
| Census | The Sunday review |
| Res Gestae | The record of what you have done |

Buttons and instructions stay in plain English.

## Day screen: Hodie

The timeline is the screen; habits and activities sit beside it, as in your sketch.

On a computer:

```
 TUESDAY 29 DECEMBER              Hodie | Annus | Expeditiones
+--------------------------------+--------------------------+
|  6am                           |  VOTA        8  10  4  11|
|      [ Walk                 o] |  No games    o   o  o   o|
|      [ Piano                o] |  No scrolling o  o  o   o|
|      [ Work  (ink)          o] +--------------------------+
| 12pm [ Read                 o] |  Must today: Gym, Form   |
|      ----- now -------------   |  Must | Should | Culture |
|      :  open: 3h 30m        :  |  [ Meditate     15m   ]  |
|      [ Learning   (pencil)  o] |  [ Run 10k      1h    ]  |
| 11pm                           |  [ Draw         45m   ]  |
+--------------------------------+--------------------------+
```

On a phone the timeline fills the width. Habits shrink to a strip on top, and activities pull up from the bottom.

### Timeline

- Runs 6am to 11pm by default, adjustable. A day ends at 5am, so late nights count for the day before.
- Blocks snap to 15 minutes. Drag to move; drag an edge to resize.
- A “now” line shows where you are. Open time is drawn and labelled with its length.
- Tap the circle to mark a block done.
- An unfinished Must do task returns to the list. Everything else fades quietly.

### Activities

- Tabs start as Must do, Should do and Culture. You can rename, add and reorder them.
- A **routine** (piano, gym) stays in its tab after use. A **task** (submit a form) leaves once done, and may have a due date.
- Drag one onto the day, or tap open time and pick. Each has a default length.
- An **intent block** is a large block with just a label, such as “Eating with purpose”.
- **Must today** is a short list above the tabs, most urgent first, there from the morning. Tapping one places it in the earliest gap that fits. It never pops up or notifies.

### Opening a block

Tapping expands it into a card: notes, links, a checklist and a line from your past self. For piano: current songs with links, scales to memorise, and why you will be glad you sat down.

**Where I left off:** on finishing, you can save one line. It sits at the top of the card next time.

### Vows: Vota

- Add any vow and set its own check-in times. Starting set: 8am, 10am, 4pm, 11pm.
- Each time sends one notification covering every vow due, not one per vow.
- Each circle is **held**, **slipped** (asks you to confirm) or blank.
- A day counts as held if you marked it held and confirmed no slip. The count runs from your last confirmed slip; blank days never reset it.
- Your Res Gestae vows and their counts move across. Keep Res Gestae until you have checked them.

## Ordo: templates and cycles

Ordo gives your weeks a standard shape, so you only plan what differs.

- **Cycle:** a repeating pattern of one to four weeks with start and end dates. A fortnightly lecture goes in week A only, and arrives in ink.
- **Day templates:** “Uni day” or “Rest day”, applied in one tap or assigned to days of the cycle.
- **One-off changes:** editing a repeated block asks “just this one, or all from now?”
- **Which wins:** a change to one date, then a holiday, then the cycle and its templates. Holidays pause the cycle.

## Census: the Sunday review

A ten-minute block on Sunday shows the week: Musts done, vows held and hours per campaign. You then pencil the next week. Skipping it costs nothing.

## Year screen: Annus

Annus is where you plan: a calendar for dates and the list that feeds the Day tabs. We workshop its detail next.

- **Calendar:** year, month and week views. Block out holidays, mark semester ends, repeat classes or shifts.
- **Pencilling in:** tap a day, add a block. It appears on that day’s timeline when it arrives.
- **To-dos:** every item carries a tab (Must, Should, Culture) and an optional date and goal.

## Campaigns screen: Expeditiones

Campaigns get their own screen. A campaign’s deadline on the Annus calendar also opens it.

- Each campaign has a **victory** (what winning looks like), a deadline, a few milestones and a weekly target in hours.
- The band shows hours done against that target. Two weeks under it and the band is flagged as thinning.
- Keep five active at most.
- A won campaign is written into Res Gestae. One you abandon is retired without fuss.

The idea borrows from Minard’s map of Napoleon’s Russian campaign, where the line’s width shows the army’s strength. Here it shows your effort.

![Diagram: Each goal swells with effort and thins with neglect (Campaign chart · illustrative goals)](images/chart-e362e3d1c7852b4f.png)

*The text below describes the image above and may be incomplete or inexact.*

+ Campaign chart, illustrative goals only
+ Semester · Today · Holiday
+ Jan · Apr · Jul · Oct
+ Piano piece
+ Run 10k · thinning: act now
+ Reading list
+ Band width = hours put in lately. Dashed = what is left. Diamond = deadline.

Finished blocks on the Day screen feed their goal, so the chart fills itself. Tap a band to see its to-dos and pencil in the next session.

## Flaws found and fixes

| Flaw in the idea as it stands | Proposed fix |
| --- | --- |
| A plain web page can’t reliably ping you when it is closed | An installable web app with a small server that sends the notifications |
| A free database can pause after a quiet week, while you are away | The build must prevent this or choose a host that doesn’t pause |
| Phone and computer would drift apart | One account, synced; works offline and catches up later |
| Dragging on a phone fights with scrolling | Press and hold to lift, or tap open time and pick |
| Res Gestae calls vows “campaigns”, and so does the goal chart | Daily promises are Vows; long goals are Campaigns |
| “Must”, “Should” and “Culture” mix urgency with type | Tabs stay yours; items are also marked routine or task |
| Short blocks become unreadable slivers | A minimum height; details move into the card |
| Too many vows dilute each check-in | A soft limit of five |

## More ideas to consider

Tick any you want. Unticked ones stay out of the build.

- [ ] **The inscription:** Res Gestae writes itself as a plain carved-style record, such as “Learned the piece. 41 hours across 96 days.”
- [ ] **Solarium:** a thin arc above the day follows the real sunrise and sunset, so you see daylight running out.
- [ ] **The mosaic:** each day lays one tile, coloured by where your time went. A year becomes a floor mosaic; quiet days are plain stone.
- [ ] **Sealed letters:** write to yourself and have it open on a chosen date, such as the last day of semester.

Still assumed unless you say otherwise: four check-in times, and no import from another calendar.

## Build instructions for Opus

Build the Day screen first and completely. Annus and Expeditiones are outlined but need a design session with the user before they are built.

### Architecture

- A responsive installable web app (PWA) for desktop browsers and Android (Samsung).
- Local storage first, synced to a hosted database behind a sign-in.
- A scheduled server job sends web push notifications in the user’s local time zone, which changes when they travel.
- Prefer free hosting tiers. Say what they limit, including pausing, and what accounts the user must create.
- Follow “Look and names” above.

### Data

| Record | Key fields |
| --- | --- |
| Activity | title, tab, routine or task, default length, due date, campaign, notes, links, checklist, message, left-off line |
| Block | date, start, length, label, activity (optional), ink or pencil, done |
| Cycle | length in weeks, start date, end date, repeating blocks |
| Day template | name, blocks |
| Vow | name, check-in times, starting count, active |
| Check-in | vow, date, time, held, slipped or blank |
| Campaign | title, victory, deadline, milestones, weekly target |
| Event | title, start date, end date, kind |

Give Activity a `source` field so smart notes can create items later.

### Order of work

1. Timeline with blocks: add, drag, resize, mark done.
2. Activity tray, tabs, cards, Must today and left-off lines.
3. Vows and check-ins, including moving Res Gestae across.
4. Sync and sign-in.
5. Notifications.
6. Ordo: cycles and day templates.
7. Annus, Expeditiones and Census, after the design session.

Show the user each step on phone and computer before starting the next.

### Done means

- A block dragged in on the computer appears on the phone.
- A fortnightly lecture appears every second week and not in holidays.
- A notification arrives at each set time with the app closed.
- Changes made offline survive and sync.
- No two blocks overlap, and every drag can be undone.
- Nothing is pre-filled except the three tab names.

## How to start coding

1. You need a paid Claude plan (Pro or above) and a free GitHub account.
2. On GitHub, create a private repository named fasti, with a README.
3. Download this doc as Markdown and upload it to the repository as BRIEF.md.
4. Open [claude.ai/code](https://claude.ai/code), connect GitHub and give it access to that repository.
5. Choose Opus and Plan mode, then paste the message below.
6. Approve the plan, test each step on phone and computer, and merge only what works.

```
Read BRIEF.md. Plan step 1 of "Order of work" only, and show me
the plan before writing code. Also tell me which accounts I will
need across the whole build, and walk me through each one when it
is needed, assuming I have never set one up. Never ask me to paste
a password or secret key into chat.
```
