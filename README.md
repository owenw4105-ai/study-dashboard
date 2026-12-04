# Study Dashboard

A small web app for tracking study time and assignments: a study timer, a weekly goal with a 7-day chart, a task list with due dates, and per-course totals. The infrastructure is defined with Terraform and runs on Azure App Service (Node.js 22), with separate **dev** and **prod** environments built from the same code.

Your data stays in your browser (`localStorage`). Use **Export** and **Import** to back it up or move it between devices. There is no database and no accounts.

## Final project at a glance

| Rubric item | Where it is | Status |
|---|---|---|
| 1. App source code | `public/`, `server.js`, `package.json`, `test/` | Done. 18 automated tests pass (`npm test`). |
| 2. Terraform for Azure | repo root (`*.tf`, `environments/`) and `scripts/deploy.sh` | Written and validated. Deploy attempted 3 times; blocked by an F1 App Service quota of 0 (see "My deployment notes"). |
| 3. Terraform for AWS (written, not deployed) | `aws/` | Written and validated (`terraform validate` passes). Not deployed. |
| 4. Terraform for GCP (written, not deployed) | `gcp/` | Written and validated (`terraform validate` passes). Not deployed. |
| 5. README and/or commented code | this file, plus a header comment and inline comments in every `main.tf` | Done. |

The places I am least sure the code will work are listed under **Known gaps and what I'm unsure about** below.

## What's in the repo

```
aws/               Terraform for AWS (Elastic Beanstalk)
gcp/               Terraform for Google Cloud (Cloud Run)
Dockerfile         Used by the Google Cloud deploy
public/            The front end (HTML, CSS, JS). logic.js holds the testable logic.
server.js          Tiny Node server: serves public/, plus GET /healthz
test/              Unit tests for the logic and the server (node:test, no dependencies)
scripts/deploy.sh      Azure: zips the app and deploys it to the web app Terraform created
scripts/deploy-gcp.sh  Google Cloud: builds and deploys to the Cloud Run service
*.tf               Terraform for Azure (the root folder): providers, variables, resources, outputs
environments/      dev.tfvars and prod.tfvars (the only differences between environments)
```

## Run it locally

Needs Node 22 or newer. There are no packages to install.

```bash
npm test        # 18 tests
npm start       # http://localhost:8080
```

## What Terraform builds

Per environment (named `<abbreviation>-studyow-<env>`): a resource group, a Log Analytics workspace, Application Insights, a Linux App Service plan, the web app (Node 22), and a storage account. Azure SQL and PostgreSQL exist in the code but are **off** (`enable_sql` and `enable_postgres` are `false`); this app does not use a database. Globally unique names get a random 5-character suffix.

| | dev | prod |
|---|---|---|
| App Service plan | F1 (free) | B1 (paid, small) |
| Always On | off | on |

A safety check stops the plan if the workspace and the `.tfvars` file don't match.

## Check the Terraform locally (no Azure sign-in)

```bash
terraform fmt
terraform init
terraform validate
```

Commit `.terraform.lock.hcl` after `init`. Never commit state files (`.gitignore` already excludes them).

## Deploy

Before you start, set your region in **both** `environments/*.tfvars`. The default `centralus` is only a placeholder; Azure for Students limits which regions you can use. To find your allowed list, open the Azure portal, then **Policy, Assignments**, and look at "Allowed resource deployment regions". Use one short region name from it (for example `centralus`). Deploying to a region that isn't on the list fails with `RequestDisallowedByAzure`. Azure for Students gives $100 of credit and disables the subscription when it runs out, so check what's left on the Azure Sponsorships portal.

```bash
az login
export ARM_SUBSCRIPTION_ID="<your subscription id>"   # az account show --query id -o tsv

# dev first
az account set --subscription "Azure for Students"   # use the exact name shown by: az account list -o table
terraform workspace new dev          # first time only; later: terraform workspace select dev
terraform workspace show             # must print: dev
terraform plan  -var-file=environments/dev.tfvars -out=dev.tfplan
terraform apply dev.tfplan
./scripts/deploy.sh

# open the URL it prints, and check /healthz shows "environment":"dev"
```

When dev works, promote to prod the same way:

```bash
terraform workspace new prod         # first time only; later: terraform workspace select prod
terraform workspace show             # must print: prod
terraform plan  -var-file=environments/prod.tfvars -out=prod.tfplan
terraform apply prod.tfplan
./scripts/deploy.sh
```

Always read the plan before applying. In the dev plan, no resource name should mention `prod`. A saved plan goes stale if anything changes before you apply it (Terraform says "Saved plan is stale"); just make a new one. The first apply is slow because Azure registers services, and the first page load after a deploy can take 30 seconds or more. To change the app later, edit the code and run `./scripts/deploy.sh` again in the right workspace. You only need to re-run `terraform apply` when the infrastructure changes.

