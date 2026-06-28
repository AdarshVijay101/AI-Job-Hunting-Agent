# JHA Deployment Plan — Amplify + EC2

## Architecture Decision

**Option chosen: AWS Amplify Hosting (dashboard) + EC2 (FastAPI + pipeline)**

| Component | Where | Why |
|---|---|---|
| Next.js dashboard | Amplify Hosting | Free `*.amplifyapp.com` domain with managed TLS — no domain purchase needed. CI/CD from GitHub on every push. SSR via Lambda. |
| FastAPI pipeline API | EC2 `t3.medium` | Needs to spawn long-running subprocesses and manage in-memory process state — Lambda's execution model is incompatible with this. |
| Pipeline subprocess | EC2 (spawned by FastAPI) | Runs `run_cycle.py` per-user; I/O-bound (LLM API calls), ~220 MB RAM each. |
| Supabase | External managed | No EC2 component. |

**Why not EC2-only:** No domain available — nginx needs a real domain for Let's Encrypt TLS. Amplify solves this cleanly.

**Why not Amplify-only:** FastAPI spawns long-lived subprocesses (`subprocess.Popen`) and tracks them in an in-memory dict (`_active`). Lambda's stateless, short-lived execution model can't support this.

---

## Instance Sizing Rationale

**t3.medium (2 vCPU, 4 GB RAM)**

With `global_concurrent_runs_cap = 5` (DB-controlled):
- 5 pipeline subprocesses × ~220 MB = ~1.1 GB
- FastAPI/uvicorn idle: ~100 MB
- OS + kernel: ~200 MB
- **Peak: ~1.4 GB → 2.6 GB headroom on 4 GB**

This comfortably supports 10 users given the platform limits (120-min cooldown, 3 runs/day/user, 5 global concurrent cap).

---

## Part 1 — Codebase Prerequisites

These must be done **before writing any CloudFormation**. All are changes to the existing repo.

### 1.1 Fix `dashboard/next.config.ts` — conditional `output: "standalone"`

**Problem:** `output: "standalone"` is set unconditionally. Amplify's Lambda-based SSR adapter is incompatible with standalone output — it expects standard Next.js `.next` directory structure. Standalone mode is only needed for the Docker/self-hosted path.

**Fix:** Condition it on `AMPLIFY_APP_ID`, which Amplify automatically injects into every build environment.

```ts
const isAmplify = !!process.env.AMPLIFY_APP_ID;

const nextConfig: NextConfig = {
  ...(isAmplify ? {} : { output: "standalone" }),
  // ... rest of config unchanged
};
```

This preserves Docker compatibility (standalone output when `AMPLIFY_APP_ID` is absent) while letting Amplify use its native Lambda adapter.

### 1.2 Merge `dev_phase2.2` → `main`

Amplify deploys from the `main` branch. All Phase 2.2 work (multi-tenant auth, platform_config controls, global concurrent cap, timezone standardisation, evaluation ceilings) is on `dev_phase2.2` and must be merged before the first Amplify deploy.

```bash
git checkout main
git merge dev_phase2.2
git push origin main
```

### 1.3 Run pending Supabase migrations

These SQL files exist in the repo but have not yet been run against the live Supabase project. Run them in this order via the Supabase SQL editor:

| File | What it does |
|---|---|
| `sql_migrations/migrations/add_platform_evaluation_ceilings.sql` | Seeds `max_evaluations_ceiling = 50` and `max_concurrent_evaluations_ceiling = 5` |
| `sql_migrations/migrations/add_global_concurrent_cap.sql` | Seeds `global_concurrent_runs_cap = 5` |

---

## Part 2 — IaC Prerequisites

Everything needed **before running any CloudFormation command**.

### 2.1 Tools (local machine)

Only the AWS CLI is required — no extra tooling for CloudFormation.

```bash
# Check AWS CLI is installed
aws --version   # needs 2.x

# Configure credentials
aws configure
# Prompts for: Access Key ID, Secret Access Key, region (us-east-1), output format (json)
```

### 2.2 IAM permissions

