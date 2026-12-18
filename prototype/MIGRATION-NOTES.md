# Prototype migration notes (not executed)

1. Backup first: export all `items` + `householdActivity` + pilot docs,
   current rules (saved outside repo), and Auth user list (email+UID).
   Verify restore into an isolated test project/emulator.
2. Create `admins/{ehudUid}` = `{active:true, minAuthTime:<unix seconds>}`
   via Console. Create `households/pinhas` ("משפחת פנחס") +
   `householdNames/<normalized>` claim + `members/{uid}` for the 8 existing
   users (needs email→UID mapping from Console; not yet obtained).
3. Copy legacy docs preserving IDs: `kind:list` -> `households/pinhas/lists`
   (incl. `main`), items -> `.../items` (add `createdByUid` where known,
   keep legacy email fields as history), `kind:purchase` -> `.../purchases`.
   Verify counts + spot-check history/undo-purchase.
4. Client changes (separate step, not in this prototype): resolve household
   by membership, scope queries/transactions/trash-cleanup to that household,
   remove/gate the backfill that assigns lists to Ehud, key `curList` by
   uid+household, bump service-worker cache, clear/partition local cache
   expectations on shared devices.
5. Publish new rules only after emulator tests pass; keep legacy
   `items`/`householdActivity` read-frozen as rollback until Ehud approves
   cleanup. New-household accounts are never added to legacy `isFamily()`.
6. Reset-link worker: deploy only after Ehud approves a free Cloudflare
   account; set secrets via `wrangler secret put` (service-account JSON,
   admin allowlist, allowed origin, continue URL). Restrict the service
   account to the minimum role that can call Identity Toolkit sendOobCode;
   rotate if leaked. Enable Cloudflare rate-limiting in addition to the
   in-worker limit. Links are one-time credentials: never log them.
