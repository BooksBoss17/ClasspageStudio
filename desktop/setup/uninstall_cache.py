"""Clean per-user runtime caches before Inno removes the installed program."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import tempfile
from contextlib import closing
from urllib.parse import urlsplit

APP = Path(__file__).resolve().parents[1]
DOCUMENTS = {".html", ".htm", ".htmlppt"}
WEBVIEW = re.compile(r"Classpage-[0-9a-f]{32}", re.I)
RENDER = re.compile(r"classpage-render-[a-z0-9_]{8}", re.I)
LOCAL_CACHES = ("Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache",
                "DawnCache", "Media Cache")

def plain(path):
    """Refuse junctions, symbolic links and redirected ancestors, including the leaf."""
    for part in (path, *path.parents):
        if part.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            return False
    return True

def clear_cache_tree(directory, profile):
    if not directory.is_dir() or not plain(directory):
        return False
    if not directory.resolve().is_relative_to(profile.resolve()):
        raise ValueError("Cache path outside the application profile")
    # Keep the whole cache branch if a user saved a document or a linked item there.
    files, folders = [], []
    def scan_error(exc):
        raise exc
    for dirname, dirs, names in os.walk(directory, onerror=scan_error, followlinks=False):
        base = Path(dirname)
        folders.append(base)
        for name in dirs + names:
            p = base/name
            if not plain(p) or p.suffix.lower() in DOCUMENTS:
                return False
        files.extend(base/n for n in names)
    for file in files:
        if plain(file):
            file.unlink()
    for folder in reversed(folders):
        if plain(folder):
            folder.rmdir()
    return True

def browser_arguments():
    cmd = ('Get-CimInstance Win32_Process -ErrorAction Stop -Filter '
           '"Name=\'msedgewebview2.exe\' OR Name=\'chrome.exe\' OR Name=\'msedge.exe\'" '
           '| ForEach-Object { if ($_.CommandLine) { $_.CommandLine } else { \'UNKNOWN_PROCESS\' } }')
    shell = Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
    cmd = "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);"+cmd
    return subprocess.check_output([str(shell), "-NoProfile", "-NonInteractive", "-Command", cmd],
                                   encoding="utf-8", timeout=20, creationflags=subprocess.CREATE_NO_WINDOW).casefold()

def runtime_caches(app, temp):
    if not plain(app) or not plain(temp):
        raise ValueError("Unexpected redirected program or temporary directory")
    for parent in (app/"app", app/"setup", app/"setup/yaml"):
        cache = parent/"__pycache__"
        if cache.is_dir() and plain(cache):
            for item in cache.iterdir():
                source = item.name.split(".cpython-")[0]+".py"
                if (item.is_file() and plain(item) and (parent/source).is_file()
                        and re.fullmatch(r"[\w]+\.cpython-\d+(?:\.opt-[12])?\.pyc", item.name)):
                    item.unlink()
            if not any(cache.iterdir()):
                cache.rmdir()
    profiles = []
    for entry in temp.iterdir():
        if WEBVIEW.fullmatch(entry.name):
            profile = entry/"webview/EBWebView"
        elif RENDER.fullmatch(entry.name):
            profile = entry/"profile"
        else:
            continue
        if (profile/"Local State").is_file() and plain(profile/"Local State"):
            profiles.append((entry,profile))
    if not profiles:
        return
    args = browser_arguments()
    if "unknown_process" in args:
        raise OSError("Cannot verify ownership of all active browser profiles")
    for entry,profile in profiles:
        if str(entry).casefold() in args:
            continue
        # The browser creates this private profile for one render or desktop session.
        # An exported document or a junction inside it makes disposal of the full profile unsafe.
        if clear_cache_tree(profile, entry):
            for folder in (profile.parent, entry) if profile.parent != entry else (entry,):
                if plain(folder) and not any(folder.iterdir()):
                    folder.rmdir()
            continue
        for name in ("ShaderCache","GrShaderCache","GraphiteDawnCache"):
            clear_cache_tree(profile/name, profile)
        for name in LOCAL_CACHES:
            clear_cache_tree(profile/"Default"/name, profile)

def stale_session(home):
    path = home/"session.json"
    if not path.is_file() or not plain(path):
        return
    raw = path.read_bytes()
    try:
        record = json.loads(raw)
        pid = record["pid"]
        url = urlsplit(record["url"])
        if (type(pid) is not int or not 0 < pid <= 0xffffffff or url.hostname != "127.0.0.1"
                or url.scheme != "http" or not url.fragment.startswith("access=")):
            return
    except (KeyError, ValueError, TypeError):
        return
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel.OpenProcess(0x1000, False, pid)
    if handle:
        kernel.CloseHandle(handle)
    elif ctypes.get_last_error() == 87 and plain(path) and path.read_bytes() == raw:
        path.unlink()

def page_storage(home, clear):
    dbfile = home/"studio.sqlite"
    if not dbfile.is_file() or not plain(dbfile):
        return False
    if any(os.path.lexists(p) and not plain(p) for p in (Path(str(dbfile)+s) for s in ("-wal","-shm","-journal"))):
        raise ValueError("Redirected library journal")
    with closing(sqlite3.connect(dbfile.as_uri()+("?mode=rw" if clear else "?mode=ro"),
                                 timeout=3, uri=True)) as db, db:
        db.execute("PRAGMA trusted_schema=OFF")
        if clear:
            db.execute("BEGIN IMMEDIATE")
        tables = set(db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name IN "
                                "('decks','versions','assets','web_page_cache')").fetchall())
        if len(tables)!=4:
            return False
        if not clear:
            return bool(db.execute("SELECT 1 FROM web_page_cache LIMIT 1").fetchone())
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name='web_page_cache'").fetchone():
            raise ValueError("Unexpected web storage trigger")
        db.execute("DELETE FROM web_page_cache")
        return True

if __name__ == "__main__":
    home = Path(os.environ.get("CLASSPAGE_STUDIO_HOME") or Path(os.environ["LOCALAPPDATA"])/"ClasspageStudio")
    action, = sys.argv[1:]
    if action == "has-page-data":
        sys.exit(0 if page_storage(home,False) else 1)
    if action == "clear-page-data":
        page_storage(home,True)
    elif action == "clean-runtime":
        stale_session(home)
        runtime_caches(APP,Path(tempfile.gettempdir()))
    else:
        raise SystemExit("Unknown cleanup operation")
