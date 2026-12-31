<#
Trip Tracker backup (run on the PERSONAL laptop only; needs PostgreSQL client tools on PATH).
  .\scripts\backup.ps1 -Target "E:\TripTrackerBackups"            # daily backup
  .\scripts\backup.ps1 -Target "E:\TripTrackerBackups" -Verify    # also restore into a scratch DB
Set $env:DATABASE_URL first, e.g. postgres://user:pass@localhost:5432/triptracker
Never point -Target at a corporate OneDrive folder. A Google Drive desktop folder on a personal account is fine.
#>
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [switch]$Verify,
  [int]$KeepDays = 30
)
$ErrorActionPreference = 'Stop'
if (-not $env:DATABASE_URL) { throw 'DATABASE_URL is not set.' }
if ($Target -match 'OneDrive') { throw 'Refusing to write backups into OneDrive.' }
New-Item -ItemType Directory -Force $Target | Out-Null

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$file = Join-Path $Target "triptracker-$stamp.dump"
$started = (Get-Date).ToUniversalTime().ToString('o')
$status = 'ok'; $size = 0

try {
  & pg_dump --format=custom --file=$file $env:DATABASE_URL
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed ($LASTEXITCODE)" }
  $size = (Get-Item $file).Length
} catch {
  $status = 'failed'; Write-Warning $_
}

$verified = 'NULL'
if ($Verify -and $status -eq 'ok') {
  $scratch = "tt_restore_$stamp".Replace('-', '_')
  $admin = $env:DATABASE_URL -replace '/[^/?]+(\?|$)', '/postgres$1'
  & psql $admin -c "CREATE DATABASE $scratch" | Out-Null
  $scratchUrl = $env:DATABASE_URL -replace '/[^/?]+(\?|$)', "/$scratch`$1"
  & pg_restore --no-owner --dbname=$scratchUrl $file
  $n = & psql $scratchUrl -t -A -c "SELECT count(*) FROM expenses"
  & psql $admin -c "DROP DATABASE $scratch" | Out-Null
  if ($LASTEXITCODE -eq 0 -and $n -match '^\d+$') { $verified = 'now()'; Write-Host "Restore test OK ($n expenses)." }
  else { $status = 'failed' }
}

$fname = if ($status -eq 'ok') { "'$([IO.Path]::GetFileName($file))'" } else { 'NULL' }
& psql $env:DATABASE_URL -c "INSERT INTO backup_log (started_at, finished_at, file_name, size_bytes, status, verified_at) VALUES ('$started', now(), $fname, $size, '$status', $verified)" | Out-Null

Get-ChildItem $Target -Filter 'triptracker-*.dump' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } | Remove-Item -Force
Write-Host "Backup $status : $file ($size bytes)"
if ($status -ne 'ok') { exit 1 }
