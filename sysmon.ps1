# The Room's system readout (Windows). Runs as one long-lived PowerShell child of room.js and prints
# one JSON line per sample: CPU, memory, and per-card graphics use, each with its top programs.
# room.js only asks for samples while a page is open. Read-only: it changes nothing.
param([int]$EverySec = 4)
$ErrorActionPreference = 'SilentlyContinue'
$cores = [Environment]::ProcessorCount
while ($true) {
  $line = [Console]::In.ReadLine()          # room.js writes a line when it wants a sample
  if ($null -eq $line) { break }
  $procs = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property IDProcess, Name, PercentProcessorTime, WorkingSetPrivate
  $tree  = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine, CreationDate
  $os    = Get-CimInstance Win32_OperatingSystem -Property TotalVisibleMemorySize, FreePhysicalMemory
  $eng   = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name, UtilizationPercentage | Where-Object UtilizationPercentage -gt 0
  $gmem  = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Property Name, DedicatedUsage | Where-Object DedicatedUsage -gt 0
  $amem  = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory -Property Name, DedicatedUsage
  $smi   = & nvidia-smi --query-gpu=index,name,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits 2>$null
  $total = $procs | Where-Object Name -eq '_Total'
  $out = [ordered]@{
    t = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
    cpu = [math]::Round([math]::Max(0, 100 - (($procs | Where-Object Name -eq 'Idle').PercentProcessorTime / $cores)), 1)
    memTotal = [int64]$os.TotalVisibleMemorySize * 1024
    memUsed = ([int64]$os.TotalVisibleMemorySize - [int64]$os.FreePhysicalMemory) * 1024
    procs = @($procs | Where-Object { $_.Name -ne '_Total' -and $_.Name -ne 'Idle' } | ForEach-Object { @{ pid = [int]$_.IDProcess; cpu = [math]::Round($_.PercentProcessorTime / $cores, 1); mem = [int64]$_.WorkingSetPrivate } })
    tree = @($tree | ForEach-Object { $c = [string]$_.CommandLine; if ($c.Length -gt 240) { $c = $c.Substring(0, 240) + '...' }; $st = $null; if ($_.CreationDate) { $st = $_.CreationDate.ToString('o') }; @{ pid = [int]$_.ProcessId; ppid = [int]$_.ParentProcessId; name = $_.Name; cmd = $c; started = $st } })
    gpuEng = @($eng | ForEach-Object { @{ n = $_.Name; u = [int]$_.UtilizationPercentage } })
    gpuMem = @($gmem | ForEach-Object { @{ n = $_.Name; b = [int64]$_.DedicatedUsage } })
    adapters = @($amem | ForEach-Object { @{ n = $_.Name; b = [int64]$_.DedicatedUsage } })
    smi = @($smi)
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
}
