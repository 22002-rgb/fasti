# Fasti

Today at a glance, and the year behind it. See [BRIEF.md](BRIEF.md) for the design.

Screens on the computer: Today, Calendar and Tasks, with Goals, Repeats, the weekly Review and Settings below them. The phone has only the day and Settings. Every task is a to-do (done once), a routine (stays for next time) or a project (takes several sessions); each list has one of these types. A star puts a task first in its own list: for one day, or for a routine every day or so many days a week. Beside the day each list shows up to three starred tasks and folds the rest away until its name is pressed (`src/ui/Fold.tsx`); the icon is always that of the list's type, and pressing it ticks the task for the day. A day's repeat is set from its card in the Calendar. A task can hold others, such as stretching and breakfast in a morning routine. It goes onto the day as one block with each of them inside: stretching the block shares out the time, and moving them about inside it keeps its length. A block's day, time and length are set only by dragging. Habits take one tick a day. A repeat is a day laid out once, set on single days or by a rule such as every two weeks; the code and saved data call it a day type. Tasks are edited only in Tasks, goals only in `#goals/edit`. Anything can be added with one line, such as `gym 6pm 1h` or `essay fri`. The brief's Latin names were replaced by plain ones; the code keeps `vows` and `campaigns` for daily things and goals, because saved data uses those names.

```bash
npm install
npm run dev     # the app alone, without the server
npm test        # rules, storage and encryption
npm run e2e     # computer, phone and server browser tests
```

- `shared`: rules used by both the app and the server: time, gaps, day types, habits and stars, groups, goals, the review, reminders
- `src/data`: on-device storage, undo and sync; every change goes through `change` in `store.ts`
- `shared/parse.ts`: reads a quick-add line; its phrases are listed in `tests/parse.test.ts`
- `src/plan`: the timeline and dragging, shared by Today and the week
- `src/today`, `src/calendar`, `src/pages`: the screens; `src/cards`: what opens over them; `src/ui`: the frame, quick add and search
- `worker`: the Cloudflare server. One private database holds synced records, passkeys and devices

Sync keeps the latest change to each record. Blocks from a repeat are worked out from it, and only one-off changes to them are saved. Its rules and the evening check-in time are kept in `prefs`. A group is a task whose `parts` name others; a block keeps its own `parts` with their shares of its time, read through `withParts`. Steps from the older checklists become tasks inside theirs (`alignSteps`). Books and holidays saved before they were removed are ignored. Repeating blocks from before that still run from `cycles`, and can only be stopped.
