# After Chromium reports print success, Windows still spools the job silently when a printer is off or disconnected.
# Exits 3 only when the exact job is stuck on an offline or errored printer (after removing that job only);
# any unexpected failure exits 0 so a broken check never falsely reports a receipt as unprinted.
$ErrorActionPreference = 'Stop'
try {
  $printer = $env:MAXP_PRINTER
  $jobName = $env:MAXP_JOB
  if (-not $printer -or -not $jobName) { exit 0 }

  $seen = $false
  $watch = [Diagnostics.Stopwatch]::StartNew()
  while ($watch.ElapsedMilliseconds -lt 6000) {
    $job = Get-PrintJob -PrinterName $printer -ErrorAction SilentlyContinue |
      Where-Object { $_.DocumentName -eq $jobName } |
      Select-Object -First 1

    if (-not $job) {
      if ($seen -or $watch.ElapsedMilliseconds -ge 1500) { exit 0 }
    } else {
      $seen = $true
      $cim = Get-CimInstance -ClassName Win32_Printer -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq $printer } |
        Select-Object -First 1
      $offline = [bool]($cim -and $cim.WorkOffline)
      $status = [string]$job.JobStatus
      if ($offline -or $status -match 'Error|Offline|PaperOut|Blocked|UserIntervention') {
        Remove-PrintJob -InputObject $job -ErrorAction SilentlyContinue
        exit 3
      }
    }

    Start-Sleep -Milliseconds 500
  }
  exit 0
} catch {
  exit 0
}
