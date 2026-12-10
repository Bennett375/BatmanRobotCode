// Main Skills Sim as a Windows program: one window that shows the simulator, with no browser and no internet.
//
// Where the simulator's files come from:
//   - "model-3d" lies beside the program: that folder is used, so a change to it shows the next time the program
//     is opened.
//   - otherwise: the copy packed into the program when it was built (tools\build-app.ps1).
// Routes saved in the route editor go to robot-copy\static in the first case (mirrored to the repository's
// static\ folder when it is there), and to Documents\Main Skills Sim\static in the second.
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
using System.IO.Ports;
using System.Management;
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
    readonly string routes;          // where routes are saved (robot-copy\static, or Documents\Main Skills Sim\static)
    readonly string mirror;          // the repository's static\ folder, when the simulator sits inside the repository
    readonly string recordings;      // where recordings of the real robot beside the simulator are saved
    readonly Dictionary<string, byte[]> packed = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
    const string StaticPath = "robot-copy/static/";

    public SimFiles()
    {
        string here = AppDomain.CurrentDomain.BaseDirectory;
        if (File.Exists(Path.Combine(here, "model-3d\\index.html")) && Directory.Exists(Path.Combine(here, "robot-copy\\static")))
        {
            folder = here;
            routes = Path.Combine(here, "robot-copy\\static");
            DirectoryInfo parent = new DirectoryInfo(here).Parent;
            // Only mirror into the robot repository, where src\ and static\ sit beside main-skills-sim.
            if (parent != null && Directory.Exists(Path.Combine(parent.FullName, "static")) && Directory.Exists(Path.Combine(parent.FullName, "src"))) mirror = Path.Combine(parent.FullName, "static");
            recordings = Path.Combine(here, "recordings");
            return;
        }
        routes = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Main Skills Sim\\static");
        recordings = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Main Skills Sim\\recordings");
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
        if (path.StartsWith(StaticPath, StringComparison.OrdinalIgnoreCase))
        {
            // A saved route is asked for by its .auton.json name; older versions saved .txt instead.
            Match m = Regex.Match(path.Substring(StaticPath.Length), "^([a-z0-9][a-z0-9-]{0,39})\\.(auton\\.json|txt)$");
            if (m.Success)
            {
                string slug = m.Groups[1].Value;
                byte[] saved = m.Groups[2].Value == "txt" ? ReadFile(OldRouteFile(slug)) : ReadFile(RouteFile(slug));
                if (saved != null) return saved;
            }
        }
        if (folder == null) { byte[] bytes; return packed.TryGetValue(path, out bytes) ? bytes : null; }
        // Nothing beside the simulator's own two folders is ever handed out.
        if (!path.StartsWith("model-3d/", StringComparison.OrdinalIgnoreCase) && !path.StartsWith(StaticPath, StringComparison.OrdinalIgnoreCase)) return null;
        return ReadFile(Path.Combine(folder, path.Replace('/', '\\')));
    }

    static byte[] ReadFile(string file) { return File.Exists(file) ? File.ReadAllBytes(file) : null; }
    // Routes are saved as SLUG.auton.json (the batman.auton format); older versions saved SLUG.txt.
    string RouteFile(string slug) { return Path.Combine(routes, slug + ".auton.json"); }
    string OldRouteFile(string slug) { return Path.Combine(routes, slug + ".txt"); }

    // The same three addresses as model-3d\serve.ps1: the list of saved routes, save one, delete one. And one the
    // browser version does not have: POST api/recordings/save?name=SLUG writes a recording of the real robot beside
    // the simulator (robot-link.js) as recordings\SLUG.json.
    public string RouteApi(string path, string method, string slug, Stream body, out int status)
    {
        status = 200;
        if (path == "api/recordings/save" && method == "POST")
        {
            if (!Regex.IsMatch(slug, "^[a-z0-9][a-z0-9-]{0,59}$")) { status = 400; return Failed("the name must be 1 to 60 letters, digits or dashes"); }
            string json = "";
            if (body != null) using (var reader = new StreamReader(body, new UTF8Encoding(false))) json = reader.ReadToEnd();
            if (json.Length < 2 || json.Length > 20000000) { status = 413; return Failed("the recording is empty or too long"); }
            Directory.CreateDirectory(recordings);
            string saved = Path.Combine(recordings, slug + ".json");
            File.WriteAllText(saved, json, new UTF8Encoding(false));
            return "{\"ok\":true,\"file\":" + Quote(saved) + "}";
        }
        if (path == "api/routes" && method == "GET") return RouteList();
        if (method != "POST" || (path != "api/routes/save" && path != "api/routes/delete")) { status = 404; return Failed("no such address"); }
        if (!Regex.IsMatch(slug, "^[a-z0-9][a-z0-9-]{0,39}$")) { status = 400; return Failed("the name must be 1 to 40 letters, digits or dashes"); }
        string file = RouteFile(slug);
        if (path == "api/routes/delete")
        {
            if (File.Exists(file)) File.Delete(file);
            if (File.Exists(OldRouteFile(slug))) File.Delete(OldRouteFile(slug));
            if (mirror != null)
            {
                string mirrorFile = Path.Combine(mirror, slug + ".auton.json");
                if (File.Exists(mirrorFile)) File.Delete(mirrorFile);
                string mirrorOld = Path.Combine(mirror, slug + ".txt");
                if (File.Exists(mirrorOld)) File.Delete(mirrorOld);
            }
            return "{\"ok\":true}";
        }
        string text = "";
        if (body != null) using (var reader = new StreamReader(body, new UTF8Encoding(false))) text = reader.ReadToEnd();
        if (text.Length < 1 || text.Length > 400000) { status = 413; return Failed("the route is empty or too long"); }
        Directory.CreateDirectory(routes);
        File.WriteAllText(file, text, new UTF8Encoding(false));
        if (mirror != null)
        {
            Directory.CreateDirectory(mirror);
            File.WriteAllText(Path.Combine(mirror, slug + ".auton.json"), text, new UTF8Encoding(false));
        }
        return "{\"ok\":true,\"file\":" + Quote(file) + "}";
    }

    string RouteList()
    {
        var list = new StringBuilder();
        if (Directory.Exists(routes))
        {
            var files = new List<string>(Directory.GetFiles(routes, "*.auton.json"));
            files.Sort(StringComparer.OrdinalIgnoreCase);
            var seen = new HashSet<string>();
            foreach (string f in files)
            {
                string file = Path.GetFileName(f);
                string slug = file.Substring(0, file.Length - ".auton.json".Length);
                if (!Regex.IsMatch(slug, "^[a-z0-9][a-z0-9-]{0,39}$") || !seen.Add(slug)) continue;
                string name = NameInJson(f, slug);
                if (list.Length > 0) list.Append(',');
                list.Append("{\"slug\":" + Quote(slug) + ",\"name\":" + Quote(name) + "}");
            }
        }
        return "{\"ok\":true,\"routes\":[" + list + "]}";
    }

    // The route's name, from "name" in the JSON.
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

