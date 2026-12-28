# Fasti

Today at a glance, and the year behind it. See [BRIEF.md](BRIEF.md) for the design.

The whole skeleton is in place: Hodie, Vota, Ordo, Annus, Expeditiones, Census, sync, sign-in and check-in notifications. Annus and Expeditiones are first versions, waiting for their design session.

```bash
npm install
npm run dev     # the app alone, without the server
npm test        # rules, storage and encryption
npm run e2e     # computer, phone and server browser tests
```

- `shared`: rules used by both the app and the server: time, gaps, repeats, vow counts, reminders
- `src/data`: on-device storage, undo and sync; every change goes through `change` in `store.ts`
- `src/hodie`, `src/pages`: the screens
- `worker`: the Cloudflare server. One private database holds synced records, passkeys and devices

Sync keeps the latest change to each record. Repeated blocks are worked out from their cycle, and only one-off changes to them are saved.
