terraform {
  required_version = ">= 1.6"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}

# Credentials are NOT written here. Run `gcloud auth application-default login`
# once and the provider picks them up.
provider "google" {
  project = var.project_id
  region  = var.region
}