The IAM user configured in `aws configure` needs:
- `AdministratorAccess` (simplest for one-time deploy) **OR** scoped to:
  - `ec2:*`, `iam:*`, `amplify:*`, `secretsmanager:*`, `cloudformation:*`, `ssm:GetParameters` (for Ubuntu AMI lookup)

### 2.3 EC2 Key Pair

CloudFormation references an existing key pair by name — it does not create one. Create it first:

```bash
# Create key pair and save the private key locally
aws ec2 create-key-pair \
  --key-name jha-key \
  --query KeyMaterial \
  --output text \
  --region us-east-1 > jha-key.pem

chmod 400 jha-key.pem
```

The key pair name `jha-key` is what gets passed to the CloudFormation template as a parameter.

### 2.4 GitHub Personal Access Token (PAT)

Amplify needs read access to the GitHub repo to pull code on every push.

1. GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Generate a token with **`repo` scope**
3. Note it down — it is passed as a parameter to the Amplify CloudFormation template (marked `NoEcho: true` so it never appears in console output)

### 2.5 Sensitive environment variables in Secrets Manager

These values are **not placed in the CloudFormation templates**. Store them in Secrets Manager now so they're ready for the post-deploy steps.

```bash
# Run these before deploying — replace placeholder values with real ones
aws secretsmanager create-secret --name jha/supabase-url          --secret-string "https://xxx.supabase.co"     --region us-east-1
aws secretsmanager create-secret --name jha/supabase-anon-key     --secret-string "eyJ..."                       --region us-east-1
aws secretsmanager create-secret --name jha/supabase-service-role --secret-string "eyJ..."                       --region us-east-1
aws secretsmanager create-secret --name jha/pipeline-api-secret   --secret-string "$(openssl rand -hex 32)"      --region us-east-1
aws secretsmanager create-secret --name jha/session-cookie-secret --secret-string "$(openssl rand -base64 48)"   --region us-east-1
aws secretsmanager create-secret --name jha/llm-api-key           --secret-string "sk-ant-..."                   --region us-east-1
aws secretsmanager create-secret --name jha/apify-token           --secret-string "apify_api_..."               --region us-east-1
```

**Note down** the generated values for `jha/pipeline-api-secret` and `jha/session-cookie-secret` — these are needed in both the Amplify env vars and the EC2 `.env` file.

---

## Part 3 — CloudFormation Templates

### Structure

```
infra/
├── ec2.yaml       # Stack 1 — deploy first
└── amplify.yaml   # Stack 2 — deploy after ec2.yaml outputs are known
```

Two separate templates deployed in order. The Elastic IP output from `ec2.yaml` is passed as a parameter into `amplify.yaml`.

No S3 bucket, no bootstrapping, no compilation step — just YAML and the AWS CLI.

---

### Template 1: `infra/ec2.yaml`

**Parameters:**

| Parameter | Type | Description |
|---|---|---|
| `KeyPairName` | `AWS::EC2::KeyPair::KeyName` | Name of the existing key pair (`jha-key`) |
| `InstanceType` | `String` | Default: `t3.medium` |
| `UbuntuAmiId` | `AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>` | Default: `/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id` — CloudFormation resolves the latest Ubuntu 24.04 AMI at deploy time |

**Resources:**

| Resource | Type | Config |
|---|---|---|
| `JhaSG` | `AWS::EC2::SecurityGroup` | Ingress: TCP 22 (SSH, `0.0.0.0/0`), TCP 8001 (FastAPI, `0.0.0.0/0`). Egress: all. |
| `JhaInstanceRole` | `AWS::IAM::Role` | AssumedBy `ec2.amazonaws.com`. ManagedPolicy: `AmazonSSMManagedInstanceCore` |
| `JhaInstanceProfile` | `AWS::IAM::InstanceProfile` | Wraps `JhaInstanceRole` |
| `JhaInstance` | `AWS::EC2::Instance` | `t3.medium`, Ubuntu 24.04, 20 GB gp3 encrypted EBS, SSM profile, UserData bootstrap |
| `JhaEIP` | `AWS::EC2::EIP` | `Domain: vpc` |
| `JhaEIPAssoc` | `AWS::EC2::EIPAssociation` | Associates `JhaEIP` with `JhaInstance` |