// The link to the real robot: reads the robot program's output (what `pros terminal` shows) through a USB cable to
// the VEX controller, which passes it on from the brain by radio, or to the brain itself. Only reads: nothing is
// ever sent to the robot program. Each line of output goes to Line; the "@sim" lines are the robot's state
// (include/robot/sim_link.hpp in the robot code).
//
// How the output travels, as PROS does it (pros-cli: v5_device.py, v5_wireless_port.py, v5_user_device.py):
//   - The program's output comes in frames: COBS-encoded, each ended by a 0 byte; decoded, the first 4 bytes say
//     which stream it is ("sout" for printf, "serr" for errors) and the rest is the text.
//   - Brain by cable: its "User" port carries those frames as they are.
//   - Controller: it has to be asked. Packets to it are C9 36 B8 47, a command, and for extended commands (56)
//     the extended command, a length, the data and a CRC16 (polynomial 1021, starting at 0). Replies start AA 55.
//     A4 asks what the device is and whether it hears a brain; 56/10 01 01 moves the radio to its faster
//     "download" channel (01 00 moves it back); 56/27 01 40 asks for up to 64 bytes of the program's output.
class RobotLink
{
    public event Action<string> Line;               // one line of the robot program's output
    public event Action<string, string> Status;     // state (off, searching, waiting, connected, error) and words