### If something fails

- **"Region not allowed" or a policy error:** pick a different region in the `.tfvars` file.
- **"MissingSubscriptionRegistration":** register the provider, for example `az provider register --namespace Microsoft.Insights` (also `Microsoft.OperationalInsights` and `Microsoft.Web`), wait a minute, and re-apply.
- **F1 quota errors:** some subscriptions allow only one free plan per region. Try another region, or use `B1` for dev.
- **A page shows the default Azure placeholder:** the code hasn't been deployed yet. Run `./scripts/deploy.sh`. Logs are under the web app's **Log stream** in the portal.
- **Workspace mismatch error:** run `terraform workspace select <env>` to match the `.tfvars` file you passed.
- **`RequestDisallowedByAzure`:** the region isn't on your subscription's allowed list. Pick one from the portal's Policy page.
- **Quota errors:** try another allowed region. Quota is separate for F1 (dev) and B1 (prod).
- **Missing `subscription_id`:** the `ARM_SUBSCRIPTION_ID` export only lasts for one terminal window, so run it again in a new one.
- **`AADSTS` login errors:** run `az logout`, then `az login` with the university account (or `az login --use-device-code` if the browser fails).
- **"Application Error" page:** wait a minute and refresh. If it stays, check that `package.json` and `server.js` are at the top level of the zip (not inside a folder), then redeploy.

## Clean up

```bash
terraform workspace select dev
terraform destroy -var-file=environments/dev.tfvars
```

Repeat for prod. The prod plan (B1) bills hourly against your credit while it exists, so destroy it when you're done. If you lose the Terraform state (it lives only on your computer), delete the resource groups directly instead: `az group delete --name rg-studyow-dev --yes` and the same for `rg-studyow-prod`, then confirm with `az group list -o table`. Leave helper groups such as `NetworkWatcherRG` alone.

## Other clouds: AWS and Google Cloud

The same app can run on AWS or Google Cloud. Each folder is a separate Terraform project with the same dev/prod workspace pattern and `environments/dev.tfvars` / `prod.tfvars`. Run the commands from inside that folder.

### AWS (`aws/`): Elastic Beanstalk, Node.js 22, one instance

Sign in with the AWS CLI (`aws configure` or `aws sso login`), set your region in the `.tfvars` files, then:

```bash
cd aws
terraform init
terraform workspace new dev          # first time only
terraform plan  -var-file=environments/dev.tfvars
terraform apply -var-file=environments/dev.tfvars
```

`apply` also uploads the app, so there is no separate deploy step. After you change the app code, run `apply` again and Terraform publishes a new version. The URL is plain HTTP (a single-instance environment has no certificate). The account needs a default VPC in the region; if `apply` complains about one, run `aws ec2 create-default-vpc`. Cost: the instance (t3.micro in dev, t3.small in prod) is billed while it exists, so run `terraform destroy` when you're done.

### Google Cloud (`gcp/`): Cloud Run

Install the `gcloud` CLI, create a project with billing enabled, then:

```bash
gcloud auth login
gcloud auth application-default login
# put your project ID in gcp/environments/*.tfvars (project_id)
cd gcp
terraform init
terraform workspace new dev          # first time only
terraform plan  -var-file=environments/dev.tfvars
terraform apply -var-file=environments/dev.tfvars
../scripts/deploy-gcp.sh
```

Terraform creates the service with a placeholder image; `deploy-gcp.sh` builds the real app with Cloud Build and deploys it, and Terraform ignores the image afterwards. Dev scales to zero (the first load after idle is slower); prod keeps one instance warm. The service is public (`allUsers` can invoke it); if your organization blocks that, remove the `google_cloud_run_v2_service_iam_member` resource.

## Concepts this project uses

