using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class StudioWindow : Form
{
    private readonly Backend backend;
    private readonly bool player;
    private readonly StudioWindow editor;
    private readonly WebView2 web = new WebView2();
    private readonly Label loading = new Label();
    private CoreWebView2Environment environment;
    private StudioWindow presentation;
    private bool loaded, canClose, presenterReady;
    private TaskCompletionSource<bool> pendingSave;
    private string currentDeck;
    private readonly string route;

    internal StudioWindow(Backend backend, bool player, StudioWindow editor)
    {
        this.backend = backend;
        this.player = player;
        this.editor = editor;
        route = player ? "/show.html" : "/";
        Text = player ? "课页播放器" : "课页 Studio";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1240, 800);
        MinimumSize = new Size(480, 320);
        BackColor = player ? Color.FromArgb(18,24,27) : Color.FromArgb(249,249,244);
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        loading.Text = player ? "正在准备放映…" : "正在打开课件库…";
        loading.Font = new Font("Microsoft YaHei UI", 14);
        loading.ForeColor = player ? Color.WhiteSmoke : Color.FromArgb(34,73,65);
        loading.TextAlign = ContentAlignment.MiddleCenter;
        loading.Dock = web.Dock = DockStyle.Fill;
        Controls.Add(web);
        Controls.Add(loading);
        if (player) {
            KeyPreview = true;
            KeyDown += EscapePlayer;
            web.KeyDown += EscapePlayer;
            EnterFullscreen(Screen.FromControl(editor ?? this));
        }
        else WindowState = FormWindowState.Maximized;
    }

    private void EscapePlayer(object sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Escape || e.Modifiers != Keys.None || IsDisposed) return;
        e.SuppressKeyPress = true;
        BeginInvoke(new Action(Close));
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (player && keyData == Keys.Escape) {
            BeginInvoke(new Action(Close));
            return true;
        }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    private void EnterFullscreen(Screen screen)
    {
        WindowState = FormWindowState.Normal;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = screen.Bounds;
    }

    private bool Allowed(string url, bool downloads)
    {
        Uri target;
        if (!Uri.TryCreate(url, UriKind.Absolute, out target) ||
            target.GetLeftPart(UriPartial.Authority) != backend.Origin.GetLeftPart(UriPartial.Authority))
            return false;
        return target.AbsolutePath == route || (downloads && !player &&
            Regex.IsMatch(target.AbsolutePath, "^/api/(export|package)/[a-f0-9]{32}$"));
    }

    internal async Task LoadPage(CoreWebView2Environment env, string deck, string slide)
    {
        environment = env;
        currentDeck = deck;
        await web.EnsureCoreWebView2Async(env);
        if (IsDisposed) return;
        var core = web.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsZoomControlEnabled = !player;
        core.NewWindowRequested += (s,e) => { e.Handled = true; };
        core.NavigationStarting += (s,e) => { if (!Allowed(e.Uri, true)) e.Cancel = true; };
        core.PermissionRequested += (s,e) => { e.State = CoreWebView2PermissionState.Deny; };
        core.WebMessageReceived += Message;
        core.DownloadStarting += SaveDownload;
        core.DocumentTitleChanged += (s,e) => { if (core.DocumentTitle.Length > 0) Text = core.DocumentTitle; };
        core.NavigationCompleted += (s,e) => {
            if (!e.IsSuccess) {
                if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    loading.Text = "无法打开课件窗口：" + e.WebErrorStatus;
                return;
            }
            loaded = true;
            loading.Hide();
            web.Focus();
        };
        var cookies = core.CookieManager;
        var cookie = cookies.CreateCookie("studio", backend.Token, "127.0.0.1", "/");
        cookie.IsHttpOnly = true;
        cookie.SameSite = CoreWebView2CookieSameSiteKind.Strict;
        cookies.AddOrUpdateCookie(cookie);
        var address = new UriBuilder(backend.Origin);
        address.Path = route;
        address.Query = (player ? (editor == null ? "" : "editor&") : "desktop&") +
            (player && Screen.AllScreens.Length > 1 ? "multiscreen&" : "") +
            "deck=" + Uri.EscapeDataString(deck ?? "") + "&slide=" + Uri.EscapeDataString(slide ?? "");
        core.Navigate(address.Uri.AbsoluteUri);
    }

    private void SaveDownload(object sender, CoreWebView2DownloadStartingEventArgs e)
    {
        if (player || !Allowed(e.DownloadOperation.Uri, true)) { e.Cancel=true; return; }
        var deferral = e.GetDeferral();
        e.Handled = true;
        // WebView2 callbacks must return before a native modal message loop starts.
        BeginInvoke(new Action(delegate {
            try {
                using (var dialog = new SaveFileDialog {
                    FileName = Path.GetFileName(e.ResultFilePath),
                    Title = "导出课件",
                    Filter = e.ResultFilePath.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)
                        ? "课件包 (*.zip)|*.zip"
                        : e.ResultFilePath.EndsWith(".htmlppt", StringComparison.OrdinalIgnoreCase)
                            ? "课页幻灯片 (*.htmlppt)|*.htmlppt" : "离线 HTML (*.html)|*.html",
                    OverwritePrompt = true
                }) {
                    if (dialog.ShowDialog(this) == DialogResult.OK) e.ResultFilePath = dialog.FileName;
                    else e.Cancel = true;
                }
            } finally { deferral.Complete(); }
        }));
    }

    private async void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Allowed(e.Source,false)) return;
        string msg;
        try { msg = e.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
        if (!player) {
            Match pathsRequest = Regex.Match(msg, "^file-paths:([a-f0-9]{32})$");
            if (pathsRequest.Success) {
                string[] paths = null;
                string error = null;
                try {
                    paths = e.AdditionalObjects.Cast<CoreWebView2File>().Select(f => f.Path).ToArray();
                    if (paths.Length == 0 || paths.Any(p => !Path.IsPathRooted(p) || Directory.Exists(p)))
                        error = "请从本机文件夹选择文件";
                } catch (Exception) {
                    error = "无法读取本机文件路径";
                }
                web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {
                    type="file-paths", id=pathsRequest.Groups[1].Value, paths, error
                }));
                return;
            }
            if (msg == "saved" || msg == "save-failed") {
                if (pendingSave != null) pendingSave.TrySetResult(msg == "saved");
                return;
            }
            Match request = Regex.Match(msg, "^present:([0-9a-f]{32}):([a-zA-Z0-9_-]{1,80})$");
            if (!request.Success) return;
            if (presentation != null) {
                presentation.EnterFullscreen(Screen.FromControl(this));
                presentation.Activate();
                return;
            }
            var child = new StudioWindow(backend,true,this);
            presentation = child;
            child.FormClosed += delegate { presentation=null; if (!IsDisposed) { Activate(); web.Focus(); } };
            child.Show(this);
            try { await child.LoadPage(environment,request.Groups[1].Value,request.Groups[2].Value); }
            catch (Exception ex) { if (!child.IsDisposed) { Program.Alert(ex.Message); child.Close(); } }
            return;
        }
        if (msg == "presenter-ready") presenterReady = true;
        else if (msg == "exit") { canClose = true; BeginInvoke(new Action(Close)); }
        else if (msg == "fullscreen") {
            if (FormBorderStyle == FormBorderStyle.None) {
                var area=Screen.FromControl(this).WorkingArea;
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds=new Rectangle(area.X+area.Width/8,area.Y+area.Height/8,area.Width*3/4,area.Height*3/4);
            } else EnterFullscreen(Screen.FromControl(this));
        } else if (msg == "next-screen") {
            var screens = Screen.AllScreens;
            if (screens.Length > 1) {
                var current = Screen.FromControl(this);
                int index = Array.FindIndex(screens, s => s.DeviceName == current.DeviceName);
                EnterFullscreen(screens[(index + 1) % screens.Length]);
            }
        } else if (editor != null) {
            Match feedback = Regex.Match(msg,"^feedback:([0-9a-f]{32}):([a-zA-Z0-9_-]{1,80}):([0-9]{1,8})$");
            if (feedback.Success && feedback.Groups[1].Value == currentDeck) {
                editor.web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {
                    type="feedback",deck=currentDeck,slide=feedback.Groups[2].Value,step=Int32.Parse(feedback.Groups[3].Value)
                }));
                canClose = true;
                Close();
            }
        }
    }

    protected override async void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.Cancel || canClose || e.CloseReason == CloseReason.WindowsShutDown) return;
        if (player) {
            if (presenterReady && !web.IsDisposed) {
                e.Cancel = true;
                web.CoreWebView2.PostWebMessageAsString("request-exit");
            }
            return;
        }
        if (presentation != null && !presentation.IsDisposed) {
            e.Cancel = true;
            presentation.Activate();
            presentation.Close();
            return;
        }
        if (!loaded) return;
        e.Cancel=true;
        if (pendingSave != null) return;
        pendingSave=new TaskCompletionSource<bool>();
        bool saved=false;
        try {
            web.CoreWebView2.PostWebMessageAsString("flush");
            var task=pendingSave.Task;
            saved=await Task.WhenAny(task,Task.Delay(5000))==task && await task;
        } catch (InvalidOperationException) { }
        finally { pendingSave=null; }
        if (IsDisposed) return;
        if (!saved && MessageBox.Show(this,"未能确认最后一次保存。仍要关闭操作台吗？","课页 Studio",
            MessageBoxButtons.YesNo,MessageBoxIcon.Question) != DialogResult.Yes) return;
        canClose=true;
        BeginInvoke(new Action(Close));
    }
}