    Thread thread;
    volatile bool stop;

    public void Start()
    {
        if (thread != null && thread.IsAlive) { stop = false; return; }
        stop = false;
        thread = new Thread(Work);
        thread.IsBackground = true;
        thread.Name = "Robot link";
        thread.Start();
    }

    public void Stop(int waitMs)
    {
        stop = true;
        if (thread != null && waitMs > 0) thread.Join(waitMs);
    }

    void Say(string state, string words) { var s = Status; if (s != null) s(state, words); }

    void Work()
    {
        string fake = Environment.GetEnvironmentVariable("MAIN_SKILLS_SIM_FAKE_ROBOT");
        string lastProblem = null;
        while (!stop)
        {
            try
            {
                if (!string.IsNullOrEmpty(fake)) { PlayFake(fake); continue; }
                string com; bool controller;
                if (!FindPort(out com, out controller))
                {
                    Say("searching", "No VEX controller or brain on USB. Plug the controller into this PC with a USB cable.");
                    Rest(1000);
                    continue;
                }
                using (var port = new SerialPort(com, 115200, Parity.None, 8, StopBits.One))
                {
                    port.ReadTimeout = 1000;
                    port.WriteTimeout = 1000;
                    port.Open();
                    if (controller) ReadController(port, com); else ReadBrain(port, com);
                }
                lastProblem = null;
            }
            catch (Exception e)
            {
                if (stop) break;
                if (e.Message != lastProblem) Say("error", "Lost the link (" + e.Message + "). Trying again.");
                lastProblem = e.Message;
                Rest(1000);
            }
        }
        Say("off", "Not connected.");
    }

    void Rest(int ms) { for (int i = 0; i < ms && !stop; i += 50) Thread.Sleep(50); }

    // The VEX USB ports Windows knows about now: a controller (product 0503, or "Controller" in its name) or a
    // brain's user port ("User" in its name). A brain by cable is used first, as it needs no radio.
    static bool FindPort(out string com, out bool controller)
    {
        com = null; controller = false;
        string brain = null, joystick = null;
        using (var search = new ManagementObjectSearcher("SELECT Name, PNPDeviceID FROM Win32_PnPEntity WHERE PNPDeviceID LIKE 'USB\\\\VID_2888%'"))
            foreach (ManagementObject device in search.Get())
            {
                string name = (device["Name"] as string) ?? "", id = ((device["PNPDeviceID"] as string) ?? "").ToUpperInvariant();
                Match m = Regex.Match(name, "\\((COM\\d+)\\)");
                if (!m.Success) continue;
                if (id.Contains("PID_0503") || name.Contains("Controller")) { if (joystick == null) joystick = m.Groups[1].Value; }
                else if (name.Contains("User") || id.Contains("MI_02")) brain = m.Groups[1].Value;
            }
        if (brain != null) { com = brain; return true; }
        if (joystick != null) { com = joystick; controller = true; return true; }
        return false;
    }

    // ---------- brain by cable: the frames come by themselves ----------
    void ReadBrain(SerialPort port, string com)
    {
        Say("connected", "Connected to the brain by cable (" + com + ").");
        var frames = new FrameReader(this);
        var buffer = new byte[512];
        while (!stop)
        {
            int n;
            try { n = port.Read(buffer, 0, buffer.Length); }
            catch (TimeoutException) { continue; }
            frames.Add(buffer, 0, n);
        }
    }

