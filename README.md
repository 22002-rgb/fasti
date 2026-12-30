# Fasti

Today at a glance, and the year behind it. See [BRIEF.md](BRIEF.md) for the design.

Screens on the computer: Today, Calendar, Tasks and Reading, with Goals, Day types, the weekly Review and Settings below them. The phone has only the day and Settings. Every task is a to-do (done once), a routine (stays for next time) or a project (takes several sessions); each list has one of these types. A star puts a task first in its own list: for one day, or for a routine every day or so many days a week. A goal behind its weekly hours puts its next task first by itself. Place gives everything starred an open time in one press. Habits take one tick a day. A day with every habit and starred task done is won, and Review keeps the year of them. Books are measured in time, not pages: a block or a tick adds to the time read, and a finish date gives each day its share. A day type is a plan for a kind of day, set on single days or by a rule such as every two weeks. Tasks are edited only in Tasks, goals only in `#goals/edit`. Anything can be added with one line, such as `gym 6pm 1h` or `essay fri`. The brief's Latin names were replaced by plain ones; the code keeps `vows` and `campaigns` for daily things and goals, because saved data uses those names.

```bash
npm install
npm run dev     # the app alone, without the server
npm test        # rules, storage and encryption
npm run e2e     # computer, phone and server browser tests
```

- `shared`: rules used by both the app and the server: time, gaps, day types, habits and stars, books, goals, the review, reminders
- `src/data`: on-device storage, undo and sync; every change goes through `change` in `store.ts`
- `shared/parse.ts`: reads a quick-add line; its phrases are listed in `tests/parse.test.ts`
- `src/plan`: the timeline and dragging, shared by Today and the week
- `src/today`, `src/calendar`, `src/pages`: the screens; `src/cards`: what opens over them; `src/ui`: the frame, quick add and search
- `worker`: the Cloudflare server. One private database holds synced records, passkeys and devices

Sync keeps the latest change to each record. Blocks from a day type are worked out from it, and only one-off changes to them are saved. Day type rules, books and the evening check-in time are kept in `prefs`. A block for a book names it by its `prefs` id. Books saved in pages are read as time, at forty pages an hour. Holidays saved before they were removed are ignored. Repeating blocks made before day types still run from `cycles`, and can only be stopped.
