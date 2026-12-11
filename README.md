# Study Dashboard

The Study Dashboard is a small web app for tracking study time and assignments. It includes a study timer, a weekly goal with a 7-day chart, a task list with due dates, and per-course totals. The infrastructure is defined with Terraform and runs on Azure App Service (Node.js 22), with separate **dev** and **prod** environments built from the same code. The same app is also written in Terraform for AWS and Google Cloud.

Your data stays in your browser (`localStorage`). Use **Export** and **Import** to back it up or move it between devices. There is no database and no accounts.

## Final project at a glance

The places I am least sure the code will work are listed under **Known gaps and what I'm unsure about** below.

| Rubric item | Where it is | Status |
|---|---|---|
| 1. App source code | `public/`, `server.js`, `package.json`, `test/` | Done. 18 automated tests pass (`npm test`). |
| 2. Terraform for Azure | repo root (`*.tf`, `environments/`) and `scripts/deploy.sh` | Written and validated. Deploy attempted 3 times; blocked by an F1 App Service quota of 0 (see "My deployment notes"). |
| 3. Terraform for AWS (written, not deployed) | `aws/` | Written and validated (`terraform validate` passes). Not deployed. |
| 4. Terraform for GCP (written, not deployed) | `gcp/`, `Dockerfile`, `scripts/deploy-gcp.sh` | Written and validated (`terraform validate` passes). Not deployed. |
| 5. README and/or commented code | this file, plus a header comment and inline comments in every `main.tf` | Done. |

## Run it locally

Needs Node 22 or newer. There are no packages to install. The server (`server.js`) serves `public/` and a `GET /healthz` check.

```bash
npm test        # 18 tests
npm start       # http://localhost:8080
```

## Deploy to Azure

For each environment, Terraform creates: a resource group, a Log Analytics workspace, Application Insights, a Linux App Service plan (F1 in dev; B1 with Always On in prod), the web app (Node 22) and a storage account. Resources are named `<abbreviation>-studyow-<env>`, with a random 5-character suffix where a name must be unique worldwide. Azure SQL and PostgreSQL are in the code but turned off (`enable_sql` and `enable_postgres` are `false`). A precondition stops the plan if the workspace and the `.tfvars` file don't match.

The region is set to `northcentralus` in both `environments/*.tfvars`, because the class subscription allows it. Allowed regions vary from one Azure for Students subscription to another. Check yours first in the Azure portal under Policy → Assignments → "Allowed resource deployment regions". Use the dev workspace first. To promote to prod, repeat the steps with `prod` and `prod.tfvars`. Read the plan before applying: no resource name in a dev plan should mention `prod`. `deploy.sh` ships the app code. Run it again after a code change; run `apply` again only when the infrastructure changes. The first page load can take 30 seconds or more.

```bash
az login && az account set --subscription "<subscription name or id>"
export ARM_SUBSCRIPTION_ID="$(az account show --query id -o tsv)"   # once per terminal window
terraform init && terraform validate
terraform workspace new dev                      # later: terraform workspace select dev
terraform plan -var-file=environments/dev.tfvars -out=dev.tfplan
terraform apply dev.tfplan
./scripts/deploy.sh                              # then check <url>/healthz shows "environment":"dev"
terraform destroy -var-file=environments/dev.tfvars   # clean up; prod (B1) bills hourly
```

Commit `.terraform.lock.hcl`. Never commit state or plan files; `.gitignore` already excludes them. If the state is lost, delete the resource groups directly: `az group delete --name rg-studyow-dev --yes`, then the same for `rg-studyow-prod`. Leave helper groups such as `NetworkWatcherRG` alone.

### If something fails

- **Region or quota errors** (`RequestDisallowedByAzure`, "region not allowed", F1 or B1 quota): pick another allowed region in both `.tfvars` files, or switch dev to `B1`. F1 and B1 quotas are separate and set per region.
- **`MissingSubscriptionRegistration`:** run `az provider register --namespace Microsoft.Web`, and the same for `Microsoft.Insights` and `Microsoft.OperationalInsights`. Wait a minute, then apply again.
- **Sign-in, subscription or workspace errors:** for a missing `subscription_id`, run the `ARM_SUBSCRIPTION_ID` export again in the new terminal. For `AADSTS` errors, run `az logout`, then `az login` (or `az login --use-device-code`). For a workspace mismatch, run `terraform workspace select <env>`. For "Saved plan is stale", make a new plan.
- **Placeholder page or "Application Error":** the code isn't deployed yet, or is still starting. Run `./scripts/deploy.sh`, wait a minute, and check **Log stream** in the portal. `package.json` and `server.js` must be at the top level of the zip.

## AWS and Google Cloud

**AWS (`aws/`): Elastic Beanstalk, one instance.** Sign in with `aws configure` or `aws sso login`, and set the region in the `.tfvars` files. `apply` also uploads the app, so there is no separate deploy step; apply again after a code change. The URL is HTTP only, and the region needs a default VPC (`aws ec2 create-default-vpc`). The instance (t3.micro in dev, t3.small in prod) is billed while it exists.

**Google Cloud (`gcp/`): Cloud Run.** Needs the `gcloud` CLI, a project with billing enabled, and that project's ID as `project_id` in both `.tfvars` files. Terraform creates the service with a placeholder image; `deploy-gcp.sh` then builds the real app with Cloud Build and deploys it. Dev scales to zero, and prod keeps one instance warm. The service is public (`allUsers`). If your organization blocks that, remove the `google_cloud_run_v2_service_iam_member` resource. Each folder is a separate Terraform project with the same dev/prod workspace pattern and its own `environments/*.tfvars`; run the commands from inside the folder.

