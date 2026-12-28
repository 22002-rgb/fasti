# Fasti

Today at a glance, and the year behind it. See [BRIEF.md](BRIEF.md) for the design.

Built so far: step 1, the Hodie timeline. Blocks are stored on each device until sync arrives in step 4.

```bash
npm install
npm run dev     # run locally
npm test        # rules and storage
npm run e2e     # computer and phone browser tests
```

- `src/domain`: the rules for time, gaps and resizing
- `src/data`: on-device storage and undo; every block change goes through `blocks.ts`
- `src/hodie`: the day screen
