# CleanSpot Database Migration Helper (PowerShell)
# Do NOT run against production until migrations in backend/migrations/ are reviewed and approved.

param(
  [Parameter(Mandatory = $false)]
  [string]$DatabaseUrl = $env:SUPABASE_DB_URL,
  [switch]$IncludeDevSeed
)

$ErrorActionPreference = "Stop"
$migrationsDir = Resolve-Path "$PSScriptRoot\..\..\backend\migrations"
$seedFile = Resolve-Path "$PSScriptRoot\..\..\backend\seeders\0001_roles_badges_rewards_dev_seed.sql"

Write-Host "CleanSpot Migration Files ($migrationsDir):" -ForegroundColor Cyan
$files = Get-ChildItem -Path $migrationsDir -Filter "*.sql" | Sort-Object Name
foreach ($f in $files) {
  Write-Host "  - $($f.Name)"
}

if (-not $DatabaseUrl) {
  Write-Host ""
  Write-Host "No SUPABASE_DB_URL provided (dry-run mode)." -ForegroundColor Yellow
  Write-Host "To apply after review:"
  Write-Host '  $env:SUPABASE_DB_URL="postgresql://postgres:<PASSWORD>@db.ojefbqmzbmopewpujlpk.supabase.co:5432/postgres"'
  Write-Host "  .\scripts\database\apply-migrations.ps1"
  exit 0
}

foreach ($f in $files) {
  Write-Host "Applying $($f.Name)..." -ForegroundColor Green
  psql $DatabaseUrl -v ON_ERROR_STOP=1 -f $f.FullName
}

if ($IncludeDevSeed) {
  Write-Host "Applying dev reference seed..." -ForegroundColor Green
  psql $DatabaseUrl -v ON_ERROR_STOP=1 -f $seedFile
}
