// Merge queue tracker for the Web GUI. Polls each configured repository's
// GitHub merge queue through the authenticated gh CLI, caches the latest
// snapshot, and serves it to the bundle's sidebar panel over a same-origin
// route. Third-party client plugins cannot reach Host services over a Remote
// (that surface is build-time fixed), so the panel reads this route.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { userInfo } from "node:os";

export const name = "merge-queue";
export const inject = ["webServer"];

export const ROUTE = "/dsh-merge-queue/snapshot";

const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    nameWithOwner
    mergeQueue {
      configuration { mergeMethod }
      entries(first: 30) {
        totalCount
        edges {
          node {
            state
            position
            enqueuedAt
            estimatedTimeToMerge
            pullRequest { number title url isDraft author { login } }
          }
        }
      }
    }
  }
}`;

// shortcut: the GUI app's PATH is /usr/bin:/bin:/usr/sbin:/sbin and lacks nix
// profile bins, so scan the usual gh spots; ghCommand overrides everything.
export function resolveGh(preferred) {
  const candidates = [];
  if (preferred) candidates.push(preferred);
  candidates.push("gh");
  try {
    const user = userInfo().username;
    if (user) candidates.push(`/etc/profiles/per-user/${user}/bin/gh`);
  } catch {
    // userInfo can fail in odd contexts; the remaining candidates still apply
  }
  candidates.push(
    "/run/current-system/sw/bin/gh",
    "/opt/homebrew/bin/gh",
    "/usr/local/bin/gh",
  );
  for (const candidate of candidates) {
    if (candidate.includes("/")) {
      if (existsSync(candidate)) return candidate;
    } else {
      for (const dir of (process.env.PATH ?? "").split(":")) {
        if (dir && existsSync(`${dir}/${candidate}`))
          return `${dir}/${candidate}`;
      }
    }
  }
  return preferred ?? "gh"; // no candidate resolved; let the spawn fail loudly
}

export function parseRepo(spec) {
  if (typeof spec !== "string")
    throw new Error(`repo entry must be a string: ${JSON.stringify(spec)}`);
  const path = spec
    .trim()
    .replace(/^https?:\/\/[^/]+\/?/i, "")
    .replace(/\/+$/, "");
  const parts = path.split("/").filter(Boolean);
  if (parts.length !== 2)
    throw new Error(`repo '${spec}' must look like owner/name`);
  return { spec: `${parts[0]}/${parts[1]}`, owner: parts[0], name: parts[1] };
}

// The row config reaches apply unvalidated without a Config schema; check the fields ourselves.
export function normalizeConfig(config = {}) {
  const raw = config && typeof config === "object" ? config : {};
  if (raw.repos !== undefined && !Array.isArray(raw.repos))
    throw new Error(`repos must be an array: ${JSON.stringify(raw.repos)}`);
  const repos = (raw.repos ?? []).map(parseRepo);
  const intervalSeconds = raw.intervalSeconds ?? 30;
  if (
    typeof intervalSeconds !== "number" ||
    !Number.isFinite(intervalSeconds) ||
    intervalSeconds < 10 ||
    intervalSeconds > 3600
  )
    throw new Error(
      `intervalSeconds must be a number between 10 and 3600: ${JSON.stringify(raw.intervalSeconds)}`,
    );
  const { ghCommand } = raw;
  if (ghCommand !== undefined && typeof ghCommand !== "string")
    throw new Error(`ghCommand must be a string: ${JSON.stringify(ghCommand)}`);
  return { repos, intervalSeconds, ghCommand };
}

export function shapeRepository(spec, repository) {
  if (!repository)
    return { spec, ok: false, error: "repository not found or not visible" };
  const queue = repository.mergeQueue;
  if (!queue) return { spec, ok: true, queue: null };
  const edges = queue.entries?.edges ?? [];
  return {
    spec,
    ok: true,
    queue: {
      nameWithOwner: repository.nameWithOwner ?? spec,
      mergeMethod: queue.configuration?.mergeMethod ?? null,
      totalCount: queue.entries?.totalCount ?? edges.length,
      entries: edges.map(({ node }) => ({
        state: node.state ?? "QUEUED",
        position: node.position ?? null,
        enqueuedAt: node.enqueuedAt ?? null,
        estimatedTimeToMerge: node.estimatedTimeToMerge ?? null,
        number: node.pullRequest?.number ?? null,
        title: node.pullRequest?.title ?? "",
        url: node.pullRequest?.url ?? "",
        author: node.pullRequest?.author?.login ?? "",
        isDraft: node.pullRequest?.isDraft ?? false,
      })),
    },
  };
}

function ghQuery(gh, owner, name) {
  return new Promise((resolve, reject) => {
    execFile(
      gh,
      [
        "api",
        "graphql",
        "-f",
        `query=${QUERY}`,
        "-f",
        `owner=${owner}`,
        "-f",
        `name=${name}`,
      ],
      {
        env: {
          ...process.env,
          GH_PROMPT_DISABLED: "1",
          GH_NO_UPDATE_NOTIFIER: "1",
          GH_PAGER: "",
          NO_COLOR: "1",
        },
        timeout: 20_000,
        maxBuffer: 4 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error)
          return reject(
            new Error(String(stderr || "").trim() || error.message),
          );
        try {
          const body = JSON.parse(stdout);
          if (Array.isArray(body.errors) && body.errors.length)
            throw new Error(
              body.errors.map((entry) => entry.message).join("; "),
            );
          resolve(body.data?.repository ?? null);
        } catch (parseError) {
          reject(parseError);
        }
      },
    );
  });
}

export function apply(ctx, config) {
  const settings = normalizeConfig(config);
  const gh = resolveGh(settings.ghCommand);
  let snapshot = {
    fetchedAt: null,
    repos: settings.repos.map(({ spec }) => ({
      spec,
      ok: false,
      error: "not polled yet",
    })),
  };

  async function poll() {
    // poll never rejects: every repository carries its own error into the snapshot
    const repos = await Promise.all(
      settings.repos.map(async ({ spec, owner, name: repoName }) => {
        try {
          return shapeRepository(spec, await ghQuery(gh, owner, repoName));
        } catch (error) {
          return {
            spec,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );
    snapshot = { fetchedAt: new Date().toISOString(), repos };
  }

  if (settings.repos.length)
    ctx.effect(() => {
      poll().catch(() => {});
      const timer = setInterval(() => {
        poll().catch(() => {});
      }, settings.intervalSeconds * 1000);
      return () => clearInterval(timer);
    }, "merge-queue poll");

  ctx.effect(() =>
    ctx.webServer.register({
      kind: "exact",
      path: ROUTE,
      handler: async (req, res) => {
        if (req.method === "POST") await poll();
        res.writeHead(200, {
          "content-type": "application/json",
          "cache-control": "no-store",
        });
        res.end(JSON.stringify(snapshot));
      },
    }),
  );
}