    // ---------- controller: ask it for the output, again and again ----------
    void ReadController(SerialPort port, string com)
    {
        byte[] info = Ask(port, 0xA4);
        if (info.Length < 7 || info[5] != 0x11) throw new IOException("the device on " + com + " did not answer as a V5 controller");
        if ((info[6] & 0x02) == 0)
        {
            Say("waiting", "The controller is plugged in (" + com + ") but does not hear a brain. Turn the robot on.");
            Rest(1000);
            return;
        }
        AskExtended(port, 0x10, new byte[] { 1, 1 });          // the radio's faster "download" channel
        try
        {
            Thread.Sleep(250);
            var heard = DateTime.UtcNow.AddSeconds(5);
            while ((Ask(port, 0xA4)[6] & 0x02) == 0)
            {
                if (DateTime.UtcNow > heard) throw new IOException("the controller lost the brain while changing channel");
                Thread.Sleep(250);
            }
            Say("connected", "Connected to the robot through the controller (" + com + ").");
            var frames = new FrameReader(this);
            while (!stop)
            {
                byte[] got = AskExtended(port, 0x27, new byte[] { 1, 0x40 });
                // The reply's first byte is not output (PROS drops it the same way).
                if (got.Length > 1) frames.Add(got, 1, got.Length - 1); else Thread.Sleep(20);
            }
        }
        finally
        {
            try { AskExtended(port, 0x10, new byte[] { 1, 0 }); } catch (Exception) { }   // back to the normal channel
        }
    }

    static readonly byte[] Head = { 0xC9, 0x36, 0xB8, 0x47 };

    // A simple command; returns the reply's data.
    static byte[] Ask(SerialPort port, byte command)
    {
        port.DiscardInBuffer();
        port.Write(new byte[] { Head[0], Head[1], Head[2], Head[3], command }, 0, 5);
        return Reply(port, command, false);
    }

    // An extended command; returns the reply's data after the ACK.
    static byte[] AskExtended(SerialPort port, byte command, byte[] data)
    {
        var packet = new List<byte>(Head);
        packet.Add(0x56); packet.Add(command);
        if (data.Length >= 0x80) { packet.Add((byte)((data.Length >> 8) | 0x80)); packet.Add((byte)(data.Length & 0xFF)); }
        else packet.Add((byte)data.Length);
        packet.AddRange(data);
        ushort crc = Crc16(packet, 0, packet.Count);
        packet.Add((byte)(crc >> 8)); packet.Add((byte)(crc & 0xFF));
        port.DiscardInBuffer();
        port.Write(packet.ToArray(), 0, packet.Count);
        return Reply(port, command, true);
    }

    static byte[] Reply(SerialPort port, byte command, bool extended)
    {
        var frame = new List<byte>();
        // AA 55 starts the reply
        int last = -1;
        var until = DateTime.UtcNow.AddSeconds(2);
        while (true)
        {
            int b = port.ReadByte();
            if (last == 0xAA && b == 0x55) break;
            last = b;
            if (DateTime.UtcNow > until) throw new TimeoutException("no reply from the controller");
        }
        frame.Add(0xAA); frame.Add(0x55);
        int cmd = port.ReadByte(); frame.Add((byte)cmd);
        int length = port.ReadByte(); frame.Add((byte)length);
        if (cmd == 0x56 && (length & 0x80) != 0) { int low = port.ReadByte(); frame.Add((byte)low); length = ((length & 0x7F) << 8) + low; }
        byte[] payload = ReadExactly(port, length);
        frame.AddRange(payload);
        if (!extended) return payload;
        if (cmd != 0x56 || payload.Length < 4 || payload[0] != command) throw new IOException("an unexpected reply from the controller");
        // The CRC of a whole good reply comes out as 0. Checked with and without the AA 55, as either may be meant.
        if (Crc16(frame, 0, frame.Count) != 0 && Crc16(frame, 2, frame.Count - 2) != 0) throw new IOException("a damaged reply from the controller");
        if (payload[1] != 0x76) throw new IOException("the controller refused a request (code " + payload[1].ToString("X2") + ")");
        var data = new byte[payload.Length - 4];
        Array.Copy(payload, 2, data, 0, data.Length);
        return data;
    }

    static byte[] ReadExactly(SerialPort port, int count)
    {
        var bytes = new byte[count];
        int got = 0;
        while (got < count) got += port.Read(bytes, got, count - got);
        return bytes;
    }

