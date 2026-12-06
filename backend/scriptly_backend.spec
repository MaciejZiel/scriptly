from PyInstaller.utils.hooks import collect_submodules


hiddenimports = []
for package_name in ("faster_whisper", "imageio_ffmpeg", "yt_dlp", "deep_translator"):
    hiddenimports += collect_submodules(package_name)


a = Analysis(
    ["desktop_main.py"],
    pathex=["."],
    binaries=[],
    datas=[("assets/fonts", "assets/fonts")],
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="scriptly-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
)
