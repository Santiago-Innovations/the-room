# Runs one recipe inside a Windows job object: a hard ceiling on processor time and memory, set by the owner's sliders.
# When this script ends for any reason, Windows ends the recipe with it.
param([string]$Node, [string]$Script, [string]$Spec, [string]$Out, [int]$Cpu, [int]$RamMB)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class RoomLimit {
  [StructLayout(LayoutKind.Sequential)] struct Basic { public long a, b; public uint Flags; public UIntPtr c, d; public uint e; public UIntPtr f; public uint g, h; }
  [StructLayout(LayoutKind.Sequential)] struct Io { public ulong a, b, c, d, e, f; }
  [StructLayout(LayoutKind.Sequential)] struct Ext { public Basic B; public Io I; public UIntPtr ProcMem, JobMem, x, y; }
  [StructLayout(LayoutKind.Sequential)] struct Rate { public uint Flags, Value; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr j, int c, ref Ext i, int n);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr j, int c, ref Rate i, int n);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  static IntPtr job;
  public static void Make(int cpu, int ramMB) {
    job = CreateJobObject(IntPtr.Zero, null);
    var e = new Ext(); e.B.Flags = 0x2000 | 0x200; e.JobMem = (UIntPtr)((ulong)ramMB * 1048576UL);   // end with us; memory ceiling
    if (!SetInformationJobObject(job, 9, ref e, Marshal.SizeOf(e))) throw new Exception("memory limit");
    if (cpu < 100) { var r = new Rate(); r.Flags = 1 | 4; r.Value = (uint)(cpu * 100); if (!SetInformationJobObject(job, 15, ref r, Marshal.SizeOf(r))) throw new Exception("processor limit"); }
  }
  public static void Add(IntPtr p) { if (!AssignProcessToJobObject(job, p)) throw new Exception("could not apply the limits"); }
}
'@
[RoomLimit]::Make($Cpu, $RamMB)
[RoomLimit]::Add([Diagnostics.Process]::GetCurrentProcess().Handle)   # this script first, so the recipe is inside from its first instant
[Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'Idle'
& $Node $Script $Spec $Out
exit $LASTEXITCODE