    static ushort Crc16(IList<byte> bytes, int from, int count)
    {
        ushort crc = 0;
        for (int i = from; i < from + count; i++)
        {
            crc ^= (ushort)(bytes[i] << 8);
            for (int k = 0; k < 8; k++) crc = (crc & 0x8000) != 0 ? (ushort)((crc << 1) ^ 0x1021) : (ushort)(crc << 1);
        }
        return crc;
    }

    // ---------- pretend robot, for testing without one ----------
    // MAIN_SKILLS_SIM_FAKE_ROBOT names a file of what a brain sends (COBS frames); it is played one frame per
    // 100 ms, over and over, as if it came from the brain by cable.
    void PlayFake(string file)
    {
        byte[] all = File.ReadAllBytes(file);
        Say("connected", "Connected to a pretend robot (" + Path.GetFileName(file) + ").");
        var frames = new FrameReader(this);
        int start = 0;
        while (!stop)
        {
            int end = Array.IndexOf(all, (byte)0, start);
            if (end < 0) { start = 0; continue; }
            frames.Add(all, start, end - start + 1);
            start = end + 1 >= all.Length ? 0 : end + 1;
            Thread.Sleep(100);
        }
    }

    // Splits the bytes into frames, decodes them and hands on the text a line at a time.
    class FrameReader
    {
        readonly RobotLink link;
        readonly List<byte> frame = new List<byte>();
        readonly StringBuilder text = new StringBuilder();
        public FrameReader(RobotLink link) { this.link = link; }

        public void Add(byte[] bytes, int from, int count)
        {
            for (int i = from; i < from + count; i++)
            {
                if (bytes[i] != 0) { if (frame.Count < 4096) frame.Add(bytes[i]); continue; }
                byte[] data = Cobs(frame);
                frame.Clear();
                if (data == null || data.Length < 4) continue;
                string stream = Encoding.ASCII.GetString(data, 0, 4);
                if (stream != "sout" && stream != "serr") continue;
                foreach (char c in Encoding.UTF8.GetString(data, 4, data.Length - 4))
                {
                    if (c == '\n') { Hand(text.ToString().TrimEnd('\r')); text.Clear(); }
                    else if (text.Length < 2000) text.Append(c);
                }
            }
        }

        void Hand(string line) { var l = link.Line; if (l != null && line.Length > 0) l(line); }

        static byte[] Cobs(List<byte> src)
        {
            var output = new List<byte>(src.Count);
            int i = 0;
            while (i < src.Count)
            {
                int code = src[i++];
                if (code == 0) return null;
                for (int k = 1; k < code; k++) { if (i >= src.Count) return null; output.Add(src[i++]); }
                if (code < 0xFF && i < src.Count) output.Add(0);
            }
            return output.ToArray();
        }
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
    readonly RobotLink link = new RobotLink();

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
        FormClosing += delegate { KeepPlace(); link.Stop(800); };   // the wait lets the controller's radio go back to its normal channel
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
                string said = e.WebMessageAsJson;
                if (said == "\"full-screen\"") BeginInvoke(new Action(SwitchFullScreen));
                else if (said == "\"robot-connect\"") link.Start();
                else if (said == "\"robot-disconnect\"") link.Stop(0);
            };
            // The real robot's output goes to the page (robot-link.js) as messages.
            link.Line += delegate(string line) { ToPage("line", line); };
            link.Status += delegate(string state, string words) { ToPage("status:" + state, words); };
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

    // A message for the page, from any thread: { robot: KIND, text: TEXT }.
    void ToPage(string kind, string text)
    {
        var message = new Dictionary<string, object>();
        message["robot"] = kind;
        message["text"] = text;
        string json = new JavaScriptSerializer().Serialize(message);
        try
        {
            BeginInvoke(new Action(delegate
            {
                if (!IsDisposed && view.CoreWebView2 != null) view.CoreWebView2.PostWebMessageAsJson(json);
            }));
        }
        catch (InvalidOperationException) { }        // the window is closing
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
            case ".ttf": return "font/ttf";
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
