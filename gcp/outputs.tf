output "web_app_name" {
  value = google_cloud_run_v2_service.app.name
}

output "web_app_url" {
  value = google_cloud_run_v2_service.app.uri
}

output "region" {
  value = var.region
}

output "project_id" {
  value = var.project_id
}
