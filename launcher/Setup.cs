using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

class Setup : Form
{
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\TheRoom";
    TextBox where;
    Button browse, go;
    ProgressBar bar;
    Label status;
    bool portable;

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Setup form = new Setup();
        int quiet = Array.IndexOf(args, "--to");
        if (quiet >= 0 && quiet + 1 < args.Length)
        {
            form.portable = Array.IndexOf(args, "--portable") >= 0;
            string problem = form.Install(args[quiet + 1], Array.IndexOf(args, "--no-start") < 0, false);
            if (problem != null) Console.Error.WriteLine(problem);
            Environment.Exit(problem == null ? 0 : 1);
        }
        Application.Run(form);
    }

    Setup()
    {
        Text = "Set up The Room " + Build.Version;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ClientSize = new Size(540, 250);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10f);

        Label head = new Label();
        head.Text = "The Room";
        head.Font = new Font("Segoe UI", 18f, FontStyle.Bold);
        head.SetBounds(24, 18, 480, 38);
        Label what = new Label();
        what.Text = "One shared table for you and your AIs. This puts The Room on this computer and opens it. Nothing else is installed and no administrator rights are needed.";
        what.SetBounds(26, 62, 490, 62);
        Label folder = new Label();
        folder.Text = "Folder";
        folder.SetBounds(26, 134, 60, 24);
        where = new TextBox();
        where.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "The Room");
        where.SetBounds(88, 131, 330, 26);
        browse = new Button();
        browse.Text = "Change";
        browse.SetBounds(426, 129, 90, 30);
        browse.Click += delegate
        {
            using (FolderBrowserDialog pick = new FolderBrowserDialog())
            {
                pick.Description = "Choose where The Room should live. A folder named The Room is made inside it.";
                if (pick.ShowDialog(this) == DialogResult.OK) where.Text = Path.Combine(pick.SelectedPath, "The Room");
            }
        };
        bar = new ProgressBar();
        bar.SetBounds(26, 176, 490, 14);
        bar.Visible = false;
        status = new Label();
        status.SetBounds(26, 204, 330, 28);
        go = new Button();
        go.Text = "Install";
        go.SetBounds(396, 198, 120, 36);
        go.Click += delegate { Begin(); };
        AcceptButton = go;
        Controls.AddRange(new Control[] { head, what, folder, where, browse, bar, status, go });
    }

    void Begin()
    {
        string folder = where.Text.Trim();
        if (folder == "") return;
        go.Enabled = browse.Enabled = where.Enabled = false;
        bar.Visible = true;
        status.Text = "Installing...";
        Thread work = new Thread(delegate ()
        {
            string problem = Install(folder, true, true);
            BeginInvoke((MethodInvoker)delegate
            {
                if (problem == null) { Close(); return; }
                MessageBox.Show(this, problem, "Set up The Room", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                go.Enabled = browse.Enabled = where.Enabled = true;
                bar.Visible = false;
                status.Text = "";
            });
        });
        work.IsBackground = true;
        work.Start();
    }

    static string MutexName(string folder)
    {
        return "TheRoom-" + Regex.Replace(folder.TrimEnd('\\').ToLowerInvariant(), "[^a-z0-9]", "_");
    }

    string Install(string folder, bool start, bool show)
    {
        try
        {
            folder = Path.GetFullPath(folder).TrimEnd('\\');
            bool free;
            using (Mutex m = new Mutex(true, MutexName(folder), out free)) { }
            if (!free) return "The Room is running from that folder. Right-click its icon by the clock, choose Quit, then click Install again.";
            Directory.CreateDirectory(folder);
            string full = folder + "\\";
            using (Stream payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using (ZipArchive zip = new ZipArchive(payload, ZipArchiveMode.Read))
            {
                int done = 0, total = zip.Entries.Count;
                foreach (ZipArchiveEntry entry in zip.Entries)
                {
                    done++;
                    string to = Path.GetFullPath(Path.Combine(folder, entry.FullName.Replace('/', '\\')));
                    if (!to.StartsWith(full, StringComparison.OrdinalIgnoreCase)) continue;
                    if (entry.FullName.EndsWith("/")) { Directory.CreateDirectory(to); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(to));
                    using (Stream from = entry.Open())
                    using (FileStream file = new FileStream(to, FileMode.Create, FileAccess.Write))
                        from.CopyTo(file);
                    if (show && done % 25 == 0)
                    {
                        int percent = done * 100 / total;
                        BeginInvoke((MethodInvoker)delegate { bar.Value = percent; });
                    }
                }
            }
            string exe = Path.Combine(folder, "TheRoom.exe");
            if (!portable)
            {
            Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "The Room.lnk"), exe, folder);
            Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "The Room.lnk"), exe, folder);
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                k.SetValue("DisplayName", "The Room");
                k.SetValue("DisplayVersion", Build.Version);
                k.SetValue("Publisher", "Santiago Innovations");
                k.SetValue("InstallLocation", folder);
                k.SetValue("DisplayIcon", exe);
                k.SetValue("UninstallString", "\"" + exe + "\" --uninstall");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            // theroom:// links, so a button on the project board's website can open The Room. The Room still asks before it joins anything.
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(@"Software\Classes\theroom"))
            {
                k.SetValue("", "URL:The Room");
                k.SetValue("URL Protocol", "");
                using (RegistryKey c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", "\"" + exe + "\" \"%1\"");
            }
            }
            if (start)
            {
                ProcessStartInfo info = new ProcessStartInfo(exe);
                info.WorkingDirectory = folder;
                Process.Start(info);
            }
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return "Windows would not let The Room be put in that folder. Choose a folder of your own, such as one in Documents.";
        }
        catch (Exception e)
        {
            return "That did not finish: " + e.Message;
        }
    }

    static void Shortcut(string link, string target, string folder)
    {
        try
        {
            Type shell = Type.GetTypeFromProgID("WScript.Shell");
            object sh = Activator.CreateInstance(shell);
            object s = shell.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { link });
            Type t = s.GetType();
            t.InvokeMember("TargetPath", BindingFlags.SetProperty, null, s, new object[] { target });
            t.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, s, new object[] { folder });
            t.InvokeMember("Description", BindingFlags.SetProperty, null, s, new object[] { "The Room" });
            t.InvokeMember("Save", BindingFlags.InvokeMethod, null, s, null);
        }
        catch { }
    }
}
