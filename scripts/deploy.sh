#!/usr/bin/env bash
# Package the app and deploy it to the web app that Terraform created.
# Run from the project root, after `terraform apply` in the matching workspace:
#   ./scripts/deploy.sh
set -euo pipefail

command -v zip >/dev/null || { echo "zip is required"; exit 1; }
command -v az  >/dev/null || { echo "Azure CLI (az) is required"; exit 1; }

APP_NAME=$(terraform output -raw web_app_name)
RG_NAME=$(terraform output -raw resource_group_name)
WORKSPACE=$(terraform workspace show)

echo "Deploying to $APP_NAME in $RG_NAME (workspace: $WORKSPACE)"

rm -f app.zip
zip -rq app.zip package.json server.js public
az webapp deploy --resource-group "$RG_NAME" --name "$APP_NAME" --src-path app.zip --type zip --subscription "$ARM_SUBSCRIPTION_ID"
rm -f app.zip

echo "Done: $(terraform output -raw web_app_url)"
echo "Health check: $(terraform output -raw web_app_url)/healthz"