| Idea | How it shows up here |
|---|---|
| Infrastructure as Code | Every cloud resource is described in `.tf` text files, so the environment can be rebuilt or deleted from code instead of portal clicks. |
| Declarative | The files say what should exist, not the steps. `terraform plan` compares that to reality and shows the difference before anything changes. |
| Provider | A plugin that talks to one platform: `azurerm`, `aws` or `google`, plus helpers (`random`, `archive`). Versions are pinned (`~> 4.0` and so on) so a new major version can't break the code silently. |
| Resource, variable, output | A resource is one thing to build. Variables (`variables.tf`) are inputs, outputs (`outputs.tf`) are values printed afterwards, such as the site URL. |
| State | Terraform's record of what it built. It can contain passwords, so `*.tfstate` is in `.gitignore` and is never committed. |
| Workspaces and `.tfvars` | One set of code builds two environments. The workspace keeps separate state for dev and prod, and `environments/dev.tfvars` / `prod.tfvars` hold the differences (the Azure plan is F1 in dev and B1 in prod). |
| Safety check | A `precondition` on the first resource fails the plan if the workspace and the `.tfvars` file disagree, so a prod plan can't run with dev settings. |
| `count`, `for_each`, `dynamic` | Optional pieces (the Azure databases) are created zero or one times from a boolean variable, and the SQL and PostgreSQL blocks stay off for this app. |
| Random suffix | Web app, storage and bucket names must be globally unique, so a short random suffix is added to avoid collisions. |
| Infrastructure vs application code | On Azure and GCP, Terraform builds the infrastructure and a script (`scripts/deploy.sh`, `scripts/deploy-gcp.sh`) ships the code. On AWS, Terraform also uploads the code (zip to S3 to a Beanstalk version). Both styles are common, and each has trade-offs. |

## The same app on three clouds

| Need | Azure (root) | AWS (`aws/`) | Google Cloud (`gcp/`) |
|---|---|---|---|
| Grouping and naming | Resource group | Tags on every resource (no group concept) | Project, plus labels |
| Runs the Node app | App Service plan and Linux web app | Elastic Beanstalk application and environment (one EC2 instance) | Cloud Run service (serverless containers) |
| Environment size | `F1` dev, `B1` prod | `t3.micro` dev, `t3.small` prod | Scale to zero in dev, one warm instance in prod |
| Where the code comes from | Zip pushed by `az webapp deploy` | Zip uploaded to a private S3 bucket by Terraform | Container built from the `Dockerfile` by Cloud Build |
| Permissions | Managed by the platform | IAM role and instance profile for the instance | `allUsers` gets the `run.invoker` role so the site is public |
| Logs and monitoring | Log Analytics and Application Insights (in Terraform) | CloudWatch, built into Beanstalk | Cloud Logging, built into Cloud Run |
| Public URL | `https://<name>.azurewebsites.net` | `http://<name>.<region>.elasticbeanstalk.com` (HTTP only) | `https://<name>-<id>.<region>.run.app` |

## Known gaps and what I'm unsure about

Read this section first if something fails.

**What was and was not checked.** `terraform init` and `terraform validate` were run successfully on the Azure, AWS and GCP code (Terraform v1.17.3). For Azure, `terraform plan` succeeded (7 resources), but `terraform apply` failed three times: the App Service plan was blocked by an F1 App Service quota of 0 on the subscription. The details are in "My deployment notes". The resources created before that failure were destroyed each time. The AWS and GCP code was never planned or applied, as the assignment allows, so provider-side problems in those folders (permissions, quotas, organization policies) are still untested.

**Azure (root folder)**
- Azure for Students limits regions and tiers. The region is set to `northcentralus` in both `environments/dev.tfvars` and `environments/prod.tfvars`, because the class subscription's policy allows it. Allowed regions vary by subscription, so before deploying, check the "Allowed resource deployment regions" assignment (Azure portal: Policy → Assignments) and use one of those. A "region not allowed" or quota error means picking another region in both `.tfvars` files, and `F1` may need to become `B1` if free plans are blocked.
- New subscriptions sometimes need resource providers registered (`Microsoft.Web`, `Microsoft.Insights`, `Microsoft.OperationalInsights`) before `apply` works.
- The storage account and the Application Insights connection string come from the class guide's template. This app does not use either, so they are provisioned but idle.
- Not tested: the deployed app running on Azure. Locally it runs with `npm start` and its tests pass.

**AWS (`aws/`, not deployed)**
- The platform is looked up by a regular expression for "Amazon Linux 2023 ... Node.js 22". If AWS renames platforms, that lookup returns nothing and `plan` fails.
- Newer AWS accounts have rules about launch configurations versus launch templates in Elastic Beanstalk. I used the settings I believe still apply, and I am not certain they do for every account.
- It assumes a default VPC exists in the region. It is HTTP only, because a single instance has no load balancer to hold a certificate.
- The zip is built from text files only (`content = file(...)`). That is fine for this app and would break if binary files such as images were added.

**Google Cloud (`gcp/`, not deployed)**
- Needs a project with billing enabled and the project ID in both `.tfvars` files.
- `deletion_protection` on the Cloud Run resource needs a recent provider (6.x). An older provider rejects it.
- The public `allUsers` setting can be blocked by an organization policy.
- `gcloud run deploy --source` uses Cloud Build, which in newer projects often fails on a missing permission for the build service account. That is the most likely snag after `apply` succeeds.

