# Deploying Primer on AWS

> **Community-supported.** This is an optional deployment path contributed
> alongside the Heroku and Render options. It does not change how those
> platforms build or run Primer.

One CloudFormation template, [`primer.yaml`](primer.yaml), creates everything
Primer needs in your own AWS account using managed services. There are no
servers or Kubernetes clusters to maintain:

| Piece | AWS service | Notes |
|-------|-------------|-------|
| App | ECS on Fargate | One task (one copy of the app). AWS runs and patches the host. |
| HTTPS entry point | CloudFront | Gives you an `https://….cloudfront.net` address, or uses your own domain. |
| Load balancer | Application Load Balancer | Private. Only CloudFront can reach it, through a [VPC origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html). |
| Storage | EFS | Mounted at `/data` (`STORAGE_ROOT_PATH`). Survives restarts and redeploys, backed up daily. |
| Secrets | Secrets Manager | API keys and the session signing key. |
| Image build | CodeBuild + ECR | Builds [`Dockerfile`](Dockerfile) from the public source inside your account. Nothing is pulled from a third-party image registry. |
| Logs | CloudWatch Logs | App output and build logs, kept 30 days. |

**Typical cost:** roughly US $50–70 per month at the default size, mostly the
Fargate task and the load balancer. Storage, CloudFront and secrets are a few
dollars at light use.

## Before you start

You need the same credentials as the other deploy options. See
[Prerequisites](../../README.md#prerequisites) in the main README.

- An **OpenAI API key**.
- A **Google OAuth client ID and secret**. Leave the redirect URIs empty for
  now; the stack tells you exactly what to add.
- Optionally, an **Anthropic API key**.
- An AWS account where you can create IAM roles, and a
  [region that supports CloudFront VPC origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html#vpc-origins-supported-regions)
  (most commercial regions do).

## Deploy

### From the AWS console

1. Download [`primer.yaml`](primer.yaml).
2. Open **CloudFormation** → **Create stack** → **With new resources**.
3. Choose **Upload a template file**, select `primer.yaml`, and click **Next**.
4. Enter a stack name (for example `primer`) and fill in the required
   credentials. Leave everything else at its default unless you are using a
   custom domain (see below).
5. Click **Next** twice, tick **I acknowledge that AWS CloudFormation might
   create IAM resources**, and click **Submit**.

Creation takes about 30 minutes. Most of that is CloudFront setup and the
first image build.

### From the command line

```bash
aws cloudformation deploy \
  --stack-name primer \
  --template-file deploy/aws/primer.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    OpenAIApiKey=sk-proj-... \
    GoogleClientId=....apps.googleusercontent.com \
    GoogleClientSecret=GOCSPX-...
```

## After deploying: finish Google sign-in

Unlike Heroku and Render, you do **not** need to set `NEXTAUTH_URL` or restart
anything. The stack sets the app's URL for you.

1. Open the stack's **Outputs** tab.
2. In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials),
   edit your OAuth client:
   - Add the `GoogleAuthorizedJavaScriptOrigin` value under **Authorized
     JavaScript origins**.
   - Add the `GoogleAuthorizedRedirectUri` value under **Authorized redirect
     URIs**.
   - Click **Save**.
3. Open the `AppUrl` value and sign in.

To give yourself admin rights, set the **User role mappings** parameter, for
example `{"you@example.com":["ADMIN"]}`, by updating the stack (see below).

## Using your own domain (optional)

1. In **AWS Certificate Manager in us-east-1** (CloudFront only uses
   certificates from that region), request a public certificate for your host
   name, for example `primer.example.com`, and complete DNS validation.
2. Set the **Custom domain name** and **ACM certificate ARN** parameters when
   you create or update the stack.
3. In your DNS, create a CNAME record from your host name to the
   `CloudFrontDomainName` output.
4. Use the custom-domain values from the **Outputs** tab in Google Cloud Console.

Changing the domain rebuilds the image, because the app's URL is compiled into
the browser code.

## Day-to-day operation

**Updating to newer code.** Update the stack and either set **Git branch, tag,
or commit** to a new value, or increase **Rebuild counter** by one to rebuild
from the latest commit on the same branch. CloudFormation rebuilds the image
and replaces the running task.

**Changing a setting or API key.** Update the stack with the new value. For API
key changes, also restart the task so it reads the new secret:

```bash
aws ecs update-service --cluster <ClusterName> --service <ServiceName> --force-new-deployment
```

**Logs.** App output is in the CloudWatch Logs group named in the
`AppLogGroupName` output. Image build logs are in the CodeBuild project named
in `ImageBuildProjectName`.

**Shell access.** ECS Exec is enabled. With the AWS CLI and the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
installed:

```bash
TASK=$(aws ecs list-tasks --cluster <ClusterName> --query 'taskArns[0]' --output text)
aws ecs execute-command --cluster <ClusterName> --task "$TASK" --container app --interactive --command /bin/sh
```

**Deploys cause a short outage.** The old task stops before the new one starts,
so that two copies never write to the same storage at once. Expect a minute or
two of downtime per deploy. Render behaves the same way when a persistent disk
is attached.

## Limits of this setup

- **One copy of the app.** Primer keeps live session state in the server's
  memory, so the template runs exactly one task. Running more would need that
  state moved to a shared store, which is an application change.
- **WebSocket connections** pass through CloudFront and the load balancer.
  Both are configured with timeouts longer than the app's 60-second ping
  interval.

## Deleting

Delete the stack in CloudFormation. Everything is removed **except the EFS file
system**, which is kept on purpose so you don't lose data by accident. Its ID
is in the `FileSystemId` output. Delete it in the EFS console when you no
longer need it. Its daily backups are kept in the AWS Backup vault named
`aws/efs/automatic-backup-vault` until they expire, or until you delete them
there.
