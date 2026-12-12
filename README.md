# kumo-agent

kumo-agent is the coding-agent app of [Kumo](https://kumo.computer), the computer in the cloud for you,
your team and your AI agents. It runs Claude Code, Codex, OpenCode and other agents on a Kumo
computer, with sessions, worktrees, an editor, terminals, diffs and pull requests in one window,
opened in a browser at the computer's `https://6868--<handle>.<zone>` or in the Kumo Agent iPhone
app.

It is a hard fork of [Paseo](https://github.com/getpaseo/paseo) by Mohamed Boudra. It has its own
team, goals and releases: there are no merges from upstream, and changes worth having are
re-implemented here.

## How it runs under Kumo

- Each Kumo computer has kumo-agent baked into its image and runs its daemon as a systemd service,
  updated to the version Kumo names. Kumo's sign-in gate sits in front of it, so there is no
  pairing, relay or password to set up.
- The daemon serves its own web UI. The page connects back to the daemon that served it, and names
  the host by the computer's handle. Once the connection drops after the gate's hour, the page reloads
  through Kumo's sign-in on its own (`packages/app/src/kumo/gate.ts`).
- The computer gives agents Kumo's guide (`~/.kumo/computer.md`) and a `kumo-chrome` MCP server for
  its Chrome. Each agent signs in on the computer with its own command (`claude` then `/login`,
  `codex login`).

[CLAUDE.md](CLAUDE.md) has the details, including what was cut for Kumo.

## Repository map

- `packages/server`: the daemon (agent processes, WebSocket API, MCP server, built-in web UI)
- `packages/app`: the Expo client (web, iOS, Android)
- `packages/cli`: the CLI, installed as `kumo-agent`
- `packages/desktop`: the Electron desktop app
- `packages/relay`: relay transport and encryption (off under Kumo)
- `plugins/`: built-in plugins, including `kumo`

## Development

```bash
npm run dev          # all local dev services
npm run dev:server
npm run dev:app
npm run build:server
npm run typecheck
```

Releases are versioned `X.Y.Z-kumo.N` and published as GitHub Releases: see
[docs/release.md](docs/release.md).

## License

Apache-2.0, as Paseo. See [LICENSE](LICENSE).
