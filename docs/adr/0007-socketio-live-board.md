# ADR-0007: Socket.IO for the live task board

- Status: Accepted
- Date: 2026-12-01

## Context
US-11.1 asks that a task moved on a proker's board appear for everyone viewing that board without a reload.
The access token lives in memory on the client (CLAUDE.md rule 7), so whatever transport we pick must
authenticate without cookies or headers the browser adds on its own.

## Decision
A Socket.IO gateway (`@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`; `socket.io-client` in the
web) on namespace `/board`. The access token is sent in the handshake (`auth.token`) and verified with the same
secret as REST; `join {prokerId}` is checked with `proker:view` through `PolicyService`. The task service emits
`task.changed` and the gateway broadcasts it to room `proker:<id>`. The socket carries only "something changed";
the board refetches over REST, so data and permissions stay in one place.

## Alternatives considered
- Server-Sent Events (`@Sse`, no new dependency) — one-way is enough, but `EventSource` cannot send an
  Authorization header, so it would need a separate short-lived ticket endpoint.
- Polling with TanStack Query `refetchInterval` — simplest, but not real time and costs a request every few seconds
  per open board.

## Consequences
Four new dependencies (chosen by the user). The Vite dev proxy forwards `/socket.io` with `ws: true`. The global
HTTP JWT guard cannot read a socket, so the gateway is `@Public()` and authenticates in `handleConnection`. With
several API processes a Socket.IO adapter (e.g. Redis) would be needed; the app runs as one process.
