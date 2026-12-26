variable "aws_region" {
  description = "AWS region for the single-node K3s learning environment."
  type        = string
  default     = "eu-west-1"
}

variable "project_name" {
  description = "Prefix used for AWS resource names and tags."
  type        = string
  default     = "gestion-charite-devops"
}

variable "admin_cidr" {
  description = "Public IPv4 CIDR allowed to SSH to the K3s host, for example 203.0.113.10/32."
  type        = string
  validation {
    condition     = can(cidrnetmask(var.admin_cidr))
    error_message = "admin_cidr must be a valid IPv4 CIDR."
  }
}

variable "ssh_public_key" {
  description = "Public SSH key to install on the EC2 instance. Never put a private key here."
  type        = string
  sensitive   = true
}

variable "instance_type" {
  description = "EC2 size for the single-node K3s cluster. This can incur ongoing AWS charges."
  type        = string
  default     = "t3.large"
}

variable "root_volume_size_gib" {
  description = "Encrypted EBS root volume size."
  type        = number
  default     = 40
}

