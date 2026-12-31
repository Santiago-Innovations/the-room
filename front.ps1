# Puts the small console window this runs in above the browser. "stay" keeps it there; "once" only brings it up.
param([string]$How = 'once')
try {
  Add-Type -Namespace Room -Name Win -MemberDefinition '[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
  $h = [Room.Win]::GetConsoleWindow()
  [void][Room.Win]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43)
  if ($How -ne 'stay') { [void][Room.Win]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x43) }
  [void][Room.Win]::SetForegroundWindow($h)
} catch { }
