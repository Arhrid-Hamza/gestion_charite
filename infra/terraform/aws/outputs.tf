output "k3s_host_public_ip" {
  description = "Public address used by Ansible after terraform apply."
  value       = aws_instance.k3s.public_ip
}

output "ssh_command" {
  description = "SSH command template; replace the identity-file path with your private key path."
  value       = "ssh -i <private-key-path> ubuntu@${aws_instance.k3s.public_ip}"
}