**UserData (runs once on first boot):**
```bash
#!/bin/bash
set -e
apt-get update -y
apt-get install -y git python3.12 python3.12-venv python3-pip

# Clone repo
git clone https://github.com/bhargavram0211/job-hunt-agent.git /opt/job-hunt-agent
chown -R ubuntu:ubuntu /opt/job-hunt-agent

# Python venv + dependencies (run as ubuntu, not root)
cd /opt/job-hunt-agent
sudo -u ubuntu python3 -m venv .venv
sudo -u ubuntu .venv/bin/pip install -r requirements.txt

# Install and enable systemd service
cp /opt/job-hunt-agent/deployment/jha-api.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable jha-api
# Service is NOT started here — .env must be placed manually first
```

**Outputs:**

| Output | Value | Description |
|---|---|---|
| `ElasticIp` | `!Ref JhaEIP` | Pass this to `amplify.yaml` as `Ec2Ip` parameter |
| `InstanceId` | `!Ref JhaInstance` | Use with SSM Session Manager |

**Deploy command:**
```bash
aws cloudformation deploy \
  --template-file infra/ec2.yaml \
  --stack-name jha-ec2 \
  --parameter-overrides KeyPairName=jha-key \
  --capabilities CAPABILITY_NAMED_IAM \
  --region us-east-1

# Get the Elastic IP from the output
aws cloudformation describe-stacks \
  --stack-name jha-ec2 \
  --query "Stacks[0].Outputs[?OutputKey=='ElasticIp'].OutputValue" \
  --output text \
  --region us-east-1
```

---

### Template 2: `infra/amplify.yaml`

**Parameters:**

| Parameter | Type | Description |
|---|---|---|
| `GitHubOAuthToken` | `String` (NoEcho) | GitHub PAT with `repo` scope |
| `Ec2Ip` | `String` | Elastic IP from `ec2.yaml` output |
| `Repository` | `String` | Default: `https://github.com/bhargavram0211/job-hunt-agent` |

**Resources:**

| Resource | Type | Config |
|---|---|---|
| `JhaDashboard` | `AWS::Amplify::App` | Connected to GitHub via `OauthToken`. Platform: `WEB_COMPUTE` (SSR). Monorepo build spec with `appRoot: dashboard`. Non-sensitive env vars inline. |
| `JhaMainBranch` | `AWS::Amplify::Branch` | `BranchName: main`. `EnableAutoBuild: true`. |

**Non-sensitive env vars set in template** (sensitive ones go in Amplify console post-deploy):

| Key | Value |
|---|---|
| `NEXT_TELEMETRY_DISABLED` | `1` |
| `PIPELINE_API_URL` | `http://<Ec2Ip>:8001` |
| `ATS_DECISION_MODE` | `practical` |
| `ATS_PROOF_LAYER_ENABLED` | `true` |
| `NODE_ENV` | `production` |

**Build spec (monorepo — `appRoot: dashboard` tells Amplify the Next.js app is in the `dashboard/` subdirectory):**
```yaml
version: 1
applications:
  - frontend:
      phases:
        preBuild:
          commands:
            - npm ci
        build:
          commands:
            - npm run build
      artifacts:
        baseDirectory: .next
        files:
          - '**/*'
      cache:
        paths:
          - node_modules/**/*
    appRoot: dashboard
```

**Outputs:**

| Output | Value | Description |
|---|---|---|
| `AmplifyAppUrl` | `https://main.<AppId>.amplifyapp.com` | Dashboard URL |

**Deploy command:**
```bash
aws cloudformation deploy \
  --template-file infra/amplify.yaml \
  --stack-name jha-amplify \
  --parameter-overrides \
      GitHubOAuthToken=ghp_YOUR_TOKEN \
      Ec2Ip=<ElasticIp from ec2 stack> \
  --region us-east-1

# Get dashboard URL
aws cloudformation describe-stacks \
  --stack-name jha-amplify \
  --query "Stacks[0].Outputs[?OutputKey=='AmplifyAppUrl'].OutputValue" \
  --output text \
  --region us-east-1
```

---

## Part 4 — Post-Deploy Manual Steps

These cannot be automated via CloudFormation (secrets management boundary).

### 4.1 Create `.env` on EC2

