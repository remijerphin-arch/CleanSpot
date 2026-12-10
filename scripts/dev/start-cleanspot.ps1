param(
  [switch]$AllPortals
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

Write-Host "Starting CleanSpot Backend API on http://localhost:4000 ..." -ForegroundColor Green
Start-Process -FilePath "npm" -ArgumentList "run", "backend:dev" -WorkingDirectory $root

Write-Host "Starting CleanSpot Main Web App on http://localhost:3004 ..." -ForegroundColor Green
Start-Process -FilePath "npm" -ArgumentList "run", "web" -WorkingDirectory $root

if ($AllPortals) {
  Write-Host "Starting Admin (:3000), NGO (:3001), Authority (:3002), Sponsor (:3003) ..." -ForegroundColor Cyan
  Start-Process -FilePath "npm" -ArgumentList "run", "admin" -WorkingDirectory $root
  Start-Process -FilePath "npm" -ArgumentList "run", "ngo" -WorkingDirectory $root
  Start-Process -FilePath "npm" -ArgumentList "run", "authority" -WorkingDirectory $root
  Start-Process -FilePath "npm" -ArgumentList "run", "sponsor" -WorkingDirectory $root
}
