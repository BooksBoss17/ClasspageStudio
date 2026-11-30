# 官网本地预览与发行包同步

站点文件位于 `site/`。首次从源码签出后，在项目根目录使用 Python 3.11+ 生成下载目录和对应版本信息。

```shell
python site-tools/sync_release.py
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

浏览器打开 `http://127.0.0.1:8000/`。同步命令从 BooksBoss17/ClasspageStudio 读取最新正式版本，将官方安装包与 SHA256SUMS.txt 的大小和 SHA-256 同 GitHub 记录逐一比对，再读取清单校验安装包。已有官方附件时可传 `--asset-dir <目录>`。只有所有检查成功后才会切换 release.js。下载数据和生成的版本文件留在运行目录。

官网通过静态 HTTP 即可工作。面向杭州 ECS 的示例 Caddyfile 使用 `/srv/classpage/site` 为站点根目录。上线时生成并复制完整站点（含 downloads 及 release.js），填写实际备案信息，按已备案域名配置 DNS，再验证 HTTPS、Range 下载和安装包摘要。同步程序支持 `--site /srv/classpage/site`，运行账户需要站点目录及其父目录中的暂存、锁文件写入权限。定时调用和外部视频托管可在正式部署时配置。
