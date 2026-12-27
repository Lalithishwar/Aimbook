"""Apply Aimbook launcher icons, adaptive icons, monochrome icon, and splash screens to Capacitor Android."""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES_SRC = ROOT / "resources"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"

BG_COLOR = (15, 23, 42, 255)  # #0F172A
BG_HEX = "#0F172A"

LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

ADAPTIVE_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}


def make_circle_icon(full_img: Image.Image, size: int) -> Image.Image:
    resized = full_img.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask_size = size * 4
    mask = Image.new("L", (mask_size, mask_size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, mask_size - 1, mask_size - 1), fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def make_splash(emblem: Image.Image, width: int, height: int) -> Image.Image:
    canvas = Image.new("RGBA", (width, height), BG_COLOR)
    logo_size = int(min(width, height) * 0.34)
    logo = emblem.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
    x = (width - logo_size) // 2
    y = (height - logo_size) // 2
    canvas.alpha_composite(logo, (x, y))
    return canvas.convert("RGB")


def main() -> None:
    if not ANDROID_RES.exists():
        raise SystemExit(f"Android res directory not found: {ANDROID_RES}")

    rounded = Image.open(RES_SRC / "icon-rounded-1024.png").convert("RGBA")
    full = Image.open(RES_SRC / "icon-full-1024.png").convert("RGBA")
    foreground = Image.open(RES_SRC / "icon-foreground-1024.png").convert("RGBA")
    mono = Image.open(RES_SRC / "icon-mono-1024.png").convert("RGBA")
    emblem = Image.open(RES_SRC / "splash-emblem-512.png").convert("RGBA")

    # 1. Remove Capacitor's default blue X vector icon files so Android never falls back to them
    for stale in [
        ANDROID_RES / "drawable-v24" / "ic_launcher_foreground.xml",
        ANDROID_RES / "drawable" / "ic_launcher_background.xml",
    ]:
        if stale.exists():
            stale.unlink()
            print(f"Removed default Capacitor asset: {stale}")

    # 2. Generate launcher, round launcher, adaptive foreground, and monochrome icons for all densities
    for folder, size in LEGACY_SIZES.items():
        target_dir = ANDROID_RES / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        rounded.resize((size, size), Image.Resampling.LANCZOS).save(
            target_dir / "ic_launcher.png", format="PNG"
        )
        make_circle_icon(full, size).save(
            target_dir / "ic_launcher_round.png", format="PNG"
        )

    for folder, size in ADAPTIVE_SIZES.items():
        target_dir = ANDROID_RES / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        foreground.resize((size, size), Image.Resampling.LANCZOS).save(
            target_dir / "ic_launcher_foreground.png", format="PNG"
        )
        mono.resize((size, size), Image.Resampling.LANCZOS).save(
            target_dir / "ic_launcher_monochrome.png", format="PNG"
        )
        Image.new("RGBA", (size, size), BG_COLOR).save(
            target_dir / "ic_launcher_background.png", format="PNG"
        )

    # 3. Set solid #0F172A adaptive background color
    values_dir = ANDROID_RES / "values"
    values_dir.mkdir(parents=True, exist_ok=True)
    (values_dir / "ic_launcher_background.xml").write_text(
        f'<?xml version="1.0" encoding="utf-8"?>\n'
        f'<resources>\n'
        f'    <color name="ic_launcher_background">{BG_HEX}</color>\n'
        f'</resources>\n',
        encoding="utf-8",
    )

    # 4. Write adaptive + Android 13+ themed icon descriptors
    anydpi_dir = ANDROID_RES / "mipmap-anydpi-v26"
    anydpi_dir.mkdir(parents=True, exist_ok=True)
    adaptive_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background" />\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
        '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />\n'
        '</adaptive-icon>\n'
    )
    (anydpi_dir / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
    (anydpi_dir / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

    # 5. Overwrite every existing Capacitor splash.png with Aimbook's #0F172A branded splash screen
    splash_files = list(ANDROID_RES.glob("drawable*/splash.png"))
    for splash_path in splash_files:
        with Image.open(splash_path) as existing:
            w, h = existing.size
        make_splash(emblem, w, h).save(splash_path, format="PNG")
        print(f"Updated splash screen: {splash_path} ({w}x{h})")

    # Also ensure base drawable/splash.png exists even if template omits it
    base_splash = ANDROID_RES / "drawable" / "splash.png"
    if not base_splash.exists():
        base_splash.parent.mkdir(parents=True, exist_ok=True)
        make_splash(emblem, 1080, 1920).save(base_splash, format="PNG")

    # 6. Generate crisp white monochrome status-bar / lock-screen notification icon (ic_stat_aimbook)
    notif_sizes = {
        "drawable": 48,
        "drawable-mdpi": 24,
        "drawable-hdpi": 36,
        "drawable-xhdpi": 48,
        "drawable-xxhdpi": 72,
        "drawable-xxxhdpi": 96,
    }
    bbox = mono.getbbox()
    trimmed_mono = mono.crop(bbox) if bbox else mono
    for folder, size in notif_sizes.items():
        out_dir = ANDROID_RES / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        inner = int(size * 0.84)
        resized_mark = trimmed_mono.copy()
        resized_mark.thumbnail((inner, inner), Image.Resampling.LANCZOS)
        x = (size - resized_mark.width) // 2
        y = (size - resized_mark.height) // 2
        canvas.alpha_composite(resized_mark, (x, y))
        canvas.save(out_dir / "ic_stat_aimbook.png", format="PNG")

    print("Applied Aimbook launcher icons, adaptive icons, notification icons, and splash screens successfully.")


if __name__ == "__main__":
    main()
