<#
Registers two Windows scheduled tasks on the personal laptop:
  TripTracker-Backup         daily 21:00
  TripTracker-RestoreTest    weekly Sunday 21:30 (restores into a scratch DB, then drops it)
  .\scripts\schedule-backup.ps1 -Target "E:\TripTrackerBackups" -DatabaseUrl "postgres://..."
The URL is stored in the task's command line for your own user account only; use a low-privilege DB role.
#>
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [Parameter(Mandatory = $true)][string]$DatabaseUrl
)
$script = Join-Path $PSScriptRoot 'backup.ps1'
function New-TTTask($name, $trigger, $extra) {
  $arg = "-NoProfile -Command `"`$env:DATABASE_URL='$DatabaseUrl'; & '$script' -Target '$Target' $extra`""
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
  Register-ScheduledTask -TaskName $name -Trigger $trigger -Action $action -Force | Out-Null
  Write-Host "Registered $name"
}
New-TTTask 'TripTracker-Backup' (New-ScheduledTaskTrigger -Daily -At 9pm) ''
New-TTTask 'TripTracker-RestoreTest' (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 9:30pm) '-Verify'
