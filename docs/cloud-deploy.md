# Protected ShaadiOS deployment on AWS

The optional AWS stack adds a private, invitation-only workspace to the local demonstration. The stack has been linted and the application has been tested using simulated Gateway authorizer claims. Live AWS deployment, Cognito MFA enrolment, token validation by the hosted service and live message delivery still require a configured account. A public browser demo has separate storage and cannot grant access to this workspace.

Use the fictional wedding for initial tests. Confirm account ownership, service availability, budget and credit coverage before deployment. Lambda, API Gateway, Cognito, DynamoDB, CloudWatch, ECR storage, static hosting and optional Secrets Manager or provider operations may incur charges.

## Access model

[Amazon Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html) hosts the sign-in page. The client requests an authorization code using S256 PKCE, state and a nonce. It keeps a short-lived ID token in tab session storage and discards the refresh token. [Authenticator-app MFA](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-mfa-totp.html) is required. Only an administrator can create accounts.

[API Gateway's Cognito authorizer](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-enable-cognito-user-pool.html) checks the ID token supplied in the Authorization header. Every application route requires the authorizer. Gateway answers CORS preflight separately. Lambda checks the expected issuer, audience, token type and expiry in Gateway's verified context and looks up the user's Cognito subject for this wedding using a strongly consistent DynamoDB read. Membership writes are restricted to administrators outside the app.

| Role | Event and guest list | Approved usher instructions | Workflow changes and proposals | Configured vendor messages |
|---|---|---|---|---|
| `organizer` | Read | Read | Yes | Yes, if enabled |
| `viewer` | Read, including seating needs | Read | No | No |
| `usher` | No | Read | No | No |
| No membership | No | No | No | No |

The access endpoint returns only the wedding ID and the caller's role. Public self-registration, creating new weddings from browser uploads in cloud mode, and granting roles from a guest or planner account are disabled. Provision the event through the operator workflow below. The unauthenticated SAM emulator and plain development server are for trusted local use only.

## Build and deploy

Use Python 3.12, Docker, AWS SAM CLI, AWS CLI with a valid profile, and Node with npm. Start in a fresh PowerShell terminal at the project root. Use an AWS profile intended for this stack. Keep this shell separate from local Docker demo credentials. Set `$origin` to the exact HTTPS origin that will serve the web client. Use a dedicated origin for the private workspace. Do not share its origin with unrelated applications.

```powershell
$region = "ap-south-1"
$stack = "shaadios-demo"
$origin = "https://your-owned-host.example"
aws sts get-caller-identity
sam validate --lint --template-file infra/cloud-template.yaml
sam build --template-file infra/cloud-template.yaml --build-dir .aws-sam/cloud
sam deploy --template-file .aws-sam/cloud/template.yaml --stack-name $stack --region $region --resolve-image-repos --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides "AllowedOrigin=$origin" --confirm-changeset
```

For private testing against a local UI use `http://localhost:5173` as the origin. Register only the actual callback for that stack. The default callback and logout path is `/`. For a subdirectory supply `CallbackPath=/path/` and build the frontend at that same base path. Never include an event query or fragment in the registered URL. The client restores the wedding selection after sign-in.

Retrieve non-secret outputs from the deployed stack.

```powershell
$rows = aws cloudformation describe-stacks --stack-name $stack --region $region --query "Stacks[0].Outputs" --output json | ConvertFrom-Json
$cfg = @{}
foreach ($row in $rows) { $cfg[$row.OutputKey] = $row.OutputValue }
if (-not $cfg.TableName -or -not $cfg.UserPoolId -or -not $cfg.CognitoClientId) { throw "Missing stack outputs" }
```

## Provision a wedding and access

The stack creates an event table and a separate membership table. The event seed script inserts the example wedding only if missing. The AWS profile needs access to the table and `dynamodb:ListTables` for the seed script. The membership operator also needs `cloudformation:DescribeStacks`, `cognito-idp:AdminGetUser`, `dynamodb:ConditionCheckItem` on the event table and GetItem, PutItem and DeleteItem on the membership table.

```powershell
python -m pip install -r backend/requirements.txt
$env:AWS_REGION = $region
$env:SHAADIOS_STORE = "dynamodb"
$env:SHAADIOS_LOCAL = "0"
$env:SHAADIOS_TABLE = $cfg.TableName
$env:SHAADIOS_DDB_ENDPOINT = $null
python scripts/seed.py --if-missing
```

1. In Cognito select the user pool identified by `$cfg.UserPoolId`. Invite an authorised person using their consenting email address. They will change the temporary password and enrol their own authenticator. Do not collect or share the person's password or one-time code.
2. In their pool profile copy the immutable `sub` UUID. A user invitation alone grants no access.
3. Grant the narrowest suitable role and inspect the result. Replace the example UUID with the invited user's subject. Setting a role replaces their prior role for this wedding.

```powershell
$membership = @("--region", $region, "--stack", $stack, "--event", "winter-wedding-demo", "--subject", "<Cognito sub UUID>")
python scripts/event_access.py @membership --role organizer
python scripts/event_access.py @membership --inspect
```

The operator command checks that the Cognito user is enabled and uses a transaction to verify the wedding exists before writing the grant. To remove the membership, run `python scripts/event_access.py @membership --revoke`. Revocation affects the next API request. Revoke all grants for a departing user, even if the Cognito account is disabled. Close any devices displaying previously loaded data. Never reuse an old event ID for an unrelated wedding.

## Build the web client

Use the same PowerShell session. Vite embeds these values at build time. Keep all server credentials out of Vite configuration.

```powershell
$env:VITE_BROWSER_DEMO = "0"
$env:VITE_API_URL = $cfg.ApiUrl
$env:VITE_COGNITO_DOMAIN = $cfg.CognitoDomain
$env:VITE_COGNITO_CLIENT_ID = $cfg.CognitoClientId
$env:VITE_COGNITO_REDIRECT_URI = $cfg.RedirectUri
$env:VITE_EVENT_ID = "winter-wedding-demo"
Set-Location web
npm ci
npm run build -- --base ([uri]$cfg.RedirectUri).AbsolutePath
Set-Location ..
```

Publish the **contents** of `web/dist` to the configured HTTPS host, for example using an AWS Amplify manual deployment. Serve the callback path from the app's index document and avoid caching callback query strings. Configure a restrictive Content Security Policy for the site's own assets, Cognito and the deployed API. A public static demo build is a different artifact. Keep both deployments separate.

## Verify before use

- A signed-out request to an event route must be rejected. The login screen must appear before any guest data renders.
- Sign in with one account of each role. Check the table above and confirm the API denies direct write requests from read-only accounts. Try another event ID where the same user has no grant.
- Repeat the two-organiser stale-approval scenario. A stale write must fail with HTTP 409. Revoke the membership and verify the next request removes access.
- Live vendor messages default to off. See [provider setup and consent checks](messaging.md) before configuring a sender.
- Record live results before making deployment claims. Review data retention, consent and incident response before any real wedding.

## Cleanup

When the stack is no longer needed, export any required records and confirm the teardown plan with the owner. `sam delete --stack-name $stack --region $region` removes stack-managed resources including event data and the user pool. Separately check hosting, retained logs, storage, image repositories and any provider secrets or subscriptions. Deleting the AWS stack does not close a provider account.
