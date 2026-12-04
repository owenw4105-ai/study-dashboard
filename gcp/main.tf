# ---------------------------------------------------------------------------
# Google Cloud version of the study dashboard (WRITTEN, NOT DEPLOYED).
#
# Same app and same dev/prod workspace pattern as the Azure Terraform in the
# repo root, mapped onto Cloud Run (serverless containers):
#   Azure resource group      -> the GCP project (passed in as project_id)
#   App Service plan + app    -> one Cloud Run service
#   zip deployed by a script  -> container built from the Dockerfile by
#                                scripts/deploy-gcp.sh (Cloud Build)
#
# Terraform creates the service with Google's placeholder image and then
# ignores the image field, so the deploy script and Terraform don't fight.
#
# Things I am unsure about, since init/plan were never run (README "Known gaps"):
#   1. deletion_protection needs a recent google provider (6.x).
#   2. allUsers access can be blocked by an organization policy.
#   3. Cloud Build often needs an extra permission on newer projects.
# ---------------------------------------------------------------------------

locals {
  name = "${var.project}-${var.environment}"

  labels = {
    project     = var.project
    environment = var.environment
    managed_by  = "terraform"
  }
}

# ---------------------------------------------------------------------------
# APIs the deployment needs. Cloud Build and Artifact Registry are used by
# `gcloud run deploy --source` (see scripts/deploy-gcp.sh).
# ---------------------------------------------------------------------------

resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",
    "cloudbuild.googleapis.com",
    "artifactregistry.googleapis.com",
  ])

  service            = each.value
  disable_on_destroy = false

  lifecycle {
    precondition {
      condition     = terraform.workspace == var.environment
      error_message = "Workspace and environment do not match. Run 'terraform workspace select ${var.environment}' or use the matching .tfvars file."
    }
  }
}

# ---------------------------------------------------------------------------
# Cloud Run service
#
# Terraform creates the service with Google's public "hello" placeholder image.
# scripts/deploy-gcp.sh then builds and deploys the real app, so Terraform
# ignores later changes to the image instead of reverting them.
# ---------------------------------------------------------------------------

resource "google_cloud_run_v2_service" "app" {
  name                = "app-${local.name}"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false
  labels              = local.labels

  template {
    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }

    containers {
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      env {
        name  = "ENVIRONMENT"
        value = var.environment
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [google_project_service.apis]
}

# Make the site reachable by anyone with the link. If your organization blocks
# allUsers, remove this resource and grant access to specific people instead.
resource "google_cloud_run_v2_service_iam_member" "public" {
  project  = google_cloud_run_v2_service.app.project
  location = google_cloud_run_v2_service.app.location
  name     = google_cloud_run_v2_service.app.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}
