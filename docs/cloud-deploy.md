# Optional: deploy ShaadiOS to AWS

The judged build runs locally on AWS SAM CLI and DynamoDB Local, and the Winter Hacks rules judge local and cloud builds equally. Deploy only if the team has checked its AWS credits and wants a hosted demo.

`infra/cloud-template.yaml` passes `sam validate --lint`. **It has not been deployed by anyone yet.** Nothing in this guide has run against a real AWS account.

## What gets created

| Resource | Why |
|---|---|
| AWS Lambda function (container image, 1,024 MB) | The same Python handler the local build uses |
| Amazon API Gateway REST API, stage `demo` | Public HTTPS routes for the web app, throttled to 5 requests per second |
| Amazon DynamoDB table, on-demand billing | Event state and proposals, with the same conditional write on `revision` |
| Amazon ECR repository (created by `sam deploy`) | Stores the container image, about 1.1 GB |
| Amazon CloudWatch Logs | Lambda writes its one-line JSON log per request here automatically |

The Lambda function gets read and write access to its own table only. It holds no access keys; it uses its role.

## Before you start

- **No sign-in.** Anyone with the URL can change the demo wedding. Load fictional guests only. A real event would need Amazon Cognito sign-in and per-event permissions first.
- **Costs.** Check current prices and your Free Tier and credits on the AWS pricing pages. The ECR image is stored for as long as the stack exists. Set an AWS Budgets alert before deploying.
- **Software.** AWS CLI signed in to the team's account (`aws sts get-caller-identity` shows it), Docker Desktop running, SAM CLI.

## 1. Build and deploy the API

From the repository folder:

```powershell
sam build --template-file infra/cloud-template.yaml
```

```powershell
sam deploy --guided --template-file .aws-sam/build/template.yaml --resolve-image-repos --capabilities CAPABILITY_IAM
```

When asked, use stack name `shaadios-demo`, region `ap-south-1`, and for `AllowedOrigin` enter `http://localhost:5173` for now. Answer yes when SAM warns that the API has no authorisation; that is expected for this fictional demo.

When it finishes, note the two outputs, `ApiUrl` and `TableName`.

## 2. Load the fictional wedding

Replace the table name with the `TableName` output:

```powershell
$env:SHAADIOS_STORE='dynamodb'; $env:SHAADIOS_LOCAL='0'; $env:AWS_REGION='ap-south-1'; $env:SHAADIOS_TABLE='<TableName output>'; python scripts/seed.py --reset
```

## 3. Build and host the web app

```powershell
cd web; $env:VITE_API_URL='<ApiUrl output>'; npm run build
```

In the AWS Amplify console choose **Deploy without Git**, then upload a zip of the contents of `web/dist`. Amplify gives the site an address such as `https://main.<id>.amplifyapp.com`.

## 4. Allow only that address

Deploy again with the Amplify address as the allowed origin:

```powershell
sam deploy --template-file .aws-sam/build/template.yaml --resolve-image-repos --capabilities CAPABILITY_IAM --parameter-overrides AllowedOrigin=https://main.<id>.amplifyapp.com
```

Open the Amplify address. The footer should read "storage: Amazon DynamoDB on AWS Lambda".

## 5. Check the protected save in the cloud

Repeat the two-tab story from `docs/demo-script.md`: confirm the family, find a plan in tab A, lock the friends in tab B, then approve in tab A. Expect HTTP 409. Record the result in `docs/evidence/` before claiming it in the writeup. Cloud timing will differ from the laptop numbers, so measure it there.

## 6. Remove everything afterwards

```powershell
sam delete --stack-name shaadios-demo
```

Then delete the app in the Amplify console. `sam delete` removes the Lambda function, API, table and log group. Check the ECR repository is gone too.
