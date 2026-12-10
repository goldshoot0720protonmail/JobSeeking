# Run once from the Windows account that has Git access to the job-feed branch.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$entry = Join-Path $PSScriptRoot 'backup_feed.py'
$python = (Get-Command python.exe).Source
$pythonw = Join-Path (Split-Path -Parent $python) 'pythonw.exe'
$git = (Get-Command git.exe).Source
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
if (!(Test-Path -LiteralPath $pythonw)) { throw "Missing runtime: $pythonw" }

& $python -B $entry --schedule initialize
if ($LASTEXITCODE -ne 0) { throw "Could not initialize the local backup schedule." }

$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
function Register-BackupTask($name, $mode, $triggers, $limit) {
    $arguments = '-B "{0}" --git "{1}" --schedule {2}' -f $entry, $git, $mode
    $action = New-ScheduledTaskAction -Execute $pythonw -Argument $arguments -WorkingDirectory $project
    $options = @{
        StartWhenAvailable = $true; AllowStartIfOnBatteries = $true; DontStopIfGoingOnBatteries = $true
        MultipleInstances = 'IgnoreNew'; ExecutionTimeLimit = (New-TimeSpan -Minutes $limit)
        RestartCount = 2; RestartInterval = (New-TimeSpan -Minutes 10)
    }
    $settings = New-ScheduledTaskSettingsSet @options
    Register-ScheduledTask -TaskName $name -Trigger $triggers -Action $action -Principal $principal -Settings $settings -Description "JobSeeking official vacancies ($mode backup)" -Force
}

# Git uses the signed-in account. The program calculates the deadline from the
# actual boot event, so a late sign-in does not start another 30-minute wait.
$login = New-ScheduledTaskTrigger -AtLogOn -User $account
Register-BackupTask 'JobSeeking-OfficialFeed-StartupBackup' 'startup' $login 40
$boundaries = & $python -B (Join-Path $PSScriptRoot 'backup_schedule.py')
if ($LASTEXITCODE -ne 0 -or $boundaries.Count -ne 4) { throw 'Could not read the four daily slots.' }
$slots = foreach ($boundary in $boundaries) {
    $slot = New-ScheduledTaskTrigger -Daily -At ([DateTimeOffset]::Parse($boundary).LocalDateTime)
    $slot.StartBoundary = $boundary
    $slot
}
Register-BackupTask 'JobSeeking-OfficialFeed-Backup' 'regular' $slots 5
