# Merge queue

A sidebar panel that tracks the GitHub merge queue of your repositories the way
GitHub presents it: every configured repository shows its queue entries with
state, position, and pull request links.

## Usage

- The panel appears as **Merge queue** in the sidebar. It loads when opened,
  refreshes itself every 20 seconds, and the Refresh button forces an immediate
  poll of GitHub.
- Repositories are configured in the plugin config (`cordis.patch.yml`, row
  `merge-queue`):

```yaml
- id: merge-queue
  name: '@shikanime-x/dsh-github-merge-queue'
  config:
    repos:
      - shikanime-labs/skills
      - shikanime-labs/manifests
    intervalSeconds: 30
```

`repos` accepts `owner/name` or full GitHub URLs. `intervalSeconds` (10–3600,
default 30) is how often the host polls GitHub. `ghCommand` overrides the GitHub
CLI path when `gh` is not resolvable from the host.

## How it works

The host half polls each repository's merge queue through the authenticated
`gh api graphql` and caches the latest snapshot; the panel reads that cache over
the bundle's own same-origin route. Entry states follow GitHub's vocabulary:
Queued, Waiting for checks to pass, Mergeable, Unmergeable, Locked. The panel
reuses the shipped Code review tab's layout and design: list header with a
refresh icon button, foldable per-repository sections, glyph + title + meta
rows, and the same empty and notice states, styled with host theme tokens.

## Limits

- Read-only: the panel tracks the queue; enqueueing, jumping, or merging stays
  on GitHub.
- Repositories without the merge queue enabled show a notice instead of entries.
- The panel needs the Web GUI's HTTP origin; it does not load on a `file://`
  surface.
