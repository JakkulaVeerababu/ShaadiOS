# Start DynamoDB Local and the SAM API on a private Docker network. Local demo only.
# DynamoDB Local is published on host port 8001 (8000 is often taken); containers reach it as dynamodb-local:8000.
# Requires Docker Desktop running and AWS SAM CLI installed. Uses dummy credentials.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

docker network inspect shaadios-net *> $null
if ($LASTEXITCODE -ne 0) { docker network create shaadios-net | Out-Null }

$running = docker ps --filter "name=^dynamodb-local$" --format "{{.Names}}"
if (-not $running) {
  docker rm -f dynamodb-local *> $null
  docker run -d --name dynamodb-local --network shaadios-net -p 8001:8000 amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -inMemory | Out-Null
  Start-Sleep -Seconds 2
}

$env:SHAADIOS_STORE = "dynamodb"
$env:SHAADIOS_LOCAL = "1"
$env:SHAADIOS_TABLE = "shaadios-local"
$env:SHAADIOS_DDB_ENDPOINT = "http://localhost:8001"
$env:AWS_ACCESS_KEY_ID = "local"
$env:AWS_SECRET_ACCESS_KEY = "local"
$env:AWS_SESSION_TOKEN = "local"
$env:AWS_REGION = "ap-south-1"
$env:AWS_PROFILE = ""          # ignore any expired 'aws login' session on this machine
$env:SAM_CLI_TELEMETRY = "0"
python scripts/seed.py --reset

sam build --template-file infra/template.yaml
sam local start-api --template .aws-sam/build/template.yaml --docker-network shaadios-net --port 3000 --warm-containers EAGER
