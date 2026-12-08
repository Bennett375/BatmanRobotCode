// Main Skills Sim as a Windows program: one window that shows the simulator, with no browser and no internet.
//
// Where the simulator's files come from:
//   - "model-3d" lies beside the program: that folder is used, so a change to it shows the next time the program
//     is opened.
//   - otherwise: the copy packed into the program when it was built (tools\build-app.ps1).
// Routes saved in the route editor go to model-3d\routes\mine in the first case, and to
// Documents\Main Skills Sim\routes in the second.
//
// The window is Microsoft Edge WebView2, which is part of Windows 11 and of up-to-date Windows 10. The page asks
// for its files at the made-up address below; every request to it is answered in here and never leaves the program.
//
// Built with the C# compiler that comes with Windows, which knows C# 5 and nothing newer.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Main Skills Sim")]
[assembly: AssemblyProduct("Main Skills Sim")]
[assembly: AssemblyDescription("47874R BATMAN Skills simulator")]

static class Program
{
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);

    [STAThread]
    static void Main()
    {
        bool first;
        using (var only = new Mutex(true, "Local\\MainSkillsSim-47874R", out first))
        {
            if (!first) { ShowOpenWindow(); return; }
            // The WebView2 parts are packed into the program, so it is a single file.
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs e)
            {
                byte[] dll = Packed(new AssemblyName(e.Name).Name + ".dll");
                return dll == null ? null : Assembly.Load(dll);
            };
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Run();
        }
    }

    // Kept out of Main: it needs the WebView2 parts, which can only be found once Main has said where they are.
    static void Run() { Application.Run(new SimWindow()); }

    // The program is already open: bring its window to the front instead of opening a second one.
    static void ShowOpenWindow()
    {
        Process me = Process.GetCurrentProcess();
        foreach (Process p in Process.GetProcessesByName(me.ProcessName))
        {
            if (p.Id == me.Id || p.MainWindowHandle == IntPtr.Zero) continue;
            if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9);
            SetForegroundWindow(p.MainWindowHandle);
        }
    }

    internal static byte[] Packed(string name)
    {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        {
            if (s == null) return null;
            var copy = new MemoryStream();
            s.CopyTo(copy);
            return copy.ToArray();
        }
    }
}

// The simulator's files and the saved routes.
class SimFiles
{
    readonly string folder;          // the folder that holds model-3d, or null when the packed copy is used
    readonly string routes;          // where routes are saved
    readonly Dictionary<string, byte[]> packed = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
    const string MinePath = "model-3d/routes/mine/";

    public SimFiles()
    {
        string here = AppDomain.CurrentDomain.BaseDirectory;
        if (File.Exists(Path.Combine(here, "model-3d\\index.html")) && File.Exists(Path.Combine(here, "robot-copy\\static\\skills_route.txt")))
        {
            folder = here;
            routes = Path.Combine(here, "model-3d\\routes\\mine");
            return;
        }
        routes = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Main Skills Sim\\routes");
        using (var zip = new ZipArchive(new MemoryStream(Program.Packed("simulator.zip")), ZipArchiveMode.Read))
            foreach (ZipArchiveEntry entry in zip.Entries)
                using (Stream s = entry.Open())
                {
                    var copy = new MemoryStream();
                    s.CopyTo(copy);
                    packed[entry.FullName] = copy.ToArray();
                }
    }

