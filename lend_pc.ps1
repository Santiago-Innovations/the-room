# Every 10 seconds: seconds since the keyboard or mouse was touched, whether it is plugged in, and free memory. Nothing else is read.
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class RoomIdle { [StructLayout(LayoutKind.Sequential)] struct L { public uint n, t; } [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l); [DllImport("kernel32.dll")] static extern uint GetTickCount(); public static uint Secs() { var l = new L(); l.n = 8; GetLastInputInfo(ref l); return (GetTickCount() - l.t) / 1000; } }
'@
Add-Type -AssemblyName System.Windows.Forms
while ($true) { $p = [Windows.Forms.SystemInformation]::PowerStatus; $f = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory
  [Console]::Out.WriteLine((ConvertTo-Json -Compress @{ idle = [RoomIdle]::Secs(); plugged = ($p.PowerLineStatus -ne 'Offline'); freeMB = [int]($f / 1024) })); [Console]::Out.Flush(); Start-Sleep 10 }