```bash
cd aws && terraform init && terraform workspace new dev
terraform apply -var-file=environments/dev.tfvars

gcloud auth login && gcloud auth application-default login
cd gcp && terraform init && terraform workspace new dev
terraform apply -var-file=environments/dev.tfvars && ../scripts/deploy-gcp.sh
```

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

**What was and was not checked.** `terraform init` and `terraform validate` were run successfully on the Azure, AWS and GCP code (Terraform v1.17.3). For Azure, `terraform plan` succeeded (7 resources), but `terraform apply` failed three times: the App Service plan was blocked by an F1 App Service quota of 0 on the subscription. The details are in "My deployment notes". The resources created before that failure were destroyed each time. The AWS and GCP code was never planned or applied, as the assignment allows, so provider-side problems in those folders (permissions, quotas, organization policies) are still untested.

**Azure (root folder)**
- Region and tier limits vary by subscription. The code uses `northcentralus`, and F1 quota was 0 on both subscriptions I tried, so the deployed app has never run on Azure. Locally it runs with `npm start` and its tests pass.
- The storage account and the Application Insights connection string come from the class guide's template. This app doesn't use either, so they exist but sit idle.

**AWS (`aws/`, not deployed)**
- The platform is looked up by a regular expression for "Amazon Linux 2023 ... Node.js 22". If AWS renames platforms, that lookup returns nothing and `plan` fails.
- Newer accounts have rules about launch configurations versus launch templates in Elastic Beanstalk. I'm not certain the settings I used apply to every account.
- The zip is built from text files only (`content = file(...)`). That works for this app but would break if binary files such as images were added.

**Google Cloud (`gcp/`, not deployed)**
- `deletion_protection` on the Cloud Run resource needs a recent provider (6.x); an older provider rejects it. The public `allUsers` setting can be blocked by an organization policy.
- `gcloud run deploy --source` uses Cloud Build, which in newer projects often fails because the build service account is missing a permission. That is the most likely problem after `apply` succeeds.

**The app**
- Data is stored only in the browser, so nothing is shared between devices or users. That keeps the infrastructure small, but it means the cloud resources do more than the app needs. The site is public and has no login; with no server-side data, the risk is low.

## My deployment notes

- [x] `terraform init` / `terraform validate`: "Success! The configuration is valid." in the root folder (Azure), `aws/` and `gcp/` (Terraform v1.17.3, 2026-12-04).
- [x] Azure dev deployed? **No.** I tried three times. Each attempt used a valid 7-resource dev plan, with the region taken from that subscription's allowed-region policy: `canadacentral` and `francecentral` on my Azure for Students subscription, then `northcentralus` on the class subscription. All three failed at `azurerm_service_plan.asp` (`asp-studyow-dev`):

  ```
  performing CreateOrUpdate: unexpected status 401 (401 Unauthorized)
  "Operation cannot be completed without additional quota.
  Current Limit (F1 App Service instances): 0"  (ExtendedCode 70007)
  ```

  The cause is an App Service quota of 0 for F1, set per subscription and per region. It is not a Terraform bug: the resources before the App Service plan (resource group, Log Analytics, Application Insights, storage account) were created successfully every time. I tried to request a quota increase in the Azure portal (Quotas → App Service), but the portal would not let me submit it. Because of this, `scripts/deploy.sh` never ran and there is no live URL.
- [x] Azure resources destroyed: 2026-12-04, after each attempt. Each `terraform destroy -var-file=environments/dev.tfvars` reported "Destroy complete! Resources: 5 destroyed." Afterwards the state was empty, `az group exists --name rg-studyow-dev` returned `false`, and no `studyow` resource groups were left. Prod was never deployed.
- [x] AWS (`aws/`) and GCP (`gcp/`): written and validated, but not deployed, as the assignment allows.

## How AI was used

I used Claude (Anthropic's AI assistant) throughout this project. I chose the app (a study dashboard) and the clouds, and gave it the class Terraform guide. Claude helped to write the app, the tests, the Terraform for all three clouds, the deploy scripts and the first draft of this README and get everything properly into GitHub. In its own sandbox it ran the unit tests, a browser-style smoke test of the page, `terraform fmt` and static reference checks. That sandbox could not reach any cloud or provider registry. Later, working on my own machine, I ran `terraform init` and `terraform validate` successfully on the Azure, AWS and GCP code. The Azure `terraform plan` succeeded, and `terraform apply` failed three times on an App Service quota of 0 (see "My deployment notes"). The AWS and GCP code was never planned or applied, as the assignment allows.

I mainly needed help making sure that everything was terraformed properly, along with writing the scripts to deploy to other apps. I also had it help design and create the study time application. I spent a lot of time correcting and changing the UI of the app to my liking. I think workspaces are the thing I've learned the most about this semester! Especially with my outside work I have had to use and understand how the workspaces use for just about every project I have worked on. I was having issues trying to actually deploy the app using the resources, and I still have not been able to figure out what I was doing wrong to try to deploy the app even with the help of AI. Next time I would want to spend more time working on the backend features, because some of them I could not get the way I envisioned them whenever I was designing the app.
