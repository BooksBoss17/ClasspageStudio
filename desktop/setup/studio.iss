#define Product "课页 Studio"
[Setup]
AppId=ClasspageStudio.Desktop
AppName={#Product}
AppVersion=1.2.0
AppPublisher=BooksBoss17
AppPublisherURL=https://github.com/BooksBoss17/ClasspageStudio
AppSupportURL=https://github.com/BooksBoss17/ClasspageStudio/issues
DefaultDirName={localappdata}\Programs\ClasspageStudio
DefaultGroupName={#Product}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
WizardStyle=modern
OutputDir={#BuildRoot}
OutputBaseFilename=ClasspageStudio-Setup-x64
SetupIconFile=..\studio.ico
UninstallDisplayIcon={app}\ClasspageStudio.exe
Compression=lzma2
SolidCompression=yes
CloseApplications=no
RestartApplications=no
UsePreviousTasks=yes
DisableDirPage=yes
DisableWelcomePage=no
ShowLanguageDialog=no

[Tasks]
Name: codex; Description: "Codex"; GroupDescription: "为以下 Agent 登记 Studio MCP"; Check: HasCodex
Name: dsh; Description: "DeepSeek Harness 桌面版"; GroupDescription: "为以下 Agent 登记 Studio MCP"; Check: HasDSH
Name: workbuddy; Description: "WorkBuddy"; GroupDescription: "为以下 Agent 登记 Studio MCP"; Check: HasWorkBuddy
Name: desktopicon; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式"; Flags: unchecked

[Files]
#include BuildRoot + "\files.iss"
Source: "{#BuildRoot}\net48.exe"; Flags: dontcopy
Source: "{#BuildRoot}\webview.exe"; Flags: dontcopy

[Icons]
Name: "{group}\课页 Studio"; Filename: "{app}\ClasspageStudio.exe"
Name: "{group}\课页播放器"; Filename: "{app}\ClasspagePlayer.exe"
Name: "{userdesktop}\课页 Studio"; Filename: "{app}\ClasspageStudio.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\ClasspageStudio.exe"; Description: "打开课页 Studio"; Flags: postinstall nowait skipifsilent unchecked

[UninstallRun]
Filename: "{app}\runtime\python.exe"; Parameters: "-B -X utf8 ""{app}\setup\agents.py"" remove codex dsh workbuddy"; Flags: runhidden waituntilterminated; RunOnceId: RemoveClasspageRegistrations

[Code]
var
  AgentFailure: Boolean;

function NeedsFile(Name, Expected: String): Boolean;
var Dest: String;
begin
  Dest := ExpandConstant('{app}\') + Name;
  Result := True;
  if FileExists(Dest) then
    Result := CompareText(GetSHA256OfFile(Dest), Expected) <> 0;
end;

function HasCodex: Boolean;
begin
  Result := DirExists(ExpandConstant('{%USERPROFILE}\.codex')) or (GetEnv('CODEX_HOME') <> '');
end;

function HasDSH: Boolean;
begin
  Result := DirExists(ExpandConstant('{%USERPROFILE}\.dsh')) or (GetEnv('DSH_HOME') <> '') or
            FileExists(ExpandConstant('{localappdata}\Programs\DeepSeek Harness\DeepSeek Harness.exe'));
end;

function HasWorkBuddy: Boolean;
begin
  Result := DirExists(ExpandConstant('{%USERPROFILE}\.workbuddy')) or
            FileExists(ExpandConstant('{pf64}\WorkBuddy\WorkBuddy.exe'));
end;

function HasFramework: Boolean;
var Release: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM32, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Release) and (Release >= 528040);
end;

function RuntimeAt(Root: Integer): Boolean;
var V: String; Parsed: Int64;
begin
  Result := RegQueryStringValue(Root,'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) and
            StrToVersion(V, Parsed) and (Parsed > 0);
end;

function HasWebView: Boolean;
begin
  Result := RuntimeAt(HKCU) or RuntimeAt(HKLM32);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var RC: Integer;
begin
  Result := '';
  Log('Checking .NET Framework 4.8 and WebView2 Runtime');
  if not HasFramework then begin
    ExtractTemporaryFile('net48.exe');
    if not ShellExec('runas',ExpandConstant('{tmp}\net48.exe'),'/passive /norestart','',SW_SHOW,ewWaitUntilTerminated,RC) then begin
      Result := '.NET Framework 安装未启动。请允许 Windows 的权限提示后重试。'; exit;
    end;
    if (RC = 3010) or (RC = 1641) then begin
      NeedsRestart := True; Result := '.NET Framework 要求重新启动 Windows。重启后再次打开此安装包。'; exit;
    end;
    if (RC <> 0) or not HasFramework then begin
      Result := Format('.NET Framework 4.8 补装未完成（%d）。检查网络或完成系统更新后重试。',[RC]); exit;
    end;
  end;
  if not HasWebView then begin
    ExtractTemporaryFile('webview.exe');
    if not Exec(ExpandConstant('{tmp}\webview.exe'),'/silent /install','',SW_HIDE,ewWaitUntilTerminated,RC) or not HasWebView then
      Result := Format('WebView2 Runtime 补装未完成（%d）。检查网络连接后重试。',[RC]);
  end;
  if Result = '' then Log('Both required runtimes verified');
end;

procedure CurStepChanged(Step: TSetupStep);
var Hosts, Command: String; RC: Integer;
begin
  if Step <> ssPostInstall then exit;
  Hosts := '';
  if WizardIsTaskSelected('codex') then Hosts := Hosts + ' codex';
  if WizardIsTaskSelected('dsh') then Hosts := Hosts + ' dsh';
  if WizardIsTaskSelected('workbuddy') then Hosts := Hosts + ' workbuddy';
  Log('Studio MCP registration tasks:' + Hosts);
  if Hosts = '' then exit;
  Command := '-B -X utf8 "' + ExpandConstant('{app}\setup\agents.py') + '" install' + Hosts;
  if (not Exec(ExpandConstant('{app}\runtime\python.exe'),Command,'',SW_HIDE,ewWaitUntilTerminated,RC)) or (RC <> 0) then begin
    AgentFailure := True;
    SuppressibleMsgBox('Studio 已安装。部分 Agent 登记失败。请查看 %LOCALAPPDATA%\ClasspageStudio\agent-setup-error.txt，处理后可重新运行安装程序。',mbError,MB_OK,IDOK);
  end;
end;

function GetCustomSetupExitCode: Integer;
begin
  if AgentFailure then Result := 3 else Result := 0;
end;

[Messages]
WelcomeLabel1=安装课页 Studio
WelcomeLabel2=安装程序将检查运行环境，按需联网补装，然后安装操作台和播放器。请先关闭正在运行的课页 Studio。
SelectTasksLabel2=选择需要接入的 Agent。配置生效后，在 Studio 中生成配对提示词并粘贴到目标聊天。
FinishedLabel=课页 Studio 已安装。请在所选 Agent 中重新加载工具；若未显示，可正常退出并重新打开该 Agent。WorkBuddy 首次接入请在自定义连接器中信任 classpage。
