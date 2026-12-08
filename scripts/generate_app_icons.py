#!/usr/bin/env python3
"""Regenerate OmniSaver launcher/splash assets from the current design tokens.

Design source of truth: src/theme/colors.ts + src/components/AppLogo.tsx
  - Solid teal tile #0F766E (COLORS.gradientPrimary, same in light/dark;
    light accentPrimary, dark accentDark). No gradient/glow: colors.ts
    specifies one accent, flat fills.
  - White download glyph (arrow + tray), the existing launcher silhouette,
    redrawn geometrically so every asset shares one shape.
  - Rounded-tile radius 28% of tile size, matching AppLogo.

Outputs (assets/):
  icon.png                      1024x1024 RGB   full-bleed teal + glyph
  app-logo.png                  1024x1024 RGBA  same artwork as icon.png
  android-icon-background.png   1024x1024 RGB   solid #0F766E
  android-icon-foreground.png   1024x1024 RGBA  white glyph, transparent
  android-icon-monochrome.png    432x432  RGBA  white glyph, transparent
  splash-icon.png               1024x1024 RGBA  teal rounded tile, transparent
  favicon.png                      48x48   RGBA  downscaled icon.png

Adaptive safe zone: Android masks the 108dp canvas to ~72dp and guarantees
only the central 66dp-diameter circle (radius 30.6% of canvas). The
foreground/monochrome glyph is 46.5% of canvas; its farthest pixel is
~30.2% from centre, inside that circle under every mask shape.

Run: python3 scripts/generate_app_icons.py   (requires Pillow)
"""

from pathlib import Path

from PIL import Image, ImageDraw

TEAL = (15, 118, 110)  # #0F766E
WHITE = (255, 255, 255)
ASSETS = Path(__file__).resolve().parent.parent / "assets"
SS = 4096  # supersample size; every asset is downscaled from this


def glyph_mask(canvas: int, glyph_frac: float) -> Image.Image:
    """White download glyph (stem + chevron + tray) as an alpha mask.

    Geometry is in glyph unit coordinates (0..1 across the glyph box),
    matched to the previous launcher silhouette.
    """
    g = canvas * glyph_frac
    ox = oy = (canvas - g) / 2

    def x(u: float) -> float:
        return ox + u * g

    def y(v: float) -> float:
        return oy + v * g

    mask = Image.new("L", (canvas, canvas), 0)
    d = ImageDraw.Draw(mask)

    # Arrow stem: vertical pill.
    stem_w, stem_bottom = 0.174, 0.526
    d.rounded_rectangle(
        [x(0.5 - stem_w / 2), y(0), x(0.5 + stem_w / 2), y(stem_bottom)],
        radius=stem_w * g / 2,
        fill=255,
    )

    # Chevron: two thick diagonal arms meeting below the stem.
    arm_w, arm_x, arm_y, tip_y = 0.197, 0.10, 0.32, 0.746
    pts = [(x(arm_x), y(arm_y)), (x(0.5), y(tip_y)), (x(1 - arm_x), y(arm_y))]
    d.line(pts, fill=255, width=int(arm_w * g), joint="curve")
    for px, py in (pts[0], pts[2]):  # round arm caps
        r = arm_w * g / 2
        d.ellipse([px - r, py - r, px + r, py + r], fill=255)

    # Tray: horizontal pill with a raised lip bump at each end.
    tray_top, tray_x = 0.784, 0.02
    d.rounded_rectangle(
        [x(tray_x), y(tray_top), x(1 - tray_x), y(1.0)],
        radius=(1 - tray_top) * g / 2,
        fill=255,
    )
    lip_r, lip_x, lip_y = 0.081, 0.10, 0.81
    for lx in (lip_x, 1 - lip_x):
        r = lip_r * g
        d.ellipse([x(lx) - r, y(lip_y) - r, x(lx) + r, y(lip_y) + r], fill=255)

    return mask


def solid_with_glyph(glyph_frac: float) -> Image.Image:
    img = Image.new("RGBA", (SS, SS), TEAL + (255,))
    img.paste(WHITE + (255,), (0, 0), glyph_mask(SS, glyph_frac))
    return img


def glyph_only(glyph_frac: float) -> Image.Image:
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    img.paste(WHITE + (255,), (0, 0), glyph_mask(SS, glyph_frac))
    return img


def splash_tile() -> Image.Image:
    """AppLogo tile (28% radius) centred on transparency, as before."""
    tile_frac = 0.56
    tile = solid_with_glyph(0.56)  # glyph is 56% of the tile, as in icon.png
    tile = tile.resize((int(SS * tile_frac),) * 2, Image.Resampling.LANCZOS)
    corner = Image.new("L", tile.size, 0)
    ImageDraw.Draw(corner).rounded_rectangle(
        [0, 0, tile.width - 1, tile.height - 1],
        radius=int(tile.width * 0.28),
        fill=255,
    )
    tile.putalpha(corner)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    img.paste(tile, ((SS - tile.width) // 2,) * 2, tile)
    return img


def save(img: Image.Image, name: str, size: int, mode: str) -> None:
    out = img.resize((size, size), Image.Resampling.LANCZOS).convert(mode)
    out.save(ASSETS / name, "PNG", optimize=True)
    print(f"{name}: {size}x{size} {mode}")


def main() -> None:
    ASSETS.mkdir(exist_ok=True)
    icon = solid_with_glyph(0.56)
    save(icon, "icon.png", 1024, "RGB")
    save(icon, "app-logo.png", 1024, "RGBA")
    save(icon, "favicon.png", 48, "RGBA")
    save(Image.new("RGBA", (SS, SS), TEAL + (255,)),
         "android-icon-background.png", 1024, "RGB")
    foreground = glyph_only(0.465)  # inside the adaptive safe-zone circle
    save(foreground, "android-icon-foreground.png", 1024, "RGBA")
    save(foreground, "android-icon-monochrome.png", 432, "RGBA")
    save(splash_tile(), "splash-icon.png", 1024, "RGBA")


if __name__ == "__main__":
    main()
