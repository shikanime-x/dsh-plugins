# Agent conventions

- DSH plugin facts come from the installed version, not memory: load the
  `dsh-doc` skill before authoring, reviewing, or debugging bundles. Confirm
  Service methods and Events through `cordis_inspect`.
- Bundles stay dependency-free unless a dependency is unavoidable; configuration
  is validated inline in `apply` when no `Config` schema is declared.
- Tool names follow the fleet dialect already owned elsewhere (e.g. Hermes'
  `a2a_*` verbs); do not invent parallel vocabularies for the same concern.
- Monorepo: each package under `packages/` is one DSH bundle. `node test.mjs`
  inside a package runs its self-checks; `npm test` at the root runs them all.
  Run them before pushing. Node 20+.
- Repo renamed from `dsh-a2a` to `dsh-plugins` on 2026-12-24; old GitHub URLs
  redirect.
- Commits: plain-English imperative title, `Signed-off-by`, Automata co-author
  per org convention; land via PR, never direct to main.
