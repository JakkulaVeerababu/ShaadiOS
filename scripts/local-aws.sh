#!/usr/bin/env bash
# Local API for macOS/Linux. Run from any directory with bash scripts/local-aws.sh.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() { printf 'ShaadiOS: %s\n' "$*" >&2; exit 1; }
for tool in docker sam python3; do
  command -v "$tool" >/dev/null || fail "Install $tool and put it on PATH."
done

# Keep real AWS profiles and provider credentials out of the local demo.
unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_ROLE_ARN AWS_WEB_IDENTITY_TOKEN_FILE
unset AWS_ENDPOINT_URL AWS_ENDPOINT_URL_DYNAMODB SHAADIOS_TWILIO_SECRET_ARN
export AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null
export AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_SESSION_TOKEN=local
export AWS_REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1
export AWS_EC2_METADATA_DISABLED=true SAM_CLI_TELEMETRY=0
export SHAADIOS_STORE=dynamodb SHAADIOS_LOCAL=1 SHAADIOS_MESSAGING=0
export SHAADIOS_TABLE=shaadios-local SHAADIOS_DDB_ENDPOINT=http://127.0.0.1:8001
export NO_PROXY="127.0.0.1,localhost,dynamodb-local,${NO_PROXY:-}"
export no_proxy="127.0.0.1,localhost,dynamodb-local,${no_proxy:-}"

python3 -c 'import boto3, ortools, pydantic' ||
  fail 'Install dependencies first with python3 -m pip install -r backend/requirements.txt.'
host=${DOCKER_HOST:-}
if [[ -n "${DOCKER_CONTEXT:-}" || -z "$host" ]]; then
  host=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
fi
[[ "$host" == unix://* ]] || fail 'Use a local Docker socket for this demo.'
docker info >/dev/null || fail 'Start Docker and try again.'

# Reuse the PowerShell launcher’s container only when its configuration matches.
if docker container inspect dynamodb-local >/dev/null 2>&1; then
  format='{{.Config.Image}} {{join .Config.Cmd " "}} {{if index .NetworkSettings.Networks "shaadios-net"}}linked{{end}} {{range index .HostConfig.PortBindings "8000/tcp"}}{{.HostIp}}:{{.HostPort}}{{end}}'
  actual=$(docker container inspect --format "$format" dynamodb-local)
  [[ "$actual" == 'amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -inMemory linked 127.0.0.1:8001' ]] ||
    fail 'A different dynamodb-local container exists. Check its image, network and ports before starting this demo.'
  if [[ "$(docker container inspect --format '{{.State.Running}}' dynamodb-local)" != true ]]; then
    docker start dynamodb-local >/dev/null
  fi
else
  docker network inspect shaadios-net >/dev/null 2>&1 || docker network create shaadios-net >/dev/null
  docker run -d --name dynamodb-local --network shaadios-net -p 127.0.0.1:8001:8000 \
    amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -inMemory >/dev/null
fi

# Wait for the database rather than assuming that the JVM starts in two seconds.
python3 - <<'PY'
import os
import time

import boto3
from botocore.config import Config
from botocore.exceptions import ConnectionClosedError, ConnectionError, ReadTimeoutError

db = boto3.client("dynamodb", endpoint_url=os.environ["SHAADIOS_DDB_ENDPOINT"],
                  config=Config(connect_timeout=1, read_timeout=1, retries={"max_attempts": 0}))
for _ in range(30):
    try:
        db.list_tables(Limit=1)
        break
    except (ConnectionClosedError, ConnectionError, ReadTimeoutError):
        time.sleep(1)
else:
    raise SystemExit("DynamoDB Local did not start. Check docker logs dynamodb-local.")
PY
python3 scripts/seed.py --if-missing

# Lambda must use the Docker network address in infra/template.yaml.
unset SHAADIOS_DDB_ENDPOINT
sam build --template-file infra/template.yaml
exec sam local start-api --template .aws-sam/build/template.yaml \
  --docker-network shaadios-net --host 127.0.0.1 --port 3000 --warm-containers EAGER
