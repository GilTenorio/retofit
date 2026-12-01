"""Genera los iconos de la PWA (192, 512, maskable, Apple Touch, favicon) a partir de un diseño vectorial simple.

Uso: python3 scripts/generate-icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'public' / 'icons'
EMERALD = (255, 90, 43)  # rojo fuego (paleta Inferno)
EMERALD_DARK = (176, 30, 22)  # rojo profundo
GOLD = (255, 166, 43)  # naranja
WHITE = (255, 255, 255)


def draw_mark(size: int, safe: float) -> Image.Image:
    """Fondo rojo fuego a sangre completa con un anillo de progreso blanco y un punto dorado."""
    scale = 4  # supermuestreo para bordes suaves
    s = size * scale
    img = Image.new('RGB', (s, s), EMERALD)
    d = ImageDraw.Draw(img)
    # Degradado diagonal sutil.
    for y in range(s):
        t = y / s
        c = tuple(int(EMERALD[i] * (1 - t) + EMERALD_DARK[i] * t) for i in range(3))
        d.line([(0, y), (s, y)], fill=c)
    inner = s * safe  # diámetro útil
    r = inner * 0.36
    cx = cy = s / 2
    width = int(inner * 0.11)
    box = [cx - r, cy - r, cx + r, cy + r]
    # Pista tenue
    track = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(track).arc(box, start=0, end=360, fill=(255, 255, 255, 70), width=width)
    img.paste(track, (0, 0), track)
    d = ImageDraw.Draw(img)
    # Arco de progreso (75 %)
    d.arc(box, start=-90, end=180, fill=WHITE, width=width)
    # Extremos redondeados
    import math
    for ang in (-90, 180):
        a = math.radians(ang)
        rc = r - width / 2  # PIL dibuja el grosor hacia adentro del recuadro
        px, py = cx + rc * math.cos(a), cy + rc * math.sin(a)
        rr = width / 2
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=WHITE)
    # Punto dorado (la recompensa) al centro
    gr = inner * 0.1
    d.ellipse([cx - gr, cy - gr, cx + gr, cy + gr], fill=GOLD)
    return img.resize((size, size), Image.LANCZOS)


def rounded(img: Image.Image, radius_ratio: float = 0.22) -> Image.Image:
    size = img.size[0]
    mask = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * 4, size * 4], radius=int(size * 4 * radius_ratio), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (192, 512):
        rounded(draw_mark(size, 0.95)).save(OUT / f'icon-{size}.png')
        # Maskable: el contenido dentro de la zona segura (80 % central), fondo a sangre.
        draw_mark(size, 0.72).save(OUT / f'maskable-{size}.png')
    draw_mark(180, 0.85).save(OUT / 'apple-touch-icon.png')  # iOS aplica sus propias esquinas
    rounded(draw_mark(32, 1.0)).save(OUT / 'favicon-32.png')
    print('Iconos generados en', OUT)


if __name__ == '__main__':
    main()