    // The file at an address such as model-3d/src/main.js, or null.
    public byte[] Read(string path)
    {
        if (path.IndexOf("..", StringComparison.Ordinal) >= 0 || path.IndexOf('\\') >= 0 || path.IndexOf(':') >= 0) return null;
        if (path.StartsWith(MinePath, StringComparison.OrdinalIgnoreCase))
        {
            // A route saved as text by an older version is asked for by its .auton.json name too.
            Match m = Regex.Match(path.Substring(MinePath.Length), "^([a-z0-9][a-z0-9-]{0,39})\\.(auton\\.json|txt)$");
            if (!m.Success) return null;
            string slug = m.Groups[1].Value;
            return m.Groups[2].Value == "txt" ? ReadFile(OldRouteFile(slug)) : ReadFile(RouteFile(slug)) ?? ReadFile(OldRouteFile(slug));
        }
        if (folder == null) { byte[] bytes; return packed.TryGetValue(path, out bytes) ? bytes : null; }
        // Nothing beside the simulator's own two folders is ever handed out.
        if (!path.StartsWith("model-3d/", StringComparison.OrdinalIgnoreCase) && !path.StartsWith("robot-copy/static/", StringComparison.OrdinalIgnoreCase)) return null;
        return ReadFile(Path.Combine(folder, path.Replace('/', '\\')));
    }

    static byte[] ReadFile(string file) { return File.Exists(file) ? File.ReadAllBytes(file) : null; }
    // Routes are saved as SLUG.auton.json (the batman.auton format); older versions saved SLUG.txt.
    string RouteFile(string slug) { return Path.Combine(routes, slug + ".auton.json"); }
    string OldRouteFile(string slug) { return Path.Combine(routes, slug + ".txt"); }

    // The same three addresses as model-3d\serve.ps1: the list of saved routes, save one, delete one.
    public string RouteApi(string path, string method, string slug, Stream body, out int status)
    {
        status = 200;
        if (path == "api/routes" && method == "GET") return RouteList();
        if (method != "POST" || (path != "api/routes/save" && path != "api/routes/delete")) { status = 404; return Failed("no such address"); }
        if (!Regex.IsMatch(slug, "^[a-z0-9][a-z0-9-]{0,39}$")) { status = 400; return Failed("the name must be 1 to 40 letters, digits or dashes"); }
        string file = RouteFile(slug);
        if (path == "api/routes/delete")
        {
            if (File.Exists(file)) File.Delete(file);
            if (File.Exists(OldRouteFile(slug))) File.Delete(OldRouteFile(slug));
            return "{\"ok\":true}";
        }
        string text = "";
        if (body != null) using (var reader = new StreamReader(body, new UTF8Encoding(false))) text = reader.ReadToEnd();
        if (text.Length < 1 || text.Length > 400000) { status = 413; return Failed("the route is empty or too long"); }
        Directory.CreateDirectory(routes);
        File.WriteAllText(file, text, new UTF8Encoding(false));
        return "{\"ok\":true,\"file\":" + Quote(file) + "}";
    }

    string RouteList()
    {
        var list = new StringBuilder();
        if (Directory.Exists(routes))
        {
            var files = new List<string>(Directory.GetFiles(routes, "*.auton.json"));
            files.AddRange(Directory.GetFiles(routes, "*.txt"));
            files.Sort(StringComparer.OrdinalIgnoreCase);
            var seen = new HashSet<string>();
            foreach (string f in files)
            {
                string file = Path.GetFileName(f);
                bool json = file.EndsWith(".auton.json", StringComparison.OrdinalIgnoreCase);
                string slug = json ? file.Substring(0, file.Length - ".auton.json".Length) : Path.GetFileNameWithoutExtension(f);
                if (!Regex.IsMatch(slug, "^[a-z0-9][a-z0-9-]{0,39}$") || !seen.Add(slug)) continue;
                string name = json ? NameInJson(f, slug) : NameInText(f, slug);
                if (list.Length > 0) list.Append(',');
                list.Append("{\"slug\":" + Quote(slug) + ",\"name\":" + Quote(name) + "}");
            }
        }
        return "{\"ok\":true,\"routes\":[" + list + "]}";
    }

