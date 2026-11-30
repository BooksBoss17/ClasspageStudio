# 课页 Studio 桌面版

适用于 Windows x64，需要 .NET Framework 4.8 和 Microsoft Edge WebView2 Runtime。程序包内附 CPython 3.13.11、WebView2 SDK 1.0.3537.50 的运行组件和对应的许可证。缺少 WebView2 时安装微软提供的 [Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

- 解压整个压缩包，在同一目录双击 **ClasspageStudio.exe** 打开操作台。无文件启动进入主页，点击最近课件卡片继续编辑，或选择“新建课件”“打开文件”；编辑时点左上角品牌返回主页，也可把课页 HTML、PPT、PPTX 拖到这个 exe 上打开。导入 PowerPoint 原件需要本机已注册 WPS 演示接口。
- 在编辑器点 **放映**，播放器会在编辑器所在屏幕从当前页全屏放映。连接多个显示器时，展开底部控制栏点「切换屏幕」可将同一放映窗口移到下一台显示器。Esc 或「退出」返回编辑器；「反馈此刻」回到对应页与动画步。
- 安装后双击 `.htmlppt` 进入 Studio 编辑器，也可以将 `.htmlppt` 或 `.html` 课件拖到 Studio 图标上打开。F5 从第一页放映，Shift+F5 从当前页放映。退出时可选择将本次笔迹保存到课件库。
- 课件库默认在 `%LOCALAPPDATA%/ClasspageStudio/studio.sqlite`，可用 `CLASSPAGE_STUDIO_HOME` 指定编辑工作区。最近打开记录保存在该库中，后台读取和独立放映不会改变排序。同名且文件内容相同的文件通过操作台再次打开时，会继续使用已保存的库内文稿。桌面操作台和指定同一工作区的 Studio MCP 可协同编辑。
- 每个应用进程仅监听本机回环地址，在关闭最后一个主窗口时退出后端。临时 WebView2 用户目录位于系统临时目录。课件、动画和素材可离线工作，在线模型仅在用户配置后使用。

开发构建使用 64 位 Windows 上的 PowerShell，在源码目录调用 `desktop/build.ps1 -OutputDirectory <新的便携目录>`。首次构建会下载指定版本的两个官方依赖包并校验 SHA256。

### 在操作台与已有 Agent 聊天协作

点协作输入框下方的“＋ 文件”，或从文件夹拖入一个或多个文件。桌面版会把原文件的完整路径逐行放进草稿，可以补充说明、删除路径，或直接发送。任何扩展名都可以引用，Agent 需要有对应的文件访问权限。普通浏览器会先询问是否把文件复制到本机课件库的 `feedback-files` 目录，随后使用副本路径。

1. 打开课件，在底部点击“绑定已有会话”。首次接入时，从“查看本机 MCP 配置”复制 JSON 或 Codex TOML，在聊天宿主中注册并加载。配置自动指向本便携包的解释器和当前课件库。移动便携包后，请重新复制配置。
2. 生成并复制配对提示词，粘贴到要绑定的 Codex、WorkBuddy 或 DSH 聊天。看到聊天名称与“已绑定”后，即可在画布点选或框选对象，在操作台下方发送修改要求。
3. “处理记录”会分别显示排队、会话接收和回复。聊天结束等待后，留言保留，回到同一聊天让它继续领取即可。重新打开操作台时，可在同一课件的绑定面板点击“接回”。

已能访问同一 Codex 共享服务时，可选择验证并启用空闲唤醒。此功能需要 Node 22+，准确的 Codex 线程 ID，以及目标线程中的本次配对提示词。


## 构建 Windows 安装包

在 Windows x64 上准备 Python 3.11 或更新版本、.NET Framework 编译器以及 [Inno Setup 6.7.3](https://github.com/jrsoftware/issrc/releases/tag/is-6_7_3)。运行下列命令，按实际安装位置填写 ISCC.exe 路径。

~~~powershell
python -m pip install PyYAML==6.0.3
powershell -NoProfile -ExecutionPolicy Bypass -File desktop/setup/build.ps1 -BuildRoot build/setup -Compiler "C:/Program Files (x86)/Inno Setup 6/ISCC.exe"
~~~

构建输出为 `build/setup/ClasspageStudio-Setup-x64.exe`。首次构建需要下载上游依赖，或在本地构建缓存复用相同文件。桌面构建脚本检查 CPython 和 WebView2 SDK 的 SHA-256，安装器构建检查微软引导程序的数字签名。源码及第三方许可随包复制。
