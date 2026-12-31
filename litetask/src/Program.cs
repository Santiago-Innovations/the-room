namespace LiteTask;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        string Arg(string k) { int i = Array.IndexOf(args, k); return i >= 0 && i + 1 < args.Length ? args[i + 1] : null; }
        Settings.Dir = Arg("--data"); if (Settings.Dir != null) try { Directory.CreateDirectory(Settings.Dir); } catch { Settings.Dir = null; }
        int key = 7; foreach (char c in (Settings.Dir ?? "own").ToLowerInvariant()) key = unchecked(key * 31 + c); string id = "TheRoom.LiteTask." + (uint)key;
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, id + ".show");
        using var mutex = new Mutex(true, id, out bool first);
        if (!first) { MainForm.LetForward(); show.Set(); return; }   // already open: that one comes forward
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var form = new MainForm();
        new Thread(() => { while (true) { show.WaitOne(); try { form.BeginInvoke(new Action(form.ComeForward)); } catch { return; } } }) { IsBackground = true }.Start();
        Application.Run(form);
    }
}
