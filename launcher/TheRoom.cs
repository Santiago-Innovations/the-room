using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class TheRoom
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\TheRoom";
    static string root, log;
    static int port = 4747, quick;
    static Process node;
    static DateTime started;
    static bool quitting;
    static string page = "";   // a cause picked on the project board's website; the page asks before joining
    static NotifyIcon tray;
    static System.Windows.Forms.Timer watch;

    public static string Name(string folder)
    {
        return "TheRoom-" + Regex.Replace(folder.TrimEnd('\\').ToLowerInvariant(), "[^a-z0-9]", "_");
    }

    [STAThread]
    static void Main(string[] args)
    {
        root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        log = Path.Combine(root, "room-data", "server.log");
        port = ReadPort();
        foreach (string a in args) { Match j = Regex.Match(a, "^theroom:(?://)?join/([A-Za-z0-9-]{1,64})/?$", RegexOptions.IgnoreCase); if (j.Success) page = "/#join=" + j.Groups[1].Value; }
        Application.EnableVisualStyles();
        bool quiet = Array.IndexOf(args, "--quiet") >= 0;
        if (Array.IndexOf(args, "--uninstall") >= 0) { Uninstall(); return; }

        bool first;
        Mutex one = new Mutex(true, Name(root), out first);
        if (!first) { if (!quiet) OpenPage(); return; }

        foreach (string d in File.Exists(Path.Combine(root, "launcher.txt")) ? new[] { "room-data" } : new[] { "room-data", @"work\jobs", @"homes\claude", @"homes\codex", "tools" })
            Directory.CreateDirectory(Path.Combine(root, d));

        tray = new NotifyIcon();
        tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        tray.Text = "The Room";
        tray.Visible = true;
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("Open The Room", null, delegate { OpenPage(); });
        ToolStripMenuItem auto = new ToolStripMenuItem("Start when I sign in to Windows");
        auto.Checked = StartsWithWindows();
        auto.Click += delegate { SetStartsWithWindows(!auto.Checked); auto.Checked = StartsWithWindows(); };
        menu.Items.Add(auto);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit The Room", null, delegate { Quit(); });
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { OpenPage(); };

        StartNode();
        if (!quiet) new Thread(delegate () { if (WaitForPage(60)) OpenPage(); }) { IsBackground = true }.Start();

        watch = new System.Windows.Forms.Timer();
        watch.Interval = 2000;
        watch.Tick += delegate { Watch(); };
        watch.Start();
        Application.Run();
        GC.KeepAlive(one);
    }

    static int ReadPort()
    {
        try
        {
            Match m = Regex.Match(File.ReadAllText(Path.Combine(root, "room.config.json")), "\"port\"\\s*:\\s*(\\d+)");
            if (m.Success) return int.Parse(m.Groups[1].Value);
        }
        catch { }
        return 4747;
    }

    static void StartNode()
    {
        ProcessStartInfo info = new ProcessStartInfo(Path.Combine(root, "node", "node.exe"), "--no-warnings \"" + Path.Combine(root, "app", "room.js") + "\"");
        info.WorkingDirectory = root;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardOutput = true;
        info.RedirectStandardError = true;
        string tools = Path.Combine(root, "tools");
        info.EnvironmentVariables["PATH"] = Path.Combine(root, "node") + ";" + tools + ";" + Environment.GetEnvironmentVariable("PATH");
        info.EnvironmentVariables["npm_config_prefix"] = tools;
        info.EnvironmentVariables["npm_config_cache"] = Path.Combine(tools, "cache");
        info.EnvironmentVariables["CLAUDE_CONFIG_DIR"] = Path.Combine(root, "homes", "claude");
        info.EnvironmentVariables["CODEX_HOME"] = Path.Combine(root, "homes", "codex");
        info.EnvironmentVariables["ROOM_WORK"] = Path.Combine(root, "work");
        info.EnvironmentVariables["ROOM_JOBS"] = Path.Combine(root, "work", "jobs");
        info.EnvironmentVariables["ROOM_LAUNCHER"] = "1";
        // a Room that is not laid out like an installed one says where its parts are: node=, script=, path= (put in front of PATH), and any other NAME=value for its surroundings
        string own = Path.Combine(root, "launcher.txt");
        if (File.Exists(own))
        {
            foreach (string gone in new[] { "npm_config_prefix", "npm_config_cache", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "ROOM_WORK", "ROOM_JOBS" }) info.EnvironmentVariables.Remove(gone);
            foreach (string line in File.ReadAllLines(own))
            {
                int at = line.IndexOf('='); if (at < 1 || line.StartsWith("#")) continue;
                string k = line.Substring(0, at).Trim(), v = line.Substring(at + 1).Trim();
                if (k == "node") info.FileName = v;
                else if (k == "script") info.Arguments = "--no-warnings \"" + v + "\"";
                else if (k == "path") info.EnvironmentVariables["PATH"] = v + ";" + Environment.GetEnvironmentVariable("PATH");
                else info.EnvironmentVariables[k] = v;
            }
        }
        info.EnvironmentVariables.Remove("CLAUDECODE");
        node = new Process();
        node.StartInfo = info;
        node.OutputDataReceived += delegate (object s, DataReceivedEventArgs e) { Note(e.Data); };
        node.ErrorDataReceived += delegate (object s, DataReceivedEventArgs e) { Note(e.Data); };
        node.Start();
        node.BeginOutputReadLine();
        node.BeginErrorReadLine();
        started = DateTime.Now;
    }

    static readonly object pen = new object();
    static void Note(string line)
    {
        if (line == null) return;
        lock (pen)
        {
            try
            {
                if (File.Exists(log) && new FileInfo(log).Length > 5000000) File.Delete(log);
                File.AppendAllText(log, line + Environment.NewLine);
            }
            catch { }
        }
    }

    static void Watch()
    {
        if (quitting || node == null || !node.HasExited) return;
        int code = node.ExitCode;
        string marker = Path.Combine(root, "update", "applied.json");
        if (code == 75) { quick = 0; StartNode(); return; }
        if (File.Exists(marker)) { PutBack(marker); StartNode(); return; }
        quick = (DateTime.Now - started).TotalSeconds < 15 ? quick + 1 : 0;
        if (quick < 3) { StartNode(); return; }
        watch.Stop();
        string tail = "";
        try { string[] lines = File.ReadAllLines(log); tail = string.Join(Environment.NewLine, lines, Math.Max(0, lines.Length - 8), Math.Min(8, lines.Length)); } catch { }
        MessageBox.Show("The Room could not start. The last lines it wrote:" + Environment.NewLine + Environment.NewLine + tail, "The Room", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        Quit();
    }

    static void PutBack(string marker)
    {
        try
        {
            Match m = Regex.Match(File.ReadAllText(marker), "\"backup\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            string backup = m.Success ? m.Groups[1].Value.Replace("\\\\", "\\") : "";
            string app = Path.Combine(root, "app");
            if (backup != "" && Directory.Exists(backup))
                foreach (string from in Directory.GetFiles(backup, "*", SearchOption.AllDirectories))
                {
                    string to = Path.Combine(app, from.Substring(backup.Length).TrimStart('\\'));
                    Directory.CreateDirectory(Path.GetDirectoryName(to));
                    File.Copy(from, to, true);
                }
            Note("The update did not start, so the version before it was put back.");
        }
        catch (Exception e) { Note("Could not put the earlier version back: " + e.Message); }
        try { File.Delete(marker); } catch { }
    }

    static bool WaitForPage(int seconds)
    {
        for (int i = 0; i < seconds * 2; i++)
        {
            try { using (TcpClient c = new TcpClient()) { c.Connect("127.0.0.1", port); return true; } } catch { }
            Thread.Sleep(500);
        }
        return false;
    }

    static void OpenPage()
    {
        try { Process.Start("http://localhost:" + port + page); page = ""; } catch { }
    }

    static void Quit()
    {
        quitting = true;
        if (tray != null) tray.Visible = false;
        // ask it to stop cleanly first: it cuts off whoever is working, and stops its jobs, its local AIs and every other room it started
        try { if (node != null && !node.HasExited) { File.WriteAllText(Path.Combine(root, "room-data", "stop.txt"), "now"); node.WaitForExit(40000); } } catch { }
        try { if (node != null && !node.HasExited) node.Kill(); } catch { }
        Application.Exit();
    }

    static bool StartsWithWindows()
    {
        using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue("The Room") != null;
    }

    static void SetStartsWithWindows(bool on)
    {
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey))
        {
            if (on) k.SetValue("The Room", "\"" + Application.ExecutablePath + "\" --quiet");
            else k.DeleteValue("The Room", false);
        }
    }

    static void Uninstall()
    {
        bool free;
        using (Mutex m = new Mutex(true, Name(root), out free)) { }
        if (!free)
        {
            MessageBox.Show("The Room is running. Right-click its icon by the clock, choose Quit, then try again.", "Remove The Room", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        DialogResult all = MessageBox.Show("Remove The Room from this computer?" + Environment.NewLine + Environment.NewLine +
            "Yes: remove the program and keep your Room's records, settings and work in" + Environment.NewLine + root + Environment.NewLine + Environment.NewLine +
            "No: remove the program AND delete those records, settings and work for good." + Environment.NewLine + Environment.NewLine +
            "Cancel: change nothing.", "Remove The Room", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button3);
        if (all == DialogResult.Cancel) return;
        if (all == DialogResult.No && MessageBox.Show("This deletes everything in " + root + " and cannot be undone. Delete it?", "Remove The Room", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        try { SetStartsWithWindows(false); } catch { }
        try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false); } catch { }
        try
        {
            string opens = "";
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\theroom\shell\open\command")) if (k != null) opens = k.GetValue("") as string ?? "";
            if (opens.IndexOf(Application.ExecutablePath, StringComparison.OrdinalIgnoreCase) >= 0) Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\theroom", false);
        }
        catch { }
        foreach (Environment.SpecialFolder f in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs })
            try { File.Delete(Path.Combine(Environment.GetFolderPath(f), "The Room.lnk")); } catch { }

        string line = "ping -n 3 127.0.0.1 >nul";
        if (all == DialogResult.No) line += " & rmdir /s /q \"" + root + "\"";
        else
        {
            foreach (string d in new[] { "app", "node", "tools", "update" }) line += " & rmdir /s /q \"" + Path.Combine(root, d) + "\"";
            line += " & del /q \"" + Path.Combine(root, "TheRoom.exe") + "\"";
        }
        ProcessStartInfo info = new ProcessStartInfo("cmd.exe", "/c " + line);
        info.CreateNoWindow = true;
        info.UseShellExecute = false;
        info.WorkingDirectory = Path.GetTempPath();
        Process.Start(info);
    }
}
