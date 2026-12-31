using System.Runtime.InteropServices;
namespace LiteTask;

// What the Room adds: the small view in four shapes, staying on top, pinning to a screen, skins, and the Room's own lines.
internal sealed partial class MainForm
{
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
    public static void LetForward() => AllowSetForegroundWindow(-1);
    public void ComeForward() { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Show(); Activate(); if (!TopMost) { TopMost = true; TopMost = false; } }

    // ---------- the buttons that are always in sight ----------
    readonly ToolTip _tip = new() { InitialDelay = 250, ReshowDelay = 50 };
    int _hoverTool = -1;
    static readonly string[] ToolGlyph = { "\uE8A9", "\uE74A", "\uE718", "\uE790", "\uE8BB" };   // view, on top, pin, skins, close (small view only)
    int Tools => _cfg.Mini ? 5 : 4;
    string ToolName(int i) => i switch { 0 => "Views: graphs, text or full", 1 => _cfg.OnTop || _cfg.Pinned ? "Stays on top: on" : "Stay on top of everything", 2 => _cfg.Pinned ? "Pinned. Click to let it move again" : "Pin to a screen", 3 => "Skins and see-through", 4 => "Close", _ => "" };
    int MiniToolW => (int)(24 * S);
    Rectangle Tool(int i) => _cfg.Mini ? new Rectangle(ClientSize.Width - (int)(4 * S) - MiniToolW * (5 - i), (int)(3 * S), MiniToolW, (int)(24 * S)) : new Rectangle(Width - (int)(146 * S) - (int)(36 * S) * (4 - i), 0, (int)(36 * S), (int)(32 * S));
    int ToolAt(Point p) { for (int i = 0; i < Tools; i++) if (Tool(i).Contains(p)) return i; return -1; }
    void ShowTip(int i) { if (i < 0) _tip.Hide(this); else { var r = Tool(i); _tip.Show(ToolName(i), this, r.Left, r.Bottom + (int)(6 * S), 2500); } }
    void PaintTools(Graphics g)
    {
        for (int i = 0; i < Tools; i++)
        {
            var r = Tool(i); bool on = (i == 1 && (_cfg.OnTop || _cfg.Pinned)) || (i == 2 && _cfg.Pinned);
            if (on || _hoverTool == i) using (var b = new SolidBrush(i == 4 && _hoverTool == 4 ? Color.FromArgb(196, 43, 28) : on ? Theme.Selected : Theme.ButtonHover)) FillRound(g, b, Rectangle.Inflate(r, -(int)(1 * S), -(int)(2 * S)), (int)(5 * S));
            TextRenderer.DrawText(g, ToolGlyph[i], _cfg.Mini ? Theme.IconsTiny : Theme.Icons, r, on ? Theme.Accent : Theme.Text, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }
    void ToolClick(int i)
    {
        var at = new Point(Tool(i).Left, Tool(i).Bottom);
        if (i == 0) { var m = Menu(); FillViews(m.Items); m.Show(this, at); }
        else if (i == 1) { if (_cfg.Pinned) { Unpin(); _cfg.OnTop = false; } else _cfg.OnTop = !_cfg.OnTop; TopMost = _cfg.OnTop; _cfg.Save(); Invalidate(); }
        else if (i == 2) { if (_cfg.Pinned) Unpin(); else { var m = Menu(); FillPins(m.Items); m.Show(this, at); } }
        else if (i == 3) { var m = Menu(); FillSkins(m.Items); m.Show(this, at); }
        else Close();
    }

    // ---------- menus ----------
    sealed class Look : ToolStripProfessionalRenderer
    {
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { using var b = new SolidBrush(Theme.Content); e.Graphics.FillRectangle(b, e.AffectedBounds); }
        protected override void OnRenderImageMargin(ToolStripRenderEventArgs e) { }
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) { using var p = new Pen(Theme.Line); e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1); }
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) { if (e.Item.Selected && e.Item.Enabled) { using var b = new SolidBrush(Theme.Selected); e.Graphics.FillRectangle(b, new Rectangle(3, 1, e.Item.Width - 6, e.Item.Height - 2)); } }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e) { e.TextColor = e.Item.Enabled ? Theme.Text : Theme.SubText; base.OnRenderItemText(e); }
        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e) { using var p = new Pen(Theme.Line); e.Graphics.DrawLine(p, 8, e.Item.Height / 2, e.Item.Width - 8, e.Item.Height / 2); }
        protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e) { e.ArrowColor = Theme.Text; base.OnRenderArrow(e); }
        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e) { TextRenderer.DrawText(e.Graphics, "\uE73E", Theme.Icons, e.ImageRectangle, Theme.Accent, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter); }
    }
    ContextMenuStrip Menu() { var m = new ContextMenuStrip { Renderer = new Look(), Font = Theme.Ui }; m.Closed += (_, _) => BeginInvoke(new Action(m.Dispose)); return m; }
    static ToolStripMenuItem Item(ToolStripItemCollection m, string t, bool on, Action a, Image img = null) { var i = new ToolStripMenuItem(t) { Checked = on }; if (img != null && !on) i.Image = img; if (a != null) i.Click += (_, _) => a(); m.Add(i); return i; }
    static Color Rgb(int v) => Color.FromArgb(255, Color.FromArgb(v));
    static Image Swatch(Color back, Color accent)
    {
        var b = new Bitmap(16, 16); using var g = Graphics.FromImage(b); g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        using var x = new SolidBrush(back); using var y = new SolidBrush(accent); using var p = new Pen(Color.Gray); g.FillEllipse(x, 1, 1, 13, 13); g.FillPie(y, 1, 1, 13, 13, -45, 180); g.DrawEllipse(p, 1, 1, 13, 13); return b;
    }
    void FillViews(ToolStripItemCollection m)
    {
        foreach (var (key, name) in new[] { ("row", "Graphs side by side"), ("stack", "Graphs stacked"), ("line", "Text in one line (lightest)"), ("text", "Text stacked (lightest)") }) { var k = key; Item(m, name, _cfg.Mini && _cfg.Shape == k, () => SetShape(k)); }
        m.Add(new ToolStripSeparator()); Item(m, "Full view, with every program", !_cfg.Mini, () => SetMini(false));
        m.Add(new ToolStripSeparator()); foreach (var (ms, name) in new[] { (500, "Twice a second"), (1000, "Every second"), (4000, "Every 4 seconds") }) { int t = ms; Item(m, name, _cfg.Interval == t, () => { _cfg.Interval = t; ApplyInterval(); _cfg.Save(); }); }
    }
    void FillSkins(ToolStripItemCollection m)
    {
        foreach (var k in Theme.Skins) { var kk = k.key; Item(m, k.name, _cfg.ThemeMode == kk, () => SetTheme(kk), Swatch(Rgb(k.back), Rgb(k.accent))); }
        Item(m, "Like Windows", _cfg.ThemeMode is "system" or "light" or "dark", () => SetTheme("system"));
        m.Add(new ToolStripSeparator());
        Item(m, "My own: background color\u2026", _cfg.ThemeMode == "custom", () => Pick(true)); Item(m, "My own: accent color\u2026", false, () => Pick(false));
        m.Add(new ToolStripSeparator());
        foreach (var o in new[] { 100, 85, 70, 55 }) { int oo = o; Item(m, o == 100 ? "Solid" : "See-through " + (100 - o) + "%", _cfg.See == o, () => { _cfg.See = oo; Opacity = oo / 100.0; _cfg.Save(); }); }
    }
    void Pick(bool back)
    {
        using var d = new ColorDialog { FullOpen = true, Color = back ? Theme.Window : Theme.Accent }; bool was = TopMost; TopMost = false; var r = d.ShowDialog(this); TopMost = was; if (r != DialogResult.OK) return;
        if (_cfg.ThemeMode != "custom") { Theme.CustomBack = Theme.Window; Theme.CustomAccent = Theme.Accent; }
        if (back) Theme.CustomBack = d.Color; else Theme.CustomAccent = d.Color;
        _cfg.SkinBack = Theme.CustomBack.ToArgb() & 0xFFFFFF; _cfg.SkinAccent = Theme.CustomAccent.ToArgb() & 0xFFFFFF; SetTheme("custom");
    }
    void FillPins(ToolStripItemCollection m)
    {
        Item(m, "Pin it right here", false, PinHere); m.Add(new ToolStripSeparator());
        var all = Screen.AllScreens.OrderBy(s => s.Bounds.X).ToArray();
        for (int i = 0; i < all.Length; i++)
        {
            var s = all[i]; var sub = Item(m, (all.Length == 1 ? "This screen" : "Screen " + (i + 1)) + (s.Primary && all.Length > 1 ? " (main)" : ""), _cfg.Pinned && _cfg.PinScreen == s.DeviceName, null); int c = 0;
            foreach (var n in new[] { "Top left", "Top right", "Bottom left", "Bottom right" }) { int cc = c++; Item(sub.DropDownItems, n, false, () => PinCorner(s, cc)); } sub.DropDown.Renderer = new Look();
        }
        if (_cfg.Pinned) { m.Add(new ToolStripSeparator()); Item(m, "Let it move again", false, Unpin); }
    }
    ContextMenuStrip EasyMenu()   // the same choices on a right-click
    {
        var m = Menu(); ToolStripMenuItem Sub(string t, bool on, Action<ToolStripItemCollection> fill) { var i = Item(m.Items, t, on, null); fill(i.DropDownItems); i.DropDown.Renderer = new Look(); return i; }
        Sub("View", false, FillViews); Item(m.Items, "Stay on top of everything", _cfg.OnTop || _cfg.Pinned, () => ToolClick(1)); Sub("Pin to a screen", _cfg.Pinned, FillPins); Sub("Skins and see-through", false, FillSkins);
        Item(m.Items, "Open it whenever the Room starts", _cfg.WithRoom, () => { _cfg.WithRoom = !_cfg.WithRoom; _cfg.Save(); });
        m.Items.Add(new ToolStripSeparator()); Item(m.Items, "Close", false, Close); return m;
    }

    // ---------- pinning ----------
    RECT Now() { GetWindowRect(Handle, out var r); return r; }
    void PinHere() { var r = Now(); var s = Screen.FromHandle(Handle); SetPin(s, r.l - s.Bounds.X, r.t - s.Bounds.Y); }
    void PinCorner(Screen s, int c)
    {
        if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal; var a = s.WorkingArea;
        SetWindowPos(Handle, IntPtr.Zero, a.X + 10, a.Y + 10, 0, 0, 0x0015); FitMini(); var r = Now();   // there first, so its size is right for that screen
        int w = r.r - r.l, h = r.b - r.t, gap = (int)(8 * S); SetPin(s, (c % 2 == 0 ? a.X + gap : a.Right - w - gap) - s.Bounds.X, (c < 2 ? a.Y + gap : a.Bottom - h - gap) - s.Bounds.Y);
    }
    void SetPin(Screen s, int x, int y) { _cfg.Pinned = true; _cfg.PinScreen = s.DeviceName; _cfg.PinX = x; _cfg.PinY = y; ApplyPin(); _cfg.Save(); Invalidate(); }
    void Unpin() { _cfg.Pinned = false; TopMost = _cfg.OnTop; _cfg.Save(); Invalidate(); }
    void ApplyPin()
    {
        if (!_cfg.Pinned || !IsHandleCreated) return; TopMost = true; if (WindowState != FormWindowState.Normal) return;
        var s = Screen.AllScreens.FirstOrDefault(x => x.DeviceName == _cfg.PinScreen) ?? Screen.PrimaryScreen; var r = Now(); int w = r.r - r.l, h = r.b - r.t;
        int x = Mathx.Clamp(s.Bounds.X + _cfg.PinX, s.Bounds.X, Math.Max(s.Bounds.X, s.Bounds.Right - w)), y = Mathx.Clamp(s.Bounds.Y + _cfg.PinY, s.Bounds.Y, Math.Max(s.Bounds.Y, s.Bounds.Bottom - h));
        if (x != r.l || y != r.t) SetWindowPos(Handle, IntPtr.Zero, x, y, 0, 0, 0x0015);
    }

    // ---------- the small view ----------
    static int EdgeH => Native.GetSystemMetrics(33) + Native.GetSystemMetrics(92);
    bool Wide => _cfg.Shape is "row" or "line";
    bool Words => _cfg.Shape is "text" or "line";
    void InitExtras()
    {
        _search.HandleCreated += (_, _) => SendMessage(_search.Handle, 0x1501, (IntPtr)1, "Type a name, publisher, or PID to search");
        if (_cfg.Mini)
        {
            PlaceMax = false; int w = (int)(_cfg.MW * S);
            if (_cfg.MX != int.MinValue) PlaceRect = new Rectangle(_cfg.MX, _cfg.MY, w, 200);
            else { PlaceRect = null; var a = Screen.PrimaryScreen.WorkingArea; Size = new Size(w, 200); StartPosition = FormStartPosition.Manual; Location = new Point(a.Right - w - 16, a.Y + 16); }
        }
        SystemEvents.DisplaySettingsChanged += (_, _) => { try { BeginInvoke(new Action(() => { FitMini(); OnScreen(); ApplyPin(); })); } catch { } };
    }
    static string OpenFile => Settings.Dir == null ? null : Path.Combine(Settings.Dir, "open.txt");   // tells the Room this window is open, so it only writes its lines when somebody reads them
    bool _placed;   // until it is, it keeps the corner it was saved at
    void ShownExtras() { ReadRoom(); FitMini(); OnScreen(); ApplyPin(); _placed = true; if (OpenFile != null) { try { File.WriteAllText(OpenFile, Mathx.Pid.ToString()); } catch { } FormClosed += (_, _) => { try { File.Delete(OpenFile); } catch { } }; } }
    void OnScreen()   // a screen that was unplugged must not take the window with it
    {
        var r = Now(); var b = new Rectangle(r.l, r.t, Math.Max(1, r.r - r.l), Math.Max(1, r.b - r.t)); if (WindowState != FormWindowState.Normal || Screen.AllScreens.Any(s => { var i = Rectangle.Intersect(s.WorkingArea, b); return i.Width > 60 && i.Height > 18; })) return;
        var a = Screen.PrimaryScreen.WorkingArea; SetWindowPos(Handle, IntPtr.Zero, a.Right - b.Width - 16, a.Y + 16, 0, 0, 0x0015);
    }
    void KeepMini() { if (WindowState != FormWindowState.Normal) return; var r = Now(); _cfg.MX = r.l; _cfg.MY = r.t; if (!Wide) _cfg.MW = (int)((r.r - r.l) / S); }
    void SetShape(string k) { if (_cfg.Mini) { KeepMini(); _cfg.Shape = k; FitMini(true); OnScreen(); if (_cfg.Pinned) ApplyPin(); _cfg.Save(); Invalidate(); } else { _cfg.Shape = k; SetMini(true); } }
    void SetMini(bool on)
    {
        if (on == _cfg.Mini) return; var r = Now();
        if (on) { _cfg.Maximized = WindowState == FormWindowState.Maximized; if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal; r = Now(); _cfg.X = r.l; _cfg.Y = r.t; _cfg.W = r.r - r.l; _cfg.H = r.b - r.t; } else KeepMini();
        var a = Screen.FromHandle(Handle).WorkingArea; _cfg.Mini = on; _hoverTool = -1; _placed = false;   // each view goes back to the place it had
        if (on) { MinimumSize = new Size(160, 28); int w = (int)(_cfg.MW * S); bool had = _cfg.MX != int.MinValue; SetWindowPos(Handle, IntPtr.Zero, had ? _cfg.MX : r.r - w, had ? _cfg.MY : r.t, w, (int)(200 * S), 0x0014); FitMini(true); OnScreen(); }
        else
        {
            int w = Math.Min(_cfg.W >= 600 ? _cfg.W : (int)(1100 * S), a.Width), h = Math.Min(_cfg.H >= 400 ? _cfg.H : (int)(760 * S), a.Height); var b = new Rectangle(_cfg.X, _cfg.Y, w, h);
            if (_cfg.X == int.MinValue || !Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(b))) b.Location = new Point(Mathx.Clamp(r.r - w, a.X, a.Right - w), Mathx.Clamp(r.t, a.Y, a.Bottom - h));
            SetWindowPos(Handle, IntPtr.Zero, b.X, b.Y, w, h, 0x0014); MinimumSize = new Size(Math.Min(600, w), Math.Min(400, h));
        }
        _placed = true;
        if (_cfg.Pinned) { var s = Screen.FromHandle(Handle); r = Now(); _cfg.PinScreen = s.DeviceName; _cfg.PinX = r.l - s.Bounds.X; _cfg.PinY = r.t - s.Bounds.Y; ApplyPin(); }
        LayoutChildren(); if (!on) Tick(); _cfg.Save(); Invalidate(true);
    }
    sealed class Meter { public string Name, Short, Value, Brief; public double Frac, Max = 100; public History H; public Color C; }
    static string Gigs(double b) => (b / 1073741824.0).ToString("0");
    List<Meter> Meters()
    {
        double mp = _s.MemTotal > 0 ? (double)_s.MemUsed / _s.MemTotal : 0;
        var L = new List<Meter> {
            new() { Name = "CPU", Short = "CPU", Value = $"{_s.CpuTotal:0}%", Brief = $"{_s.CpuTotal:0}%", Frac = _s.CpuTotal / 100, H = _s.CpuHist, C = Theme.CpuLine },
            new() { Name = "Memory", Short = "RAM", Value = $"{Gigs(_s.MemUsed)} of {Gigs(_s.MemTotal)} GB", Brief = $"{mp * 100:0}%", Frac = mp, H = _s.MemHist, C = Theme.MemLine } };
        foreach (var u in _s.Gpus) { var n = u.Name.Replace("NVIDIA ", "").Replace("GeForce ", ""); L.Add(new() { Name = n, Short = n.Replace("RTX ", ""), Value = $"{u.Util:0}%   {Gigs(u.MemUsed)} of {Gigs(u.MemTotal)} GB", Brief = $"{u.Util:0}% {Gigs(u.MemUsed)}G", Frac = u.Util / 100, H = u.Hist, C = Theme.GpuLine }); }
        var d = _s.Disks.OrderByDescending(x => x.Active).FirstOrDefault(); if (d != null) L.Add(new() { Name = _s.Disks.Count > 1 ? "Busiest disk" : "Disk", Short = "Disk", Value = $"{d.Active:0}%   {Fmt.DiskRate(d.ReadBps + d.WriteBps)}", Brief = $"{d.Active:0}%", Frac = d.Active / 100, H = d.Hist, C = Theme.DiskLine });
        double net = _s.NetSendBps + _s.NetRecvBps; L.Add(new() { Name = "Network", Short = "Net", Value = Fmt.Bits(net), Brief = Fmt.Bits(net), Frac = -1, H = _s.NetRecvHist, Max = Math.Max(1, _s.NetRecvHist.Max()), C = Theme.NetLine });
        return L;
    }
    static Color Ink(Color c) { double b = c.GetBrightness(); return Theme.Dark ? (b < .62 ? Theme.Lighten(c, .62 - b + .12) : c) : b > .42 ? Theme.Mix(c, Color.Black, b - .3) : c; }   // always readable on the skin
    string Busy() { var b = _ais.Where(a => a.busy).Select(a => a.name).ToArray(); return b.Length == 0 ? "quiet" : b.Length > 2 ? b.Length + " AIs working" : string.Join(", ", b) + " working"; }
    int Wd(string t, Font f) => TextRenderer.MeasureText(t, f, Size.Empty, TextFormatFlags.NoPadding).Width;
    int ToolsW => MiniToolW * 5 + (int)(8 * S);
    int CellW(int n) { var a = Screen.FromHandle(Handle).WorkingArea.Width; return Math.Max((int)(84 * S), Math.Min((int)(150 * S), (a - ToolsW - (int)(16 * S)) / Math.Max(1, n))); }
    const int LineSlot = 104;   // each item in the one-line view keeps its place, so nothing jumps
    int RoomH(int gap) => _ais.Count + _jobs.Count == 0 ? 0 : (int)(10 * S) + (_ais.Count + 1) / 2 * (int)(gap * S) + _jobs.Count * (int)(18 * S);
    void FitMini(bool fresh = false)
    {
        if (!_cfg.Mini || !IsHandleCreated || WindowState != FormWindowState.Normal) return; int n = Meters().Count, extra = _ais.Count > 0 ? 1 : 0; var r = Now(); int w = r.r - r.l, h, cw = 2 * EdgeH, ch = EdgeH; if (fresh && !Wide) w = (int)(_cfg.MW * S);
        switch (_cfg.Shape)
        {
            case "row": w = CellW(n + extra) * (n + extra) + ToolsW + (int)(8 * S) + cw; h = (int)(48 * S); break;
            case "line": w = (int)(LineSlot * S) * n + (extra > 0 ? (int)(170 * S) : 0) + ToolsW + (int)(12 * S) + cw; h = (int)(30 * S); break;
            case "text": h = (int)(34 * S) + n * (int)(20 * S) + RoomH(20) + (int)(6 * S); break;
            default: h = (int)(34 * S) + n * (int)(36 * S) + RoomH(21) + (int)(8 * S); break;
        }
        h += ch; var a = Screen.FromHandle(Handle); w = Math.Min(w, a.WorkingArea.Width); if (Math.Abs(h - (r.b - r.t)) < 3 && Math.Abs(w - (r.r - r.l)) < 3) return;
        int x = r.l, y = r.t; bool low = r.t + (r.b - r.t) / 2 > a.Bounds.Y + a.Bounds.Height / 2, right = r.l + (r.r - r.l) / 2 > a.Bounds.X + a.Bounds.Width / 2; if (_placed && low) y = r.b - h; if (_placed && right) x = r.r - w;   // it grows away from the edge it sits at
        x = Mathx.Clamp(x, a.Bounds.X, Math.Max(a.Bounds.X, a.Bounds.Right - w)); y = Mathx.Clamp(y, a.Bounds.Y, Math.Max(a.Bounds.Y, a.Bounds.Bottom - h)); if (_cfg.Pinned) { _cfg.PinX += x - r.l; _cfg.PinY += y - r.t; }
        SetWindowPos(Handle, IntPtr.Zero, x, y, w, h, 0x0014);
    }
    const TextFormatFlags TF = TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding;
    void Graph(Graphics g, Rectangle box, Meter l)
    {
        int n = History.N; var pts = new PointF[n + 2]; for (int i = 0; i < n; i++) pts[i] = new PointF(box.X + box.Width * i / (float)(n - 1), box.Bottom - (float)(Mathx.Clamp(l.H[i] / l.Max, 0, 1) * box.Height * .92));
        pts[n] = new PointF(box.Right, box.Bottom); pts[n + 1] = new PointF(box.X, box.Bottom); g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        using (var b = new SolidBrush(Color.FromArgb(Theme.Dark ? 46 : 60, l.C))) g.FillPolygon(b, pts); using (var q = new Pen(Color.FromArgb(170, l.C), Math.Max(1f, S))) g.DrawLines(q, pts.Take(n).ToArray()); g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.None;
        if (l.Frac < 0) return; using var tr = new SolidBrush(Theme.Line); using var fr = new SolidBrush(l.C); int h = Math.Max(2, (int)(3 * S)); g.FillRectangle(tr, box.X, box.Bottom - h, box.Width, h); g.FillRectangle(fr, box.X, box.Bottom - h, (int)(box.Width * Mathx.Clamp(l.Frac, 0, 1)), h);
    }
    void PaintMini(Graphics g)
    {
        GetClientRect(Handle, out var cr); int w = cr.r, H = cr.b, p = (int)(12 * S); var M = Meters(); PaintTools(g);
        if (_cfg.Shape == "line")
        {
            int x = (int)(10 * S), slot = (int)(LineSlot * S), end = w - ToolsW;
            foreach (var m in M) { if (x + slot / 2 > end) break; int sw = Wd(m.Short, Theme.Small) + (int)(5 * S); TextRenderer.DrawText(g, m.Short, Theme.Small, new Rectangle(x, 0, sw, H), Theme.SubText, TF); TextRenderer.DrawText(g, m.Brief, Theme.UiBold, new Rectangle(x + sw, 0, Math.Min(slot - sw - 2, end - x - sw), H), Ink(m.C), TF); x += slot; }
            if (_ais.Count > 0 && end - x > 40) TextRenderer.DrawText(g, Busy(), Theme.Ui, new Rectangle(x, 0, end - x, H), _ais.Any(a => a.busy) ? Ink(Theme.Accent) : Theme.SubText, TF); return;
        }
        if (_cfg.Shape == "row")
        {
            int n = M.Count + (_ais.Count > 0 ? 1 : 0), cw = Math.Max(1, (w - ToolsW - (int)(8 * S)) / Math.Max(1, n)), x = (int)(8 * S);
            foreach (var m in M) { var b = new Rectangle(x, (int)(4 * S), cw - (int)(6 * S), H - (int)(8 * S)); Graph(g, b, m); int vw = Wd(m.Brief, Theme.Ui) + 4; TextRenderer.DrawText(g, m.Short, Theme.Small, new Rectangle(b.X + (int)(3 * S), b.Y, Math.Max(8, b.Width - vw - (int)(8 * S)), (int)(20 * S)), Theme.SubText, TF); TextRenderer.DrawText(g, m.Brief, Theme.Ui, new Rectangle(b.Right - vw - (int)(3 * S), b.Y, vw, (int)(20 * S)), Theme.Text, TF | TextFormatFlags.Right); x += cw; }
            if (_ais.Count > 0) TextRenderer.DrawText(g, Busy(), Theme.Small, new Rectangle(x + (int)(3 * S), 0, cw - (int)(6 * S), H), Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak | TextFormatFlags.NoPadding); return;
        }
        TextRenderer.DrawText(g, "The Room", Theme.UiBold, new Rectangle(p, (int)(3 * S), Math.Max(1, w - p - ToolsW), (int)(24 * S)), Theme.Text, TF); int y = (int)(34 * S), rowH = (int)((Words ? 20 : 36) * S);
        foreach (var m in M)
        {
            var b = new Rectangle(p, y, w - 2 * p, rowH - (Words ? 0 : (int)(6 * S))); if (!Words) Graph(g, b, m); int vw = Wd(m.Value, Theme.Ui) + 4, th = (int)(20 * S);
            TextRenderer.DrawText(g, m.Name, Theme.Ui, new Rectangle(b.X + (int)(4 * S), b.Y, Math.Max(10, b.Width - vw - (int)(12 * S)), th), Words ? Ink(m.C) : Theme.SubText, TF); TextRenderer.DrawText(g, m.Value, Theme.Ui, new Rectangle(b.Right - vw - (int)(4 * S), b.Y, vw, th), Words ? Ink(m.C) : Theme.Text, TF | TextFormatFlags.Right); y += rowH;
        }
        if (_ais.Count + _jobs.Count == 0) return; using (var lp = new Pen(Theme.Line)) g.DrawLine(lp, p, y + (int)(3 * S), w - p, y + (int)(3 * S)); y += (int)(8 * S); int half = (w - 2 * p) / 2, rh = (int)((Words ? 20 : 21) * S), z = (int)(7 * S);
        for (int i = 0; i < _ais.Count; i++) { var a = _ais[i]; int x = p + i % 2 * half, yy = y + i / 2 * rh; using (var b = new SolidBrush(a.busy ? a.c : Theme.Line)) { g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.FillEllipse(b, x + (int)(4 * S), yy + (rh - z) / 2, z, z); g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.None; } TextRenderer.DrawText(g, a.name + (a.busy ? ", working" : ""), Theme.Ui, new Rectangle(x + (int)(17 * S), yy, half - (int)(19 * S), rh), a.busy ? Theme.Text : Theme.SubText, TF); }
        y += (_ais.Count + 1) / 2 * rh; foreach (var j in _jobs) { TextRenderer.DrawText(g, j, Theme.Small, new Rectangle(p + (int)(4 * S), y, w - 2 * p, (int)(18 * S)), Theme.SubText, TF); y += (int)(18 * S); }
    }

    // ---------- the Room's lines: a small file the Room writes while this window is open ----------
    List<(string name, Color c, bool busy)> _ais = new(); List<string> _jobs = new(); DateTime _roomAt;
    void ReadRoom()
    {
        if (Settings.Dir == null) return; var f = Path.Combine(Settings.Dir, "room.json");
        try
        {
            var t = File.GetLastWriteTimeUtc(f); if ((DateTime.UtcNow - t).TotalSeconds > 25) { if (_ais.Count + _jobs.Count > 0) { _ais = new(); _jobs = new(); } return; }
            if (t == _roomAt) return; var d = new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(f)); var a = new List<(string, Color, bool)>(); var j = new List<string>();
            foreach (Dictionary<string, object> x in (System.Collections.IEnumerable)d["ais"]) { var c = Theme.Accent; try { c = ColorTranslator.FromHtml((string)x["color"]); } catch { } a.Add(((string)x["name"], c, (bool)x["busy"])); }
            foreach (var x in (System.Collections.IEnumerable)d["jobs"]) j.Add(x.ToString()); _ais = a; _jobs = j; _roomAt = t;
        }
        catch { }
    }
}