    // The route's name: "name" in the JSON, or the ROUTE line at the top of an old text route.
    static string NameInJson(string file, string slug)
    {
        try
        {
            var routine = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(file, Encoding.UTF8)) as Dictionary<string, object>;
            object name;
            if (routine != null && routine.TryGetValue("name", out name) && name is string && ((string)name).Trim().Length > 0) return ((string)name).Trim();
            return slug;
        }
        catch (Exception) { return slug + " (not readable)"; }
    }

    static string NameInText(string file, string slug)
    {
        string firstLine;
        using (var reader = new StreamReader(file, Encoding.UTF8)) firstLine = reader.ReadLine() ?? "";
        Match m = Regex.Match(firstLine, "^# ROUTE \"(.+)\"");
        return m.Success ? m.Groups[1].Value : slug;
    }

    public static string Failed(string why) { return "{\"ok\":false,\"error\":" + Quote(why) + "}"; }

    static string Quote(string s)
    {
        var q = new StringBuilder("\"");
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') q.Append('\\').Append(c);
            else if (c < 32) q.Append("\\u" + ((int)c).ToString("x4"));
            else q.Append(c);
        }
        return q.Append('"').ToString();
    }
}

class SimWindow : Form
{
    const string SimAddress = "https://main-skills-sim.example/";
    static readonly string DataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Main Skills Sim");
    static readonly string PlaceFile = Path.Combine(DataFolder, "window.txt");
    readonly WebView2 view = new WebView2();
    SimFiles files;
    bool fullScreen, wasMaximized;       // wasMaximized: before full screen
    bool maximizedLast;                  // the last state that was not minimized

    public SimWindow()
    {
        Text = "Main Skills Sim";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(13, 16, 20);
        AutoScaleMode = AutoScaleMode.None;
        MinimumSize = new Size(640, 420);
        PutWindow();
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Load += delegate { Open(); };
        maximizedLast = WindowState == FormWindowState.Maximized;
        Resize += delegate { if (WindowState != FormWindowState.Minimized) maximizedLast = WindowState == FormWindowState.Maximized; };
        FormClosing += delegate { KeepPlace(); };
    }

