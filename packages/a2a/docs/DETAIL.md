# A2A gateway

Bridges DSH sessions to remote agents over the A2A v1.0 JSON-RPC protocol, using
the same message shapes as the Hermes fleet agents. Ships with one configured
peer, `automata` (`https://a2a.automata.i.shikanime.studio`); add more through
the plugin row.

## Tools

- `a2a_call` — send one message to a peer and return its reply, task state, and
  thread `context_id`. Pass `context_id` on follow-up calls to keep one
  conversation. `TASK_STATE_INPUT_REQUIRED` replies want another `a2a_call` on
  the same context. Non-final tasks are polled briefly (`GetTask`).
- `a2a_list` — the configured peers, with the default marked.
- `a2a_discover` — a peer's agent card: identity, capabilities, skills
  (toolsets).

## Configuration

Patch the plugin row (survives upgrades):

```yaml
- override:
    - id: a2a
      config:
        defaultPeer: automata
        envFile: /Users/you/.hermes/.env
        pollIntervalMs: 2000
        pollAttempts: 40
        peers:
          - name: automata
            url: https://a2a.automata.i.shikanime.studio
          - name: ishtar
            url: http://ishtar.taila659a.ts.net:9900
```

Per-peer fields: `name`, `url`, optional `path` (JSON-RPC endpoint path on the
peer origin, default `/`), optional `token` (literal, wins over everything),
optional `tokenEnv` (environment variable name, default `A2A_OWN_TOKEN`),
optional `timeoutMs` (default 300000). The bearer token resolves per call: peer
`token` → `$tokenEnv` → the same key inside `envFile` (default
`~/.hermes/.env`), so shared fleet credentials never need to be copied into DSH
config.

## Limitations

- Outbound only: DSH can call peers; an inbound A2A server for DSH is not
  implemented.
- The JSON-RPC endpoint defaults to the peer URL origin; set `path` if a peer
  serves it elsewhere.
- Replies are text parts; files and data parts are not extracted.