Connect via SSM (no SSH key needed — IAM role handles auth):

```bash
# Get instance ID from stack output
INSTANCE_ID=$(aws cloudformation describe-stacks \
  --stack-name jha-ec2 \
  --query "Stacks[0].Outputs[?OutputKey=='InstanceId'].OutputValue" \
  --output text --region us-east-1)

aws ssm start-session --target $INSTANCE_ID --region us-east-1
```

Inside the session, create `/opt/job-hunt-agent/.env`:

```bash
sudo tee /opt/job-hunt-agent/.env > /dev/null << 'EOF'
SUPABASE_URL=<from jha/supabase-url>
SUPABASE_SERVICE_ROLE_KEY=<from jha/supabase-service-role>
APIFY_TOKEN=<from jha/apify-token>
LLM_PROVIDER=anthropic
LLM_MODEL=claude-sonnet-4-6
LLM_MAX_TOKENS=12000
LLM_TEMPERATURE=0
ANTHROPIC_API_KEY=<from jha/llm-api-key>
PIPELINE_API_SECRET=<from jha/pipeline-api-secret>
SESSION_COOKIE_SECRET=<from jha/session-cookie-secret>
ATS_DECISION_MODE=practical
ATS_PROOF_LAYER_ENABLED=true
EOF

sudo chmod 600 /opt/job-hunt-agent/.env
sudo chown ubuntu:ubuntu /opt/job-hunt-agent/.env
```

Start the service:

```bash
sudo systemctl start jha-api
sudo systemctl status jha-api

# Smoke test
curl http://localhost:8001/health
# Expected: {"status":"ok"}
```

### 4.2 Set sensitive env vars in Amplify console

AWS Amplify console → Apps → jha-dashboard → Hosting → Environment variables → Add variable:

| Key | Value (retrieve from Secrets Manager) |
|---|---|
| `SUPABASE_URL` | `aws secretsmanager get-secret-value --secret-id jha/supabase-url ...` |
| `SUPABASE_ANON_KEY` | `jha/supabase-anon-key` |
| `SUPABASE_SERVICE_ROLE_KEY` | `jha/supabase-service-role` |
| `PIPELINE_API_SECRET` | `jha/pipeline-api-secret` |
| `SESSION_COOKIE_SECRET` | `jha/session-cookie-secret` |

After saving → Amplify console → Deployments → Redeploy this version (or push a commit to `main`).

### 4.3 Smoke test end-to-end

1. Open the `AmplifyAppUrl` from stack outputs
2. Log in with a Supabase user account
3. Navigate to Settings → verify Apify + Pipeline config loads
4. Click "Run Pipeline" → verify 202 and a new entry in Run History
5. On EC2: `sudo journalctl -u jha-api -f` → confirm subprocess was spawned

---

## Security Notes

| Concern | Mitigation |
|---|---|
| FastAPI port 8001 is public | Bearer token (`PIPELINE_API_SECRET`) required on `POST /pipeline/run`. Only `GET /health` is unauthenticated. |
| `SUPABASE_SERVICE_ROLE_KEY` on EC2 | In `/opt/job-hunt-agent/.env` with `chmod 600`. Not in git, not in CloudFormation. |
| `SUPABASE_SERVICE_ROLE_KEY` in Amplify | Set via Amplify console (encrypted at rest). Never in CloudFormation templates or build logs. |
| GitHub PAT in `amplify.yaml` | Passed as `NoEcho: true` parameter — never appears in CloudFormation console or CLI output. |
| SSH to EC2 | SSM Session Manager enabled via IAM role — SSH port 22 can be removed from the security group after initial setup if SSM is sufficient. |
| Amplify dashboard access | Supabase email/password + HMAC-SHA256 signed session cookie. |

---

## Cost Estimate

| Resource | Monthly |
|---|---|
| EC2 `t3.medium` us-east-1 on-demand | ~$30.00 |
| EBS 20 GB gp3 | ~$1.60 |
| Elastic IP (associated) | Free |
| Amplify Hosting SSR (2–10 users) | Free tier (500K Lambda requests/month) |
| Secrets Manager (7 secrets) | ~$0.28 |
| Data transfer | ~$1.00 |
| **Total** | **~$33/month** |
