#!/usr/bin/env bash
# Run with bash tests/test_local_aws.sh. Python, SAM and Docker are all stubs.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/{docker,sam,python3,trace}; rmdir "$tmp"' EXIT
cd "$tmp"
export PATH="$tmp:$PATH" TRACE="$tmp/trace"
export AWS_PROFILE=ignore-me SHAADIOS_MESSAGING=1
unset DOCKER_HOST DOCKER_CONTEXT
cat >docker <<'STUB'
#!/usr/bin/env bash
set -eu
echo "docker $*" >>"$TRACE"
case "$*" in
  'context inspect '*) echo unix:///var/run/docker.sock ;;
  'info') ;;
  'container inspect dynamodb-local') [[ "$CASE" != new ]] ;;
  *'.State.Running'*) [[ "$CASE" == stopped ]] && echo false || echo true ;;
  'container inspect --format '*)
    if [[ "$CASE" == foreign ]]; then echo unknown
    else echo 'amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -inMemory linked 127.0.0.1:8001'; fi ;;
  'network inspect '*) exit 1 ;;
  'network create '*|'run '*|'start '*) ;;
  *) exit 2 ;;
esac
STUB
cat >python3 <<'STUB'
#!/usr/bin/env bash
set -eu
[[ -f infra/template.yaml && -z "${AWS_PROFILE:-}" && "$AWS_ACCESS_KEY_ID" == local ]]
[[ "$SHAADIOS_DDB_ENDPOINT" == http://127.0.0.1:8001 && "$SHAADIOS_LOCAL" == 1 ]]
echo "python3 $*" >>"$TRACE"
if [[ "$1" == '-' ]]; then cat >/dev/null; fi
if [[ "$CASE" == failed && "$1" == scripts/seed.py ]]; then exit 1; fi
STUB
cat >sam <<'STUB'
#!/usr/bin/env bash
set -eu
[[ -z "${SHAADIOS_DDB_ENDPOINT:-}" && "$SHAADIOS_MESSAGING" == 0 ]]
echo "sam $*" >>"$TRACE"
STUB
chmod +x docker sam python3
for CASE in new stopped running foreign failed remote; do
  export CASE
  : >"$TRACE"
  if [[ "$CASE" == remote ]]; then export DOCKER_HOST=ssh://example.invalid; fi
  if bash "$root/scripts/local-aws.sh"; then
    [[ "$CASE" == new || "$CASE" == stopped || "$CASE" == running ]]
    grep -qx 'python3 scripts/seed.py --if-missing' "$TRACE"
    grep -qx 'sam build --template-file infra/template.yaml' "$TRACE"
    grep -q '^sam local start-api .*--docker-network shaadios-net --host 127.0.0.1 --port 3000' "$TRACE"
    if [[ "$CASE" == new ]]; then
      grep -q '^docker run .*127.0.0.1:8001:8000' "$TRACE"
    elif [[ "$CASE" == stopped ]]; then
      grep -qx 'docker start dynamodb-local' "$TRACE"
    fi
  else
    [[ "$CASE" == foreign || "$CASE" == failed || "$CASE" == remote ]]
    if grep -q '^sam ' "$TRACE"; then exit 1; fi
  fi
  if [[ "$CASE" != new && "$CASE" != stopped ]] && grep -Eq '^docker (run|start|network create) ' "$TRACE"; then exit 1; fi
  echo "PASS $CASE"
done
