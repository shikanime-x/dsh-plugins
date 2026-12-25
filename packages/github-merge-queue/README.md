# Merge queue

DSH Web GUI bundle: a sidebar panel that tracks the GitHub merge queue of
configured repositories, GitHub-style. See `docs/DETAIL.md` for usage and
limits.

The host half (`index.js`) polls `gh api graphql` per repository, caches the
latest snapshot, and serves it at `/dsh-merge-queue/snapshot`. The client half
(`client.js`) registers the sidebar entry and renders the panel from that route.

Run `npm test` for the pure-logic self-check.
