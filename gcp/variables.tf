variable "project_id" {
  description = "Your Google Cloud project ID (not the display name). Billing must be enabled on it."
  type        = string
}

variable "project" {
  description = "Short project name used in resource names. Lowercase letters and numbers only."
  type        = string
  default     = "studydash"

  validation {
    condition     = can(regex("^[a-z0-9]{3,10}$", var.project))
    error_message = "project must be 3-10 lowercase letters or numbers."
  }
}

variable "environment" {
  description = "Environment name. Must match the current workspace (dev or prod)."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment must be \"dev\" or \"prod\"."
  }
}

variable "region" {
  description = "Google Cloud region."
  type        = string
}

variable "min_instances" {
  description = "Minimum Cloud Run instances. 0 scales to zero (cheapest, slower first load)."
  type        = number
  default     = 0
}

variable "max_instances" {
  description = "Maximum Cloud Run instances."
  type        = number
  default     = 2
}
