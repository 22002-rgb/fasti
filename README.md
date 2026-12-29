# Fasti

Today at a glance, and the year behind it. See [BRIEF.md](BRIEF.md) for the design.

Screens on the computer: Today, Calendar, Tasks and Goals, with Repeats, the weekly Review and Settings behind them, and Close the day in the evening. The phone has only the day, closing it, and Settings. Every task is a to-do (done once), a routine (stays for next time) or a project (takes several sessions); each list has one of these types. Tasks are edited only in Tasks, goals only in `#goals/edit`. Anything can be added with one line, such as `gym 6pm 1h` or `essay fri`. The brief's Latin names were replaced by plain ones; the code keeps `vows` and `campaigns` for habits and goals, because saved data uses those names.

```bash
npm install
npm run dev     # the app alone, without the server
npm test        # rules, storage and encryption
npm run e2e     # computer, phone and server browser tests
```

- `shared`: rules used by both the app and the server: time, gaps, repeats, vow counts, goals, the review, reminders
- `src/data`: on-device storage, undo and sync; every change goes through `change` in `store.ts`
- `shared/parse.ts`: reads a quick-add line; its phrases are listed in `tests/parse.test.ts`
- `src/plan`: the timeline and dragging, shared by Today and the week
- `src/today`, `src/calendar`, `src/pages`: the screens; `src/cards`: what opens over them; `src/ui`: the frame, quick add and search
- `worker`: the Cloudflare server. One private database holds synced records, passkeys and devices

Sync keeps the latest change to each record. Repeated blocks are worked out from their cycle, and only one-off changes to them are saved.
