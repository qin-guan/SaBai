#!/usr/bin/env bash
# Runs on the VM. Rolls the stack to the images tagged $TAG (built beforehand as
# sabai-api:$TAG and sabai-frontend:$TAG) and fails if Swarm rolled back.
#
#   TAG=<git sha> ./deploy.sh
#
# Settings come from $SABAI_ENV_FILE (default /etc/sabai/stack.env).
set -euo pipefail

: "${TAG:?set TAG to the image tag to deploy}"
stack="${SABAI_STACK:-sabai}"
env_file="${SABAI_ENV_FILE:-/etc/sabai/stack.env}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Read KEY=value lines literally. Sourcing the file would let the shell split
# connection strings at ';' and expand '$' in passwords.
while IFS= read -r line || [[ -n "$line" ]]; do
  line="${line%$'\r'}"
  [[ "$line" =~ ^[[:space:]]*(#|$) ]] && continue
  if [[ ! "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
    echo "deploy: cannot read this line of $env_file: ${line%%=*}" >&2
    exit 1
  fi
  key="${BASH_REMATCH[1]}"
  value="${BASH_REMATCH[2]}"
  # Allow the value to be wrapped in one pair of quotes.
  if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then
    value="${BASH_REMATCH[1]}"
  fi
  export "$key=$value"
done <"$env_file"
export TAG

for image in "sabai-api:$TAG" "sabai-frontend:$TAG"; do
  docker image inspect "$image" >/dev/null || {
    echo "deploy: image $image is not on this machine; build it first" >&2
    exit 1
  }
done

# --resolve-image never: the images are local, there is no registry to ask.
# --detach=false: wait until every service has settled.
docker stack deploy \
  --compose-file "$here/stack.yaml" \
  --resolve-image never \
  --detach=false \
  --prune \
  "$stack" || true

# After a rollback the service points at the previous image again.
failed=0
for service in api frontend; do
  want="sabai-$service:$TAG"
  have="$(docker service inspect --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}' "${stack}_$service")"
  state="$(docker service inspect --format '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{else}}new{{end}}' "${stack}_$service")"
  echo "deploy: $service is on $have ($state)"
  if [[ "$have" != "$want" || "$state" == rollback* || "$state" == paused ]]; then
    echo "deploy: $service did not reach $want; its recent tasks:" >&2
    docker service ps --no-trunc "${stack}_$service" | head -n 6 >&2
    failed=1
  fi
done
if ((failed)); then
  exit 1
fi

# Keep the three newest images of each service (the list is newest first).
for repository in sabai-api sabai-frontend; do
  docker images --format '{{.Repository}}:{{.Tag}}' "$repository" | tail -n +4 |
    xargs -r docker rmi >/dev/null 2>&1 || true
done
echo "deploy: done"
