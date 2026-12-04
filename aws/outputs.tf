output "web_app_url" {
  description = "HTTP only: a single-instance Beanstalk environment has no certificate."
  value       = "http://${aws_elastic_beanstalk_environment.env.cname}"
}

output "application_name" {
  value = aws_elastic_beanstalk_application.app.name
}

output "environment_name" {
  value = aws_elastic_beanstalk_environment.env.name
}

output "bundle_bucket" {
  value = aws_s3_bucket.bundles.id
}
