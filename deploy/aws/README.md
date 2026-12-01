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
| Sign-in | Cognito (default) or Google | Cognito: an invite-only user pool created by the stack, so no Google setup at all. |
| Secrets | Secrets Manager | API keys and the session signing key. |
| Image build | CodeBuild + ECR | Builds [`Dockerfile`](Dockerfile) from the public source inside your account. Nothing is pulled from a third-party image registry. |
| Logs | CloudWatch Logs | App output and build logs, kept 30 days. |

**Typical cost:** roughly US $50–70 per month at the default size, mostly the
Fargate task and the load balancer. Storage, CloudFront and secrets are a few
dollars at light use.

## Before you start

- An **OpenAI API key** (see [Prerequisites](../../README.md#prerequisites)
  in the main README).
- **Your email address**, in lowercase. You become the first administrator.
- Optionally, an **Anthropic API key**.
- Only if you want Google sign-in, either instead of Cognito or added to
  Cognito's sign-in page: a **Google OAuth client ID and secret**. You can
  create these after deploying; the stack tells you exactly what to enter.
- An AWS account where you can create IAM roles, and a region that has
  [CloudFront VPC origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html#vpc-origins-supported-regions),
  CodeBuild and Cognito. Most commercial regions have all three.

## Deploy

### From the AWS console

1. Download [`primer.yaml`](primer.yaml).
2. Open **CloudFormation** → **Create stack** → **With new resources**.
3. Choose **Upload a template file**, select `primer.yaml`, and click **Next**.
4. Enter a stack name (for example `primer`), your OpenAI API key and your
   email address. Leave everything else at its default unless you want Google
   sign-in or a custom domain (see below).
5. Click **Next** twice, tick **I acknowledge that AWS CloudFormation might
   create IAM resources**, and click **Submit**.

Creation takes about 30 minutes. Most of that is CloudFront setup and the
first image build.

### From the command line

```bash
read -rsp 'OpenAI API key: ' OPENAI_API_KEY; echo   # keeps the key out of shell history
aws cloudformation deploy \
  --stack-name primer \
  --template-file deploy/aws/primer.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    OpenAIApiKey="$OPENAI_API_KEY" \
    AdminEmail=you@example.com
```

## After deploying: sign in

Unlike Heroku and Render, you do **not** need to set `NEXTAUTH_URL` or restart
anything. The stack sets the app's URL for you.

### With Cognito sign-in (default)

1. Look for an email titled **Your Primer invitation** from
   `no-reply@verificationemail.com` (check spam). It has a temporary password.
2. Open the `AppUrl` value from the stack's **Outputs** tab, click **Sign in**,
   and enter your email address and the temporary password. You'll be asked to
   choose a new one.

You are an administrator. Everyone else needs an invitation:

- **Invite someone:** open the `ManageUsersUrl` output, click **Create user**,
  choose **Send an email invitation**, enter their email address, and tick
  **Mark email address as verified**. Primer refuses sign-ins from addresses
  Cognito marks as unverified.
- **Give them a role:** new users start with no roles. Assign roles on Primer's
  **Admin → Users** page, or list them in the **User role mappings** parameter
  (which replaces the default mapping, so include yourself). Adding someone on
  **Admin → Users** only gives them roles. It does not invite them, unless
  you've added Google (below) and they sign in with Google.
- **Remove someone:** disable or delete them on the same Cognito page. That
  stops new sign-ins. A Primer session they already have lasts up to 30 days,
  so also remove their roles on **Admin → Users**, which takes effect at once.

On a shared computer, signing out of Primer does not sign you out of Cognito's
sign-in page, which remembers you for up to an hour. Close the browser when
you're done.

Cognito's built-in email sender is limited to about 50 emails a day, which is
plenty for invitations at classroom scale. For more, connect Cognito to Amazon
SES (see the [Cognito email settings guide](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html)).

#### Adding "Continue with Google" to Cognito sign-in

With this, anyone with a Google account can sign in without an invitation.
Like Primer's own Google sign-in, they have no roles until you assign them,
so for Google users, **Admin → Users** is all you need. People without Google
can still be invited by email as above.

1. In the [Google Auth Platform](https://console.cloud.google.com/auth/overview),
   create or pick a project. If asked, choose **External** as the audience.
   Under **Branding → Authorized domains**, add `amazoncognito.com`.
2. Under **Clients**, create a **Web application** client. From the stack's
   **Outputs** tab, add `GoogleAuthorizedJavaScriptOrigin` under
   **Authorized JavaScript origins** and `GoogleAuthorizedRedirectUri` under
   **Authorized redirect URIs**. Copy the client secret right away; Google
   shows it only once.
3. In CloudFormation, select the stack, click **Update** → **Use existing
   template**, enter the Google client ID and secret, and finish the update.
   The sign-in page then offers **Continue with Google**. Google can take a
   few minutes to accept the new redirect URI.

Cognito doesn't merge a Google account with an invited account that has the
same address; they stay separate sign-ins. Primer matches roles by email
address, so both get the same roles.

Cognito can also sign people in through Microsoft or your organization's
single sign-on. Add the identity provider to the user pool in the Cognito
console, map its `email` attribute (and `email_verified`, if the provider
sends it), and turn it on for the `primer` app client (**App clients → primer
→ Login pages**). A stack update that changes the app client can turn it off
again, so check it after updates.

### With Google sign-in (instead of Cognito)

1. Open the stack's **Outputs** tab.
2. In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials),
   edit your OAuth client:
   - Add the `GoogleAuthorizedJavaScriptOrigin` value under **Authorized
     JavaScript origins**.
   - Add the `GoogleAuthorizedRedirectUri` value under **Authorized redirect
     URIs**.
   - Click **Save**.
3. Open the `AppUrl` value and sign in with the Google account for the email
   address you entered.

With Google, anyone with a Google account can sign in, but they have no roles
until you assign them.

## Using your own domain (optional)

1. In **AWS Certificate Manager in us-east-1** (CloudFront only uses
   certificates from that region), request a public certificate for your host
   name, for example `primer.example.com`, and complete DNS validation.
2. Set the **Custom domain name** and **ACM certificate ARN** parameters when
   you create or update the stack.
3. In your DNS, create a CNAME record from your host name to the
   `CloudFrontDomainName` output.
4. With Google sign-in, use the custom-domain values from the **Outputs** tab
   in Google Cloud Console. Cognito is updated automatically.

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

**Switching sign-in provider.** Update the stack and change **Sign-in
provider**. Switching away from Cognito deletes the user pool and the accounts
in it. Roles assigned in Primer are kept, because they are stored by email
address.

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
system**, which is kept on purpose so you don't lose data by accident. Note its
ID from the `FileSystemId` output first. A new stack does not reuse it; it
starts with empty storage. Delete the old file system in the EFS console when
you no longer need it, because it keeps costing money until you do.

Its daily backups stay in the AWS Backup vault named
`aws/efs/automatic-backup-vault` and expire after 35 days. That vault's policy
blocks deleting them sooner unless you edit the policy first.
