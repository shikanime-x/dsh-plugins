// Browser half of the merge-queue bundle: a sidebar panel entry and its page.
// The host half polls GitHub and caches snapshots; this page reads the cache
// over the bundle's own same-origin route, because third-party client plugins
// cannot reach Host services over a Remote (that surface is build-time fixed).
// The layout and design reuse the shipped Code review tab: list header with a
// refresh icon button, foldable per-repository sections, glyph + title + meta
// rows, and the empty/notice states. Classes are copied under the mq- prefix
// and keep only --dsw-*/--dsh-* theme references.
window.__ModuleLoader__.load({
  id: "@shikanime-x/dsh-github-merge-queue",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    const ROUTE = "/dsh-merge-queue/snapshot";
    const POLL_MS = 20000;

    const CSS = `
.mq-root { height: 100%; min-height: 0; display: flex; flex-direction: column; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; }
.mq-listHeader { display: flex; align-items: center; gap: 4px; padding: 14px 12px 8px 16px; }
.mq-listTitle { flex: 1; margin: 0; font-size: 15px; font-weight: 600; line-height: 22px; }
.mq-iconButton { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.mq-iconButton:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.mq-iconButton:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.mq-iconButton[aria-disabled='true'] { cursor: default; opacity: 0.5; }
.mq-refresh { display: inline-flex; }
.mq-refresh[data-turning] svg { animation: mq-spin 0.8s linear infinite; }
@keyframes mq-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .mq-refresh[data-turning] svg { animation: none; opacity: 0.5; } }
.mq-listBody { flex: 1; min-height: 0; padding: 0 8px 12px; overflow-y: auto; }
.mq-section + .mq-section { margin-top: 8px; }
.mq-sectionHeader { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; text-align: left; }
.mq-sectionHeader:hover { background: var(--dsw-alias-interactive-bg-hover); }
.mq-sectionHeader:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.mq-sectionTitle { font-weight: 600; }
.mq-sectionCount { color: var(--dsw-alias-label-tertiary); }
.mq-chevron { flex: none; color: var(--dsw-alias-label-tertiary); transition: transform 120ms ease; }
.mq-chevron[data-closed] { transform: rotate(-90deg); }
.mq-items { margin: 0; padding: 0; list-style: none; }
.mq-item { display: flex; gap: 8px; width: 100%; padding: 8px; border-radius: var(--dsw-radius-sm); }
.mq-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.mq-itemGlyph { display: inline-flex; flex: none; padding-top: 2px; }
.mq-itemText { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.mq-itemTitle { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; color: var(--dsw-alias-brand-primary); font-weight: 500; text-decoration: none; }
.mq-itemTitle:hover { text-decoration: underline; }
.mq-itemMeta { display: flex; flex-wrap: wrap; column-gap: 8px; min-width: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.mq-itemTime { margin-left: auto; white-space: nowrap; }
.mq-sectionEmpty { margin: 2px 8px 6px 26px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.mq-notice { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin: 2px 4px 8px 26px; padding: 8px 10px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-card-fill); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.mq-notice[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.mq-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 32px 16px; color: var(--dsw-alias-label-secondary); text-align: center; }
.mq-emptyTitle { margin: 0; color: var(--dsw-alias-label-primary); font-weight: 600; }
.mq-emptyHint { max-width: 420px; margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
[data-platform='darwin'] .mq-root { padding-top: min(var(--dsh-frame-top-clearance, 0px), var(--dsh-frame-leading-clearance, 0px)); }
[data-platform='darwin'] .mq-listHeader { padding-top: 11px; padding-bottom: 11px; }
`;

    // GitHub's MergeQueueEntryState vocabulary: tone token, text label, and the
    // ring-and-mark glyph shape, drawn at the weight of the review page glyphs.
    const STATES = {
      QUEUED: {
        label: "Queued",
        color: "var(--dsw-alias-label-secondary)",
        mark: h("path", {
          d: "M5.5 8H10.5",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinecap: "round",
        }),
      },
      AWAITING_CHECKS: {
        label: "Waiting for checks to pass",
        color: "var(--dsw-alias-state-warn-primary)",
        mark: h("path", {
          d: "M8 2.8A5.2 5.2 0 0 1 8 13.2Z",
          fill: "currentColor",
          stroke: "none",
        }),
      },
      MERGEABLE: {
        label: "Mergeable",
        color: "var(--dsw-alias-state-success-primary)",
        mark: h("path", {
          d: "M5.4 8.3l1.9 1.9 3.5-4",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      },
      UNMERGEABLE: {
        label: "Unmergeable",
        color: "var(--dsw-alias-state-error-primary)",
        mark: h("path", {
          d: "M5.9 5.9L10.1 10.1M10.1 5.9L5.9 10.1",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeLinecap: "square",
        }),
      },
      LOCKED: {
        label: "Locked",
        color: "var(--dsw-alias-label-secondary)",
        mark: h(
          "g",
          { stroke: "currentColor", fill: "none", strokeWidth: 1.3 },
          h("rect", { x: 5.6, y: 7.4, width: 4.8, height: 3.8, rx: 0.9 }),
          h("path", { d: "M6.7 7.4V6.2a1.3 1.3 0 0 1 2.6 0v1.2" }),
        ),
      },
    };
    const MERGE_METHODS = {
      SQUASH: "Squash",
      MERGE: "Merge",
      REBASE: "Rebase",
    };

    function statusMeta(state) {
      return (
        STATES[state] ?? {
          label: state ?? "Unknown",
          color: "var(--dsw-alias-label-secondary)",
          mark: h("path", {
            d: "M5.5 8H10.5",
            stroke: "currentColor",
            strokeWidth: 1.5,
            strokeLinecap: "round",
          }),
        }
      );
    }

    function relTime(iso) {
      if (!iso) return "";
      const then = Date.parse(iso);
      if (Number.isNaN(then)) return "";
      const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
      if (secs < 60) return `${secs}s ago`;
      const mins = Math.round(secs / 60);
      if (mins < 60) return `${mins}m ago`;
      const hours = Math.round(mins / 60);
      if (hours < 24) return `${hours}h ago`;
      return `${Math.round(hours / 24)}d ago`;
    }

    /** The queue-state ring glyph, one per state, in the review page's glyph weight. */
    function StateGlyph({ state }) {
      const meta = statusMeta(state);
      return h(
        "svg",
        {
          width: 16,
          height: 16,
          viewBox: "0 0 16 16",
          fill: "none",
          "aria-hidden": true,
          style: { color: meta.color },
          "data-mq-state": state,
        },
        h("circle", {
          cx: 8,
          cy: 8,
          r: 7.25,
          stroke: "currentColor",
          strokeWidth: 1.3,
        }),
        meta.mark,
      );
    }

    /** The refresh glyph that turns while a refresh runs. */
    function RefreshGlyph({ busy }) {
      return h(
        "span",
        { className: "mq-refresh", "data-turning": busy ? "" : undefined },
        h(
          "svg",
          {
            width: 16,
            height: 16,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 2,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": true,
          },
          h("polyline", { points: "23 4 23 10 17 10" }),
          h("path", { d: "M20.49 15a9 9 0 1 1-2.12-9.36L23 10" }),
        ),
      );
    }

    function Chevron({ open }) {
      return h(
        "svg",
        {
          width: 12,
          height: 12,
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.6,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": true,
          className: "mq-chevron",
          "data-closed": open ? undefined : "",
        },
        h("path", { d: "M4 6l4 4 4-4" }),
      );
    }

    /** One queue entry: its state glyph, its pull request as a link, and its small text. */
    function ItemRow({ entry }) {
      const meta = statusMeta(entry.state);
      const facts = [
        entry.author,
        meta.label,
        entry.isDraft ? "Draft" : null,
        entry.position != null ? `position ${entry.position}` : null,
      ].filter(Boolean);
      const time = relTime(entry.enqueuedAt);
      return h(
        "li",
        null,
        h(
          "div",
          { className: "mq-item" },
          h(
            "span",
            { className: "mq-itemGlyph" },
            h(StateGlyph, { state: entry.state }),
          ),
          h(
            "span",
            { className: "mq-itemText" },
            entry.url
              ? h(
                  "a",
                  {
                    className: "mq-itemTitle",
                    href: entry.url,
                    target: "_blank",
                    rel: "noreferrer",
                  },
                  entry.number
                    ? `#${entry.number} ${entry.title}`
                    : entry.title,
                )
              : h(
                  "span",
                  { className: "mq-itemTitle" },
                  entry.number
                    ? `#${entry.number} ${entry.title}`
                    : entry.title,
                ),
            h(
              "span",
              { className: "mq-itemMeta" },
              h("span", null, facts.join(" · ")),
              time ? h("span", { className: "mq-itemTime" }, time) : null,
            ),
          ),
        ),
      );
    }

    /** One configured repository: a foldable section of its queue, or its notice. */
    function RepoSection({ repo, waiting }) {
      const [open, setOpen] = useState(true);
      let body;
      if (waiting) {
        body = h(
          "div",
          { className: "mq-notice", role: "status" },
          "Waiting for the first poll…",
        );
      } else if (!repo.ok) {
        body = h(
          "div",
          { className: "mq-notice", role: "status", "data-tone": "error" },
          repo.error,
        );
      } else if (repo.queue === null) {
        body = h(
          "p",
          { className: "mq-sectionEmpty" },
          "The merge queue is not enabled for this repository.",
        );
      } else if (repo.queue.entries.length === 0) {
        body = h(
          "p",
          { className: "mq-sectionEmpty" },
          "The merge queue is empty.",
        );
      } else {
        body = h(
          "ul",
          { className: "mq-items" },
          repo.queue.entries.map((entry, index) =>
            h(ItemRow, { key: entry.url || `${repo.spec}-${index}`, entry }),
          ),
        );
      }
      const queue = repo.queue;
      const count =
        !waiting && repo.ok && queue !== null ? String(queue.totalCount) : null;
      return h(
        "section",
        { className: "mq-section", "data-mq-repo": repo.spec },
        h(
          "button",
          {
            type: "button",
            className: "mq-sectionHeader",
            "aria-expanded": open,
            onClick: () => setOpen(!open),
          },
          h(Chevron, { open }),
          h(
            "span",
            { className: "mq-sectionTitle" },
            queue?.nameWithOwner || repo.spec,
          ),
          queue && queue.mergeMethod
            ? h(
                "span",
                null,
                `${MERGE_METHODS[queue.mergeMethod] ?? queue.mergeMethod} merging`,
              )
            : null,
          count !== null
            ? h("span", { className: "mq-sectionCount" }, count)
            : null,
        ),
        open ? body : null,
      );
    }

    function PanelIcon({ size = 16 }) {
      return h(
        "svg",
        {
          viewBox: "0 0 36 36",
          width: size,
          height: size,
          "aria-hidden": true,
          style: { display: "block" },
        },
        h("rect", {
          x: 5,
          y: 8,
          width: 14,
          height: 4,
          rx: 2,
          fill: "currentColor",
          opacity: 0.4,
        }),
        h("rect", {
          x: 5,
          y: 16,
          width: 14,
          height: 4,
          rx: 2,
          fill: "currentColor",
          opacity: 0.65,
        }),
        h("rect", {
          x: 5,
          y: 24,
          width: 14,
          height: 4,
          rx: 2,
          fill: "currentColor",
        }),
        h("circle", {
          cx: 26.5,
          cy: 25,
          r: 6.4,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
        }),
        h("path", {
          d: "M23.7 25l2 2 3.6-4.2",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      );
    }

    function MergeQueuePanel() {
      const [snapshot, setSnapshot] = useState(null);
      const [error, setError] = useState(null);
      const [refreshing, setRefreshing] = useState(false);
      const load = useCallback(async (force) => {
        if (force) setRefreshing(true);
        try {
          const response = await fetch(ROUTE, force ? { method: "POST" } : {});
          if (!response.ok)
            throw new Error(`the host answered HTTP ${response.status}`);
          setSnapshot(await response.json());
          setError(null);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setRefreshing(false);
        }
      }, []);
      useEffect(() => {
        load(false);
        const timer = setInterval(() => {
          load(false);
        }, POLL_MS);
        return () => clearInterval(timer);
      }, [load]);

      const repos = snapshot?.repos ?? [];
      // Before the host's first poll every repository waits; the rows stay neutral, not red.
      const waiting = snapshot !== null && snapshot.fetchedAt === null;
      return h(
        "div",
        { className: "mq-root", "data-mq-panel": "" },
        h("style", { dangerouslySetInnerHTML: { __html: CSS } }),
        h(
          "div",
          { className: "mq-listHeader" },
          h("h2", { className: "mq-listTitle" }, "Merge queue"),
          h(
            "button",
            {
              type: "button",
              className: "mq-iconButton",
              "aria-label": "Refresh",
              "aria-disabled": refreshing,
              onClick: () => load(true),
            },
            h(RefreshGlyph, { busy: refreshing }),
          ),
        ),
        h(
          "div",
          { className: "mq-listBody" },
          error
            ? h(
                "div",
                {
                  className: "mq-notice",
                  role: "status",
                  "data-tone": "error",
                },
                error,
              )
            : null,
          snapshot === null && !error
            ? h(
                "div",
                { className: "mq-empty", role: "status" },
                h("p", { className: "mq-emptyTitle" }, "Loading…"),
              )
            : snapshot !== null && repos.length === 0
              ? h(
                  "div",
                  { className: "mq-empty" },
                  h(
                    "p",
                    { className: "mq-emptyTitle" },
                    "No repositories are configured",
                  ),
                  h(
                    "p",
                    { className: "mq-emptyHint" },
                    "Add repo rows to the merge-queue plugin config.",
                  ),
                )
              : repos.map((repo) =>
                  h(RepoSection, { key: repo.spec, repo, waiting }),
                ),
        ),
      );
    }

    return {
      inject: ["slots"],
      apply(ctx) {
        ctx.slots.inject("sidebar.panellist", () =>
          ctx.slots.register(
            {
              name: "sidebar.panellist",
              id: "merge-queue",
              label: "Merge queue",
              order: 41,
            },
            PanelIcon,
          ),
        );
        ctx.slots.inject("main", () =>
          ctx.slots.register({ name: "main", key: "merge-queue" }, () =>
            h(MergeQueuePanel),
          ),
        );
      },
    };
  },
});
