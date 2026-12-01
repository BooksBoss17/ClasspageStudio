using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// One private service per application. The library can also be accessed by Keye MCP.
internal sealed class Backend : IDisposable
{
    internal Uri Origin { get; private set; }
    internal string Token { get; private set; }
    internal string SaveSecret { get; private set; }
    internal string Deck { get; private set; }
    private Process process;

    internal async Task Start(string home, string file)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string script = Path.Combine(root, "app", "studio.py");
        string args = "-B -X utf8 " + Quote(script) + " --desktop --home " + Quote(home);
        if (file != null) args += " --open " + Quote(file);
        var info = new ProcessStartInfo(Path.Combine(root, "runtime", "python.exe"), args) {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        process = Process.Start(info);
        var error = process.StandardError.ReadToEndAsync();
        var handshake = process.StandardOutput.ReadLineAsync();
        if (await Task.WhenAny(handshake, Task.Delay(TimeSpan.FromMinutes(file == null ? 1 : 22))) != handshake)
            throw new TimeoutException("幻灯片服务启动超时。");
        string line = await handshake;
        if (String.IsNullOrWhiteSpace(line)) {
            string reason = (await error).Trim();
            throw new IOException("幻灯片服务未能启动。\n" + reason.Substring(Math.Max(0, reason.Length - 500)));
        }
        var message = new JavaScriptSerializer().Deserialize<Dictionary<string,string>>(line);
        var uri = new Uri(message["url"]);
        if (uri.Scheme != "http" || uri.Host != "127.0.0.1" || !uri.Fragment.StartsWith("#access="))
            throw new InvalidDataException("本地幻灯片服务地址无效。");
        Origin = new Uri(uri.GetLeftPart(UriPartial.Authority));
        Token = uri.Fragment.Substring("#access=".Length);
        Deck = message["deck"];
        SaveSecret = message["saveSecret"];
    }

    // Quote Windows command line arguments, including trailing backslashes.
    private static string Quote(string value)
    {
        if (value.Contains("\"")) throw new ArgumentException("路径包含双引号。");
        int tail = value.Length - value.TrimEnd('\\').Length;
        return "\"" + value + new string('\\', tail) + "\"";
    }

    public void Dispose()
    {
        if (process == null) return;
        try {
            process.StandardInput.Close();
            if (!process.WaitForExit(3500)) {
                process.Kill();
                process.WaitForExit(3000);
            }
        } catch (InvalidOperationException) {
            // The service has already exited.
        } finally {
            process.Dispose();
            process = null;
        }
    }
}
