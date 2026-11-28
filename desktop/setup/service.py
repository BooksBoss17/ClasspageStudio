"""Launch the MCP using the same library selection as the desktop app."""
import os
from pathlib import Path
import runpy
import sys

app = Path(__file__).resolve().parents[1] / "app"
home = os.environ.get("CLASSPAGE_STUDIO_HOME") or str(Path(os.environ["LOCALAPPDATA"]) / "ClasspageStudio")
sys.path.insert(0, str(app))
sys.argv = [str(app / "studio.py"), "--home", home, "mcp"]
runpy.run_path(sys.argv[0], run_name="__main__")
