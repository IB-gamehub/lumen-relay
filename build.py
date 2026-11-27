"""Bundle the game into one offline HTML file using Python's standard library."""
from base64 import b64encode
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent

def data_url(path, content_type):
    data = b64encode((ROOT / path).read_bytes()).decode("ascii")
    return f"data:{content_type};base64,{data}"

def build(destination):
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>\n{css}\n</style>")
    def script(match):
        path = match[1]
        js = (ROOT / path).read_text(encoding="utf-8")
        if path == "app.js":
            for sound in ("break", "solved"):
                wav = f"assets/{sound}.wav"
                js = js.replace(wav, data_url(wav, "audio/wav"))
        js = re.sub(r"^//# sourceMappingURL=.*$", "", js, flags=re.MULTILINE)
        return "<script>\n" + js.replace("</script", r"<\/script") + "\n</script>"
    # Keep styles and scripts in dependency order, after the document body.
    matches = re.compile(r'<script src="([^"]+)" defer></script>')
    html = matches.sub("", html).replace("</body>", "\n".join(script(item) for item in matches.finditer(
        (ROOT / "index.html").read_text(encoding="utf-8"))) + "\n</body>")
    Path(destination).write_text(html, encoding="utf-8")

if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else ROOT / "Lumen_Relay.html")