**The app**
- Data is stored only in the browser (`localStorage`), so nothing is shared between devices or users. That is deliberate to keep the infrastructure small, but it means the cloud resources do more than the app needs.
- The site is public and has no login. With no server-side data, the risk is low.

## My deployment notes (fill in before submitting)

- [x] Root folder: `terraform init` / `terraform validate` result: Success! The configuration is valid. (Terraform v1.17.3, 2026-12-04)
- [x] `aws/`: `terraform init` / `terraform validate` result: Success! The configuration is valid. (Terraform v1.17.3, 2026-12-04)
- [x] `gcp/`: `terraform init` / `terraform validate` result: Success! The configuration is valid. (Terraform v1.17.3, 2026-12-04)
- [x] Azure dev deployed? **No.** I tried three times, each with a fresh `dev` workspace plan of 7 resources (resource group, Log Analytics workspace, Application Insights, App Service plan F1, Linux web app, storage account, random suffix):
  1. `canadacentral` on my Azure for Students subscription
  2. `francecentral` on my Azure for Students subscription
  3. `northcentralus` on the class subscription

  Each region was taken from the subscription's "Allowed resource deployment regions" policy. All three attempts failed at the same resource, `azurerm_service_plan.asp` (`asp-studyow-dev`), with this error:

  ```
  Error: creating App Service Plan ... Server Farm Name: "asp-studyow-dev"):
  performing CreateOrUpdate: unexpected status 401 (401 Unauthorized)
  "Operation cannot be completed without additional quota.
  Current Limit (F1 App Service instances): 0
  Current Usage: 0
  Amount required for this deployment (F1 App Service instances): 1"
  ExtendedCode 70007
  ```

  The cause is an App Service quota of 0 for F1, set per subscription and per region. It is not a Terraform bug. The plan was valid, and the resources before the App Service plan (resource group, Log Analytics, Application Insights, storage account) were created successfully every time. I tried to request a quota increase in the Azure portal (Quotas → App Service), but the portal would not let me submit the request. Because of this, `scripts/deploy.sh` was never run and there is no live URL.
- [x] Azure resources destroyed (`terraform destroy -var-file=environments/dev.tfvars`) on: 2026-12-04, after each failed attempt. Each destroy reported "Destroy complete! Resources: 5 destroyed." Afterwards `terraform state list` was empty, `az group exists --name rg-studyow-dev` returned `false`, and no `studyow` resource groups were left. Prod was never deployed.
- [x] AWS (`aws/`) and GCP (`gcp/`): the Terraform is written and passes `terraform validate`, but it was not deployed, as the assignment allows.

## How AI was used

I used Claude (Anthropic's AI assistant) throughout this project. I chose the app (a study dashboard) and the clouds, and gave it the class Terraform guide and this assignment. Claude wrote the app, the tests, the Terraform for all three clouds, the deploy scripts and the first draft of this README. In its own sandbox it ran the unit tests, a browser-style smoke test of the page, `terraform fmt` and static reference checks. That sandbox could not reach any cloud or provider registry. Later, working on my own machine, I ran `terraform init` and `terraform validate` successfully on the Azure, AWS and GCP code. The Azure `terraform plan` succeeded, and `terraform apply` failed three times on an App Service quota of 0 (see "My deployment notes"). The AWS and GCP code was never planned or applied, as the assignment allows.

In my own words (fill in):

- What I asked the AI to do, and what I changed or corrected: _______
- One Terraform idea I can now explain without the AI (state, workspaces, `count`, outputs, preconditions): _______
- Something the AI got wrong or I couldn't verify, and how I handled it: _______
- What I would do differently next time: _______

## Submitting

```bash
git config --global user.name "Your Name"          # only if git says "Author identity unknown"
git config --global user.email "you@example.com"   # use the email on your GitHub account
git init                                  # skip if the folder is already a repository
git add .
git status                                # confirm no .tfstate, .tfplan or .terraform/ files are listed
git commit -m "Final project: study dashboard with multi-cloud Terraform"
gh repo create study-dashboard --private --source=. --push
```

Then add your instructor as a collaborator (repository **Settings, Collaborators**), or make the repo public, and submit the link. A zip of the project folder also works. The class GitHub guide's flow (create an empty repository on GitHub, clone it, put the project in it, then `git branch -M main` and `git push -u origin main`) gets to the same place.

## Notes

- The deploy steps follow the class guides "Azure for Students: Deploying with the CLI" and "GitHub: Push and Pull Request".
- The Azure Terraform follows the structure of the class guide "Terraform on Azure: Building a Web App with Dev and Prod Environments". The changes: the project name is `studydash`, the web app starts with `npm start`, and FTP is disabled with TLS 1.2 as the minimum.
- The app sends a strict Content-Security-Policy and has no third-party scripts or fonts.
