# Deploying to one VM without downtime

`.github/workflows/deploy.yaml` runs on every push to `main` (or by hand from
the Actions tab). It builds the API and frontend images in the VM's Docker over
SSH, then `deploy.sh` rolls the Swarm stack in `stack.yaml` to them:

1. Swarm starts the new API container next to the old one.
2. When its health check passes (migrations applied, listening), requests move
   to it and the old container is stopped. The frontend follows the same way.
3. A new container that never turns healthy is removed, the old one keeps
   serving, and the workflow fails.

The frontend's port (3000) belongs to the Swarm service, not to a container, so
the reverse proxy in front (NetBird) keeps one target that always answers. The
API and Qdrant are reachable only inside the stack's network.

Postgres and object storage are managed services, as in the `hosted` layout of
[SaBai.AppHost](../SaBai.AppHost/README.md).

## One-time setup on the VM

Needs Docker 26 or newer.

```bash
# Single node, so the address other nodes would use does not matter.
docker swarm init --advertise-addr 127.0.0.1
docker swarm update --task-history-limit 2

sudo install -d -m 750 -o "$USER" /etc/sabai
cp stack.env.example /etc/sabai/stack.env   # then fill it in
chmod 600 /etc/sabai/stack.env
```

`stack.env` takes the same values the Coolify application has today. The user
the workflow signs in as must own that file and be in the `docker` group.

A port published by Swarm listens on every network interface and is not
filtered by `ufw`. Keep it closed in the OCI security list; NetBird reaches it
over its own interface. Point the proxy at the VM's NetBird address or
`127.0.0.1`, not `localhost` (which may resolve to IPv6).

## Repository secrets

| Secret               | Value                                                                               |
| -------------------- | ----------------------------------------------------------------------------------- |
| `DEPLOY_HOST`        | Address of the VM as the runner reaches it (public IP, or its NetBird address)        |
| `DEPLOY_USER`        | SSH user                                                                            |
| `DEPLOY_SSH_KEY`     | Private key of a key pair made for deploys; public half in `~/.ssh/authorized_keys` |
| `DEPLOY_PORT`        | Optional, default `22`                                                              |
| `DEPLOY_KNOWN_HOSTS` | Optional but recommended: output of `ssh-keyscan <host>`, to pin the VM's host key  |
| `NETBIRD_SETUP_KEY`  | Optional: an ephemeral, reusable setup key. When set, the runner joins NetBird first, so SSH need not be open to the internet |

## Moving over from Coolify

Both can run side by side, so the move itself needs no downtime:

1. Add `FRONTEND_PORT=3001` to `stack.env` and run the workflow. The stack comes
   up next to the Coolify deployment, against the same database.
2. Check `curl http://127.0.0.1:3001/api/healthcheck` on the VM and sign in
   through that port.
3. Change the NetBird target from port 3000 to 3001, then stop the Coolify
   application.

Qdrant starts with an empty volume, so face search returns nothing until an
admin runs the face reindex. To keep the existing index instead, stop the old
Qdrant and point the stack at its volume before step 1:

```yaml
volumes:
  qdrant-data:
    external: true
    name: <volume name from `docker volume ls`>
```

## Rolling back

The three newest images of each service stay on the VM:

```bash
docker images sabai-api                      # tags are commit hashes
TAG=<older commit> ~/sabai-deploy/deploy.sh
```

Database migrations are not undone, which is why they have to stay compatible
with the previous release: add columns and tables freely (nullable or with a
default); dropping or renaming a column, or making one required, takes two
releases. Two versions also serve side by side for a few seconds on every
deploy.

## Checking that a deploy is uninterrupted

Run this through the public address while a deploy is in progress; every line
should be `200`:

```bash
while true; do curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/api/healthcheck; sleep 0.2; done
```
