// Small stand-ins for newer .NET pieces, so the program runs on the .NET Framework every Windows 10 and 11 already has.
global using System; global using System.Collections.Generic; global using System.Drawing; global using System.IO; global using System.Linq; global using System.Threading; global using System.Threading.Tasks; global using System.Windows.Forms; global using Microsoft.Win32;
namespace System
{
    public readonly struct Index { readonly int v; public Index(int value, bool fromEnd = false) { v = fromEnd ? ~value : value; } public int Value => v < 0 ? ~v : v; public bool IsFromEnd => v < 0; public int GetOffset(int length) => v < 0 ? length + v + 1 : v; public static implicit operator Index(int i) => new Index(i); public static Index Start => new Index(0); public static Index End => new Index(0, true); }
    public readonly struct Range { public Index Start { get; } public Index End { get; } public Range(Index s, Index e) { Start = s; End = e; } public static Range StartAt(Index s) => new Range(s, Index.End); public static Range EndAt(Index e) => new Range(Index.Start, e); public static Range All => new Range(Index.Start, Index.End); }
}
namespace LiteTask
{
    internal static class Mathx
    {
        [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern ulong GetTickCount64();
        public static int Clamp(int v, int a, int b) => v < a ? a : v > b ? b : v;
        public static double Clamp(double v, double a, double b) => v < a ? a : v > b ? b : v;
        public static double Ticks => GetTickCount64();
        public static readonly int Pid = System.Diagnostics.Process.GetCurrentProcess().Id;
        public static string Exe => Application.ExecutablePath;
        public static bool Contains(this string s, string v, StringComparison c) => s != null && s.IndexOf(v, c) >= 0;
        public static bool StartsWith(this string s, char c) => s.Length > 0 && s[0] == c;
        public static string[] Split(this string s, char c, int n) => s.Split(new[] { c }, n);
        public static V GetValueOrDefault<K, V>(this Dictionary<K, V> d, K k, V other = default) => d.TryGetValue(k, out var v) ? v : other;
    }
}
