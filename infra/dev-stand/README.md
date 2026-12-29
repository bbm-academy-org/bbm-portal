# Dev stand — `infra/dev-stand/`

The **portable, committed contract** for bbm-portal's local development stand.
It holds the stateful services the app needs while you run the app itself on
your host with `pnpm dev`. Owner-approved scheme: see #62 (recon + decisions)
and #63.

## What this is (two layers)

| Layer              | Files                                           | In git?         | Scope             |
| ------------------ | ----------------------------------------------- | --------------- | ----------------- |
| Portable contract  | `compose.core.yml`, `.env.example`, this README | yes             | same for everyone |
| Per-machine recipe | `.env` (copied from `.env.example`)             | no (gitignored) | your machine      |

`compose.core.yml` is a plain `docker compose` project with a **fixed name**
(`bbm-portal-dev`) so its containers and named volume stay namespaced
(`bbm-portal-dev-*`) and never collide with co-hosted workloads. Everything
tunable is env-driven (`.env`), nothing is host-path-specific — so the same file
runs on a LAN box or a local Docker daemon unchanged.

**The stack is Postgres 17 + the Zitadel trio.** Postgres is the dedicated `cms`
database (decision #2); the app's `DATABASE_URL` (repo-root `.env`) points at it.
The **Zitadel trio** (`idp` + `idp-login` + `idp-proxy`) is the dev OIDC IdP for
the portal auth gate (#59, ADR-002) — see [`idp/bootstrap.md`](./idp/bootstrap.md).

### Services & ports

| Service                            | Container port | Host port (bbm-portal-dev)      | Published? |
| ---------------------------------- | -------------- | ------------------------------- | ---------- |
| `postgres`                         | 5432           | `${POSTGRES_PORT}` = **5444**   | yes        |
| `idp` (Zitadel core)               | 8080           | — (in-network `idp:8080`)       | no         |
| `idp-login` (Login V2 UI)          | 3000           | — (in-network `idp-login:3000`) | no         |
| `idp-proxy` (Caddy, issuer origin) | `${IDP_PORT}`  | `${IDP_PORT}` = **9180**        | yes        |

Only **two** host ports are published. `IDP_PORT` is **9180** because the shared
TrueNAS box already binds **9080** for the co-hosted `ds-platform` stand — the
trio is otherwise fully namespaced under project `bbm-portal-dev` and shares
nothing with it. The Zitadel trio is **DB-backed** (state in a dedicated
`zitadel` database inside this stack's Postgres) and carries no volume of its own.
No MinIO/Redis/Mailpit/SMS/Unleash — the portal needs the IdP only; media stays
on Timeweb S3.

The issuer origin is `http://${IDP_EXTERNAL_DOMAIN}:${IDP_PORT}`
(`http://truenas.local:9180` on the reference recipe). The OIDC **redirect URIs**
are the app's own callbacks on the dev machine — **not** the Zitadel host — and
cover the whole `pnpm dev:ports` range (3000–3009 × `localhost`/`127.0.0.1` ×
both callback paths); see [`idp/bootstrap.md`](./idp/bootstrap.md) §6.

## Where it runs (owner's scheme)

- **App** — the owner's Windows machine, `pnpm dev` → `http://localhost:3000`.
  Source code stays on local NVMe; it is never copied to the box.
- **Stateful services** — a **separate** compose stack `bbm-portal-dev` on the
  LAN TrueNAS box (its own project/ports — the `ds-platform` dev containers are
  **not** shared).

## Delivery — thin `pnpm dev:*` launcher

The trio's arrival brings the owner-approved thin launcher (`tools/dev/run.mjs`,
backing `pnpm dev:*`). It reads your **per-machine** `.env.local`, picks a
transport, syncs the contract, and drives `docker compose`:

```bash
pnpm dev:up        # sync infra/dev-stand/ to the box + docker compose up -d (detached)
pnpm dev:status    # docker compose ps
pnpm dev:logs idp  # follow logs (all, or one service)
pnpm dev:restart idp-login
pnpm dev:down      # stop (volumes preserved)
pnpm dev:config    # validate compose + assert required secrets resolve (no up)
```

The SSH recipe (`DEV_SSH_HOST=truenas`, `DEV_DOCKER_SUDO=1`) tars
`infra/dev-stand/` to a **staging dir** on the box and swaps it in atomically
(`DEV_REMOTE_DIR`, default `~/bbm-portal-dev-stand`), then ships your `.env.local`
verbatim as the compose `.env`. A host-only recipe (`DEV_SSH_HOST` empty) runs
against the local Docker daemon. The fixed project name `bbm-portal-dev` pins
containers/volume to one project regardless of the box directory.

> The first-time trio bring-up (fresh Zitadel init, PAT minting, OIDC
> provisioning) is a documented one-time procedure — see
> [`idp/bootstrap.md`](./idp/bootstrap.md). It brings up the **new** trio services
> with `--no-recreate` so the running `bbm-portal-dev-postgres-1` is adopted but
> never restarted. `pnpm dev:up` is for steady-state operation afterwards.

Read-only status check without the launcher:

```bash
ssh truenas "sudo docker ps"
```

## Cloud machine

The whole stand on a clean Linux machine (a Claude Code cloud session), unattended (#799). It is a
throwaway stand of its own: random secrets, invented data only (152-FZ), no access to any other stand.

```bash
pnpm dev:cloud prepare   # dependencies, images, browser check: files on disk only
pnpm dev:cloud start     # env file, containers, IdP, roles, migrations, seeds
pnpm dev                 # http://localhost:3000, in the foreground
```

- Linux and root only. `start` can be repeated: after a pause of the machine it brings the containers
  back and keeps the env file and the data, except the world's statuses (below). It starts `dockerd` itself when nothing else does.
- It writes one env file, the git-ignored repo-root `.env`, and stops with an error, before it starts
  anything, on a `.env` it did not write, on a `.env.local` beside it, and on a setting of the file or
  of the shell that names another machine. Both commands refuse a Docker client set to another machine.
- What a cloud machine needs differently is in [`cloud/compose.yml`](./cloud/compose.yml). The compose
  project is `bbm-portal-cloud`, apart from `bbm-portal-dev`, so the other `dev:*` container commands do
  not serve it: use `docker logs bbm-portal-cloud-idp-1` and the like.
- Do not run `pnpm dev:db:branch` here: the machine has one tenant, and the command prints passwords.
- Budget votes, OKR and the CMS content are empty. There are no Bank of Russia rates.
- `/p/world` shows the invented stand world committed in `tests/fixtures/world/stand-acceptance.yaml`:
  `start` sets `WORLD_SOURCE=stand-fixture` and seeds its statuses. A repeated `start` puts changed
  statuses back.
- **Back to a freshly seeded stand:** stop `pnpm dev`, then `docker compose -p bbm-portal-cloud down -v`,
  delete `.env` and `~/.bbm-portal/dev-cloud` (the IdP tokens), and run `pnpm dev:cloud start`.
- **Stop `pnpm dev` by its PID:** of the two `next-server` processes, the one whose working directory is
  the repository. The other belongs to the IdP login container: stopping by name breaks sign-in.

**Sign-in.** `bbm-test` holds every role, `bbm-member` holds `platform-user` alone; the password of
both is `IDP_TEST_USER_PASSWORD` in `.env`. `/admin` takes `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

**One Playwright spec** against the running `pnpm dev` (the accounts and the browser are in `.env`):

```bash
E2E_PORT=3000 pnpm test:e2e tests/e2e/p-launcher.e2e.spec.ts --workers=1 --reporter=list
```

**Settings of the cloud environment.** Limited network access with package managers allowed, plus
`pkg-containers.githubusercontent.com` (the layers of the two `ghcr.io` images). No environment
variable and no secret is needed. Optional setup script, so that a session starts with the files in place:

```bash
if [ -f bbm-portal/tools/dev/cloud.mjs ]; then
  (cd bbm-portal && pnpm dev:cloud prepare) || echo "dev:cloud prepare failed: run it in the session"
fi
```

## Secrets — per-machine, outside the synced dir

Real values live in a **per-machine** `.env.local`, gitignored and **never**
committed (the repo carries only `.env.example` with `CHANGE_ME` placeholders):

| Where                                      | What                                           | Note                                                             |
| ------------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------- |
| `~/.bbm-portal/.env.local`                 | the durable secret source                      | the launcher ships it as the box compose `.env` on each sync     |
| `~/bbm-portal-dev-stand/.env`              | the box compose `.env`                         | auto-loaded by compose; re-provisioned from `.env.local` on sync |
| `~/.bbm-portal/idp-bootstrap-pat.txt`      | the `bbm-bootstrap` org-owner PAT              | **outside** the synced dir so `dev:up` never wipes it            |
| `/var/lib/bbm-portal/idp-login-client.pat` | the PAT the `idp-login` container mounts       | daemon-host path, outside the synced dir                         |
| `~/.bbm-portal/CREDENTIALS.dev.txt`        | human-readable console-admin + test-user creds | outside the synced dir                                           |

**The PAT is kept out of sync scope on purpose:** `dev:up` wipes+replaces the
synced stand dir every time, so a PAT placed inside it would be destroyed — and a
committed PAT is forbidden. Bootstrap secrets (`IDP_SECRET_KEY`, the admin/test
passwords) are generated once on the box (`openssl rand`) and kept in the
per-machine files above.