    async void Open()
    {
        try
        {
            files = new SimFiles();
            string arch = RuntimeInformation.ProcessArchitecture.ToString().ToLowerInvariant();   // x64, x86 or arm64
            string loaderFolder = Path.Combine(DataFolder, "webview2-" + arch), loader = Path.Combine(loaderFolder, "WebView2Loader.dll");
            byte[] dll = Program.Packed("WebView2Loader-" + arch + ".dll");
            Directory.CreateDirectory(loaderFolder);
            if (!File.Exists(loader) || new FileInfo(loader).Length != dll.Length) File.WriteAllBytes(loader, dll);
            CoreWebView2Environment.SetLoaderDllFolderPath(loaderFolder);

            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(DataFolder, "page"));
            await view.EnsureCoreWebView2Async(env);
            CoreWebView2 page = view.CoreWebView2;
            page.Settings.AreDefaultContextMenusEnabled = false;
            page.Settings.IsStatusBarEnabled = false;
            page.Settings.IsZoomControlEnabled = false;
            page.Settings.AreBrowserAcceleratorKeysEnabled = false;
            page.AddWebResourceRequestedFilter(SimAddress + "*", CoreWebView2WebResourceContext.All);
            page.WebResourceRequested += Answer;
            // The window only ever shows the simulator; any other link opens in the normal browser.
            page.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e)
            {
                if (!e.Uri.StartsWith(SimAddress, StringComparison.OrdinalIgnoreCase)) { e.Cancel = true; OpenOutside(e.Uri); }
            };
            page.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; OpenOutside(e.Uri); };
            page.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e)
            {
                if (e.WebMessageAsJson == "\"full-screen\"") BeginInvoke(new Action(SwitchFullScreen));
            };
            page.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs e)
            {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(new Action(page.Reload));
            };
            await page.AddScriptToExecuteOnDocumentCreatedAsync(
                "addEventListener('keydown', (e) => { if (e.key === 'F11') { e.preventDefault(); if (!e.repeat) chrome.webview.postMessage('full-screen'); } }, true);");
            page.Navigate(SimAddress + "model-3d/");
            view.Focus();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Fail("This computer does not have Microsoft Edge WebView2, which shows the simulator's window.\n\n" +
                 "Install \"WebView2 Runtime\" from Microsoft once, with internet. After that the simulator works without it.");
        }
        catch (Exception e) { Fail("The simulator could not open.\n\n" + e.Message); }
    }

    void Fail(string why)
    {
        MessageBox.Show(this, why, "Main Skills Sim", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    static void OpenOutside(string address)
    {
        if (address.StartsWith("https://") || address.StartsWith("http://")) Process.Start(address);
    }

    // Answers one request of the page.
    void Answer(object sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        int status = 200;
        string type = "application/json; charset=utf-8";
        byte[] bytes;
        try
        {
            var address = new Uri(e.Request.Uri);
            string path = Uri.UnescapeDataString(address.AbsolutePath).TrimStart('/');
            if (path.StartsWith("api/"))
            {
                Match name = Regex.Match(address.Query, "[?&]name=([^&]*)");
                string slug = name.Success ? Uri.UnescapeDataString(name.Groups[1].Value) : "";
                bytes = Encoding.UTF8.GetBytes(files.RouteApi(path, e.Request.Method, slug, e.Request.Content, out status));
            }
            else
            {
                if (path == "" || path.EndsWith("/")) path += path == "" ? "model-3d/index.html" : "index.html";
                bytes = files.Read(path);
                type = TypeOf(path);
                if (bytes == null) { status = 404; type = "text/plain; charset=utf-8"; bytes = Encoding.UTF8.GetBytes("404 " + path); }
            }
        }
        catch (Exception problem)
        {
            status = 500;
            type = "application/json; charset=utf-8";
            bytes = Encoding.UTF8.GetBytes(SimFiles.Failed(problem.Message));
        }
        e.Response = view.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream(bytes), status, status == 200 ? "OK" : "Failed",
            "Content-Type: " + type + "\r\nCache-Control: no-store");
    }

    static string TypeOf(string path)
    {
        switch (Path.GetExtension(path).ToLowerInvariant())
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "text/javascript; charset=utf-8";
            case ".json": return "application/json; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".png": return "image/png";
            case ".jpg": return "image/jpeg";
            case ".svg": return "image/svg+xml";
            case ".wasm": return "application/wasm";
            case ".txt": case ".md": return "text/plain; charset=utf-8";
            default: return "application/octet-stream";
        }
    }

    // ---------- the window ----------
    void SwitchFullScreen()
    {
        fullScreen = !fullScreen;
        if (fullScreen)
        {
            wasMaximized = WindowState == FormWindowState.Maximized;
            WindowState = FormWindowState.Normal;           // a maximized window would stay above the taskbar's edge
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.Sizable;
            if (wasMaximized) WindowState = FormWindowState.Maximized;
        }
    }

    // The window opens where it was closed; the first time it fills the screen.
    void PutWindow()
    {
        Rectangle screen = Screen.PrimaryScreen.WorkingArea;
        var place = new Rectangle(screen.X + screen.Width / 10, screen.Y + screen.Height / 10, screen.Width * 8 / 10, screen.Height * 8 / 10);
        bool maximized = true;
        try
        {
            string[] w = File.ReadAllText(PlaceFile).Split(' ');
            var kept = new Rectangle(int.Parse(w[0]), int.Parse(w[1]), int.Parse(w[2]), int.Parse(w[3]));
            foreach (Screen s in Screen.AllScreens)
            {
                Rectangle seen = Rectangle.Intersect(s.WorkingArea, kept);
                if (seen.Width > 200 && seen.Height > 100) { place = kept; maximized = w[4] == "max"; break; }
            }
        }
        catch { /* first time, or the file is not readable: the defaults above */ }
        StartPosition = FormStartPosition.Manual;
        Bounds = place;
        if (maximized) WindowState = FormWindowState.Maximized;
    }

    void KeepPlace()
    {
        try
        {
            Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            bool max = fullScreen ? wasMaximized : maximizedLast;
            Directory.CreateDirectory(DataFolder);
            File.WriteAllText(PlaceFile, r.X + " " + r.Y + " " + r.Width + " " + r.Height + (max ? " max" : " normal"));
        }
        catch { /* not worth stopping the close for */ }
    }
}
