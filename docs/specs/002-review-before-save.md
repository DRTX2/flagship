# Spec 002: Review changes before saving

- Status: done

## Problem
A save reaches live users within a second, but the editor only said "unsaved changes". A person could not see what they were about to change, and nothing set production apart from the other environments.

## Behaviour
- The save bar lists each pending change in one plain sentence ("By default, serve 70% false, 30% true instead of true").
- Saving to `production` shows that list again and asks for confirmation. Other environments save directly.
- Restore, archive and key rotation use the same dialog. Escape or Cancel changes nothing.

## Implementation notes
`apps/dashboard/src/app/changes.ts` is pure and compares the saved and edited configs by rule id. The API is unchanged: its version check still decides conflicts.

## Acceptance criteria
1. Added, changed, renamed, removed and reordered rules are told apart (`apps/dashboard/test/changes.test.ts`).
2. Cancelling a production save keeps the edits and saves nothing (`e2e`).
3. The conflict message still appears after confirming (`e2e`).
