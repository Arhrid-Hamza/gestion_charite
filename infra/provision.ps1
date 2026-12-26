param(
    [Parameter(Mandatory = $true)]
    [string]$AdminCidr,

    [Parameter(Mandatory = $true)]
    [string]$PublicKeyPath,

    [Parameter(Mandatory = $true)]
    [string]$PrivateKeyPath,

    [string]$AwsRegion = "eu-west-1"
)

$ErrorActionPreference = "Stop"
$terraformDir = Join-Path $PSScriptRoot "terraform\aws"
$ansibleDir = Join-Path $PSScriptRoot "ansible"
$generatedVars = Join-Path $terraformDir "local.generated.tfvars"
$inventoryPath = Join-Path $ansibleDir "inventory.ini"

foreach ($toolName in @("terraform", "ansible-playbook")) {
    if (-not (Get-Command $toolName -ErrorAction SilentlyContinue)) {
        throw "Required tool '$toolName' was not found in PATH."
    }
}
if (-not (Test-Path -LiteralPath $PublicKeyPath)) { throw "Public SSH key file not found." }
if (-not (Test-Path -LiteralPath $PrivateKeyPath)) { throw "Private SSH key file not found." }

$publicKey = (Get-Content -LiteralPath $PublicKeyPath -Raw).Trim()
if ($publicKey -notmatch '^ssh-(ed25519|rsa|ecdsa)\s+') { throw "The public key file does not contain a supported SSH public key." }
if ($publicKey.Contains('"')) { throw "The public key file contains an unexpected quote character." }
@"
aws_region = "$AwsRegion"
admin_cidr = "$AdminCidr"
ssh_public_key = "$publicKey"
"@ | Set-Content -LiteralPath $generatedVars -Encoding utf8

Push-Location $terraformDir
try {
    terraform init -input=false
    if ($LASTEXITCODE -ne 0) { throw "terraform init failed." }
    terraform apply -var-file="$generatedVars"
    if ($LASTEXITCODE -ne 0) { throw "terraform apply failed or was cancelled." }
    $hostIp = terraform output -raw k3s_host_public_ip
    if ($LASTEXITCODE -ne 0 -or -not $hostIp) { throw "Could not read the K3s host IP from Terraform outputs." }
}
finally {
    Pop-Location
}

$keyForInventory = $PrivateKeyPath.Replace('\\', '/')
@"
[k3s]
staging ansible_host=$hostIp ansible_user=ubuntu ansible_ssh_private_key_file="$keyForInventory"
"@ | Set-Content -LiteralPath $inventoryPath -Encoding utf8

Push-Location $ansibleDir
try {
    ansible-playbook site.yml
    if ($LASTEXITCODE -ne 0) { throw "Ansible K3s configuration failed." }
}
finally {
    Pop-Location
}

Write-Host "K3s is ready at $hostIp. The temporary inventory and Terraform state remain local and are ignored by Git."
Write-Host "For kubectl access, create an SSH tunnel and copy the K3s kubeconfig as described in docs/DEVOPS.md."

