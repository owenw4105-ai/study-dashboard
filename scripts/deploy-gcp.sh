#!/usr/bin/env bash
# Build and deploy the app to the Cloud Run service Terraform created.
# Run from the gcp/ folder after `terraform apply` in the matching workspace:
#   ../scripts/deploy-gcp.sh
set -euo pipefail

command -v gcloud >/dev/null || { echo "Google Cloud CLI (gcloud) is required"; exit 1; }

SERVICE=$(terraform output -raw web_app_name)
REGION=$(terraform output -raw region)
PROJECT=$(terraform output -raw project_id)
ROOT=$(cd "$(dirname "$0")/.." && pwd)

# Stage only the app files so Terraform files and state are never uploaded.
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -r "$ROOT/package.json" "$ROOT/server.js" "$ROOT/public" "$ROOT/Dockerfile" "$STAGE/"

echo "Deploying to $SERVICE in $PROJECT ($REGION)"
gcloud run deploy "$SERVICE" --source "$STAGE" --region "$REGION" --project "$PROJECT" --quiet

echo "Done: $(terraform output -raw web_app_url)"
echo "Health check: $(terraform output -raw web_app_url)/healthz"
