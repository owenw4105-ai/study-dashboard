# ---------------------------------------------------------------------------
# AWS version of the study dashboard (WRITTEN, NOT DEPLOYED).
#
# Same app and same dev/prod workspace pattern as the Azure Terraform in the
# repo root, mapped onto Elastic Beanstalk (one EC2 instance, no load balancer):
#   Azure resource group      -> tags on every resource
#   App Service plan + app    -> Beanstalk application + environment
#   zip deployed by a script  -> zip uploaded to S3 by Terraform itself
#
# Difference worth noticing: here Terraform also ships the application code.
# On Azure and GCP a separate script does that.
#
# Things I am unsure about, since init/plan were never run (README "Known gaps"):
#   1. The regex that finds the Node.js 22 platform may stop matching.
#   2. Launch configuration vs launch template rules on newer AWS accounts.
#   3. Assumes a default VPC exists in the region.
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Naming
# ---------------------------------------------------------------------------

resource "random_string" "suffix" {
  length  = 5
  upper   = false
  special = false
}

locals {
  name   = "${var.project}-${var.environment}"
  suffix = random_string.suffix.result
}

# ---------------------------------------------------------------------------
# App bundle: zip package.json, server.js and public/ from the project root
# ---------------------------------------------------------------------------

data "archive_file" "app" {
  type        = "zip"
  output_path = "${path.module}/app.zip"

  source {
    content  = file("${path.module}/../package.json")
    filename = "package.json"
  }

  source {
    content  = file("${path.module}/../server.js")
    filename = "server.js"
  }

  dynamic "source" {
    for_each = fileset("${path.module}/../public", "**")
    content {
      content  = file("${path.module}/../public/${source.value}")
      filename = "public/${source.value}"
    }
  }
}

# ---------------------------------------------------------------------------
# S3 bucket that holds the uploaded bundles (private)
# ---------------------------------------------------------------------------

resource "aws_s3_bucket" "bundles" {
  bucket        = "${local.name}-bundles-${local.suffix}"
  force_destroy = true

  lifecycle {
    precondition {
      condition     = terraform.workspace == var.environment
      error_message = "Workspace and environment do not match. Run 'terraform workspace select ${var.environment}' or use the matching .tfvars file."
    }
  }
}

resource "aws_s3_bucket_public_access_block" "bundles" {
  bucket                  = aws_s3_bucket.bundles.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_object" "bundle" {
  bucket = aws_s3_bucket.bundles.id
  key    = "app-${data.archive_file.app.output_md5}.zip"
  source = data.archive_file.app.output_path
  etag   = data.archive_file.app.output_md5
}

# ---------------------------------------------------------------------------
# IAM: the role the Beanstalk EC2 instance runs as
# ---------------------------------------------------------------------------

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "instance" {
  name               = "role-${local.name}-${local.suffix}"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "web_tier" {
  role       = aws_iam_role.instance.name
  policy_arn = "arn:aws:iam::aws:policy/AWSElasticBeanstalkWebTier"
}

resource "aws_iam_instance_profile" "instance" {
  name = "profile-${local.name}-${local.suffix}"
  role = aws_iam_role.instance.name
}

# ---------------------------------------------------------------------------
# Elastic Beanstalk: application, version, environment (Node.js 22)
# ---------------------------------------------------------------------------

# Looks up the newest Node.js 22 platform instead of hard-coding a version.
data "aws_elastic_beanstalk_solution_stack" "node" {
  most_recent = true
  name_regex  = "^64bit Amazon Linux 2023 (.*) running Node.js 22(.*)$"
}

resource "aws_elastic_beanstalk_application" "app" {
  name = "app-${local.name}-${local.suffix}"
}

resource "aws_elastic_beanstalk_application_version" "app" {
  name        = "v-${substr(data.archive_file.app.output_md5, 0, 12)}"
  application = aws_elastic_beanstalk_application.app.name
  bucket      = aws_s3_bucket.bundles.id
  key         = aws_s3_object.bundle.key
}

resource "aws_elastic_beanstalk_environment" "env" {
  name                = "env-${local.name}-${local.suffix}"
  application         = aws_elastic_beanstalk_application.app.name
  solution_stack_name = data.aws_elastic_beanstalk_solution_stack.node.name
  version_label       = aws_elastic_beanstalk_application_version.app.name
  cname_prefix        = "${local.name}-${local.suffix}"

  # One instance and no load balancer keeps the cost low.
  setting {
    namespace = "aws:elasticbeanstalk:environment"
    name      = "EnvironmentType"
    value     = "SingleInstance"
  }

  setting {
    namespace = "aws:autoscaling:launchconfiguration"
    name      = "IamInstanceProfile"
    value     = aws_iam_instance_profile.instance.name
  }

  setting {
    namespace = "aws:autoscaling:launchconfiguration"
    name      = "DisableIMDSv1"
    value     = "true"
  }

  setting {
    namespace = "aws:ec2:instances"
    name      = "InstanceTypes"
    value     = var.instance_type
  }

  setting {
    namespace = "aws:elasticbeanstalk:application:environment"
    name      = "ENVIRONMENT"
    value     = var.environment
  }
}
