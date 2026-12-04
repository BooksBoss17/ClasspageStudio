"""Regression checks for uninstall cache ownership, protected documents, and library data."""
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

script = Path(__file__).resolve().parents[1]/"desktop/setup/uninstall_cache.py"
spec = importlib.util.spec_from_file_location("keye_cleanup", script)
clean = importlib.util.module_from_spec(spec)
spec.loader.exec_module(clean)

@unittest.skipUnless(os.name == "nt", "Windows desktop uninstaller")
class UninstallTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.temp = self.root/"temp"
        self.app = self.root/"app"
        self.temp.mkdir()
        self.app.mkdir()

    def profile(self, letter):
        path = self.temp/("Classpage-"+letter*32)/"webview/EBWebView"
        path.mkdir(parents=True)
        (path/"Local State").write_text("{}")
        return path

    def test_idle_profile_removed_active_and_unidentified_folders_kept(self):
        idle = self.profile("a")
        active = self.profile("b")
        other = self.temp/"Classpage-similar"
        other.mkdir()
        (other/"data").write_text("keep")
        with patch.object(clean, "browser_arguments", return_value=str(active).casefold()):
            clean.runtime_caches(self.app, self.temp)
            clean.runtime_caches(self.app, self.temp)
        self.assertFalse(idle.parents[1].exists())
        self.assertTrue((active/"Local State").is_file())
        self.assertTrue((other/"data").is_file())

    def test_protect_documents_assets_and_unrelated_targets(self):
        profile = self.profile("c")
        cache = profile/"Default/Code Cache"
        cache.mkdir(parents=True)
        (cache/"bytecode").write_bytes(b"discard")
        project = profile/"Default/GPUCache"
        project.mkdir()
        for n in ("Deck.HTML","Deck.HtMlPpT","image.png"):
            (project/n).write_bytes(n.encode())
        outside = self.root/"outside"
        outside.mkdir()
        (outside/"private").write_text("keep")
        # A standard-user Windows junction is sufficient; no symlink privilege needed.
        import subprocess
        subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",
                        "New-Item -ItemType Junction -Path $env:TEST_LINK -Target $env:TEST_TARGET | Out-Null"],
                       check=True,env=dict(os.environ,TEST_LINK=str(profile/"Default/Cache"),TEST_TARGET=str(outside)),
                       creationflags=subprocess.CREATE_NO_WINDOW)
        with patch.object(clean,"browser_arguments",return_value=""):
            clean.runtime_caches(self.app,self.temp)
        self.assertFalse(cache.exists())
        self.assertTrue((outside/"private").is_file())
        for n in ("Deck.HTML","Deck.HtMlPpT","image.png"):
            self.assertEqual((project/n).read_bytes(),n.encode())

    def test_page_storage_opt_in_only(self):
        file = self.root/"studio.sqlite"
        with sqlite3.connect(file) as db:
            for name in ("web_page_cache","decks","versions","assets"):
                db.execute("CREATE TABLE "+name+"(v TEXT)")
                db.execute("INSERT INTO "+name+" VALUES(?)",(name,))
        try:
            self.assertTrue(clean.page_storage(self.root,False))
            self.assertTrue(clean.page_storage(self.root,True))
            self.assertFalse(clean.page_storage(self.root,False))
            for name in ("decks","versions","assets"):
                self.assertEqual(db.execute("SELECT v FROM "+name).fetchone()[0],name)
        finally:
            db.close()
        self.assertFalse(clean.page_storage(self.root/"missing",False))

    def test_session_preserves_live_and_unrecognised_receipts(self):
        file = self.root/"session.json"
        for entry in ({"pid":os.getpid(),"url":"http://127.0.0.1:80/#access=fake"},
                      {"other":"user content"}):
            file.write_text(json.dumps(entry))
            clean.stale_session(self.root)
            self.assertEqual(json.loads(file.read_bytes()),entry)
