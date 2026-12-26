# Deploy the Tomato API to a VPS

Written for Ubuntu 22.04 or newer. Replace `SERVER_IP` and `api.example.com` with your own.
The frontend goes to Vercel separately (Phase 9).

## Before you start

- A VPS with at least 2 GB of memory and SSH access.
- A domain name. Add an **A record** `api.example.com -> SERVER_IP` and wait until
  `ping api.example.com` shows that address. Caddy needs it to get the HTTPS certificate.
  No domain: you can try `SERVER_IP` written as `203-0-113-5.sslip.io`, which points at
  that IP. It is a shared free service, so certificates can sometimes be refused.

## 1. Prepare the server (once)

On your laptop: `ssh root@SERVER_IP`. Then on the server:

```bash
apt update && apt upgrade -y
# Docker and Docker Compose, from Docker's own install script.
curl -fsSL https://get.docker.com | sh

# Firewall: only SSH and the web. Postgres and Redis listen on 127.0.0.1 only.
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable

# Lets Redis save its file even when memory is tight.
echo "vm.overcommit_memory=1" > /etc/sysctl.d/99-redis.conf
sysctl --system
```

With 2 GB of memory or less, add swap so the build is not killed:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo "/swapfile none swap sw 0 0" >> /etc/fstab
```

## 2. Copy the code

On your laptop, in the folder **above** `tomato` (PowerShell or bash):

```bash
tar -czf tomato.tgz --exclude=node_modules --exclude=.next --exclude=.env --exclude=.git --exclude=.github --exclude=web -C tomato .
scp tomato.tgz root@SERVER_IP:/root/
```

On the server:

```bash
mkdir -p /opt/tomato && tar -xzf /root/tomato.tgz -C /opt/tomato
cd /opt/tomato
```

`--exclude=.env` matters: your laptop's secrets stay on your laptop.

## 3. Settings

```bash
cp .env.example .env
openssl rand -hex 24    # use as POSTGRES_PASSWORD
openssl rand -hex 32    # use as JWT_SECRET
nano .env
chmod 600 .env
```

| Setting | Value on the server |
|---|---|
| `POSTGRES_PASSWORD` | the first random value |
| `JWT_SECRET` | the second random value |
| `WEBHOOK_SECRET` | the secret your payment provider (or grader) signs with |
| `WEB_ORIGIN` | your Vercel address, e.g. `https://tomato.vercel.app` (change it after Phase 9) |
| `SITE_ADDRESS` | `api.example.com` (no `https://`) |
| `ENABLE_EVAL` | `true` only while testing: **anyone can then create accounts and tokens** |
| `ANTHROPIC_API_KEY` | optional. With `ENABLE_EVAL=true`, strangers can spend its credit |

`DATABASE_URL` and `REDIS_URL` can stay: docker-compose.yml sets its own inside Docker.
`POSTGRES_PASSWORD` is fixed when the database is first created. Changing it later needs
a change inside Postgres too.

## 4. Start

```bash
docker compose up -d --build
docker compose ps                 # postgres and redis should say healthy
docker compose logs worker        # "Worker ready. Redis answered PONG"
docker compose logs caddy         # "certificate obtained successfully"
```

Open `https://api.example.com/docs`.

## 5. Check the whole flow

Needs `ENABLE_EVAL=true`. On the server:

```bash
docker compose exec api node scripts/smoke.ts https://api.example.com
```

The last line should be `The whole delivery works.` It leaves one test order behind.

## 6. Frontend on Vercel

On your laptop. No git repository is needed: the command uploads the `web` folder.

```bash
cd web
npx vercel                                   # log in and create the project
npx vercel env add NEXT_PUBLIC_API_URL production    # value: https://api.example.com
npx vercel --prod                            # prints the address of the site
```

Then on the server set `WEB_ORIGIN` in `.env` to exactly that address (no `/` at the end)
and run `docker compose up -d`. Only that address may call the API, so Vercel's preview
addresses will not work.

The demo screens create their accounts with `/api/eval/actors`, so they work only while
`ENABLE_EVAL=true`.

To run the screens on your laptop: `cp web/.env.example web/.env.local`, then
`cd web && npm install && npm run dev`, and open `http://localhost:3000`. With the Docker
stack the API is `https://localhost`: open `https://localhost/docs` once and accept the
certificate warning.

## Update later

Repeat step 2, then `cd /opt/tomato && docker compose up -d --build`.
New migrations run by themselves. `.env` and the data are kept.
A file you deleted on the laptop stays on the server; delete it there too.

## Backup and restore

```bash
docker compose exec -T postgres pg_dump -U tomato tomato > backup-$(date +%F).sql
# Restore into an empty database:
docker compose exec -T postgres psql -U tomato tomato < backup-YYYY-MM-DD.sql
```

Copy backups off the server. Redis holds nothing that cannot be rebuilt: riders send
their position again, and the worker re-queues waiting orders.

## When something is wrong

| Symptom | Look at |
|---|---|
| No HTTPS certificate | `docker compose logs caddy`; is the A record right and are 80 and 443 open? |
| `api` keeps restarting | `docker compose logs api`; usually a missing or short value in `.env` |
| Orders never get a rider | `docker compose logs worker`; are riders sending locations? |
| Browser says CORS error | `WEB_ORIGIN` must match the frontend address, then `docker compose up -d` |

Never run `docker compose down -v` on the server: `-v` deletes the database.
