"""Lays the game wiki out as PDF files (W5), one per language of the game.

Every word and number comes from scripts/wiki/wiki-doc.ts (exported as JSON
by export-wiki.mjs); this file only decides how the pages look. Colours are
the game's UI palette (src/config/palette.ts) and the type is the game's own,
Barlow and Barlow Condensed, taken from node_modules/@fontsource.

Run:  npm run wiki            (writes dist/wiki/son-nobet-wiki-<lang>.pdf; after a
                               vite build, so the Pages site serves them under /wiki/)
      python3 scripts/wiki/build_wiki.py [--json data.json] [--out DIR]
Needs Python 3 with the packages in scripts/wiki/requirements.txt.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.sax.saxutils import escape

from fontTools.merge import Merger
from fontTools.ttLib import TTFont as FtFont
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    Frame,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents

ROOT = Path(__file__).resolve().parents[2]
FONT_DIR = ROOT / "node_modules" / "@fontsource"

PAGE_W, PAGE_H = A4
MARGIN_X = 18 * mm
MARGIN_TOP = 22 * mm
MARGIN_BOTTOM = 20 * mm

# (name used here, fontsource family, weight, style). Each is built from the
# latin and latin-ext subsets, which together hold every Turkish letter.
FONTS = [
    ("Body", "barlow", 400, "normal"),
    ("BodySemi", "barlow", 600, "normal"),
    ("BodyBold", "barlow", 700, "normal"),
    ("BodyItalic", "barlow", 400, "italic"),
    ("Display", "barlow-condensed", 600, "normal"),
    ("DisplayBold", "barlow-condensed", 700, "normal"),
]


def build_fonts(work: Path) -> None:
    """Merges each font's latin and latin-ext subsets into one TrueType file and registers it."""
    for name, family, weight, style in FONTS:
        parts = []
        for subset in ("latin", "latin-ext"):
            src = FONT_DIR / family / "files" / f"{family}-{subset}-{weight}-{style}.woff"
            if not src.exists():
                sys.exit(f"build_wiki: missing font file {src} (run npm ci first)")
            font = FtFont(str(src))
            font.flavor = None
            part = work / f"{name}-{subset}.ttf"
            font.save(str(part))
            parts.append(str(part))
        merged = work / f"{name}.ttf"
        Merger().merge(parts).save(str(merged))
        pdfmetrics.registerFont(TTFont(name, str(merged)))
    pdfmetrics.registerFontFamily(
        "Body", normal="Body", bold="BodyBold", italic="BodyItalic", boldItalic="BodyBold"
    )


class Palette:
    """The game's UI colours, with translucent ones laid over the page background."""

    def __init__(self, ui: dict[str, str]):
        self.ui = ui
        self.bg = self._solid(ui["bg"])

    @staticmethod
    def _solid(value: str) -> colors.Color:
        return colors.HexColor(value)

    def __getitem__(self, key: str) -> colors.Color:
        value = self.ui[key]
        m = re.fullmatch(r"rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)", value)
        if m is None:
            return self._solid(value)
        r, g, b = (int(m.group(i)) / 255 for i in (1, 2, 3))
        a = float(m.group(4))
        bg = self.bg
        return colors.Color(
            bg.red + (r - bg.red) * a, bg.green + (g - bg.green) * a, bg.blue + (b - bg.blue) * a
        )

    def hex(self, key: str) -> str:
        return self[key].hexval().replace("0x", "#")


def styles(pal: Palette) -> dict[str, ParagraphStyle]:
    text, dim = pal["text"], pal["textDim"]
    base = ParagraphStyle("p", fontName="Body", fontSize=10.5, leading=15, textColor=text, spaceAfter=7)
    return {
        "p": base,
        "h1": ParagraphStyle(
            "h1", fontName="DisplayBold", fontSize=26, leading=30, textColor=pal["warm"], spaceAfter=4
        ),
        "h3": ParagraphStyle(
            "h3",
            fontName="Display",
            fontSize=15,
            leading=19,
            textColor=text,
            spaceBefore=12,
            spaceAfter=5,
            keepWithNext=1,
        ),
        "h3sub": ParagraphStyle("h3sub", fontName="BodySemi", fontSize=9, leading=12, textColor=pal["brass"]),
        "quote": ParagraphStyle(
            "quote",
            parent=base,
            fontName="BodyItalic",
            textColor=pal["brass"],
            leftIndent=10,
            borderPadding=(2, 0, 2, 6),
            spaceBefore=2,
            spaceAfter=9,
        ),
        "note": ParagraphStyle("note", parent=base, fontSize=9, leading=13, textColor=dim, spaceAfter=6),
        "cell": ParagraphStyle("cell", fontName="Body", fontSize=9.5, leading=12.5, textColor=text),
        "cellHead": ParagraphStyle(
            "cellHead", fontName="BodySemi", fontSize=8.5, leading=11, textColor=dim
        ),
        "factLabel": ParagraphStyle("factLabel", fontName="BodySemi", fontSize=9.5, leading=13, textColor=dim),
        "factValue": ParagraphStyle("factValue", fontName="Body", fontSize=10, leading=13.5, textColor=text),
        "toc0": ParagraphStyle(
            "toc0", fontName="Display", fontSize=15, leading=26, textColor=text, leftIndent=0
        ),
    }


def esc(text: str) -> str:
    return escape(text)


ALIGN = {"l": TA_LEFT, "r": TA_RIGHT, "c": TA_CENTER}


def cell_paragraph(cell, st: dict[str, ParagraphStyle], pal: Palette, align: str, head: bool = False) -> Paragraph:
    style = st["cellHead" if head else "cell"]
    if isinstance(cell, dict):
        text = esc(cell["text"])
        if cell.get("bold"):
            text = f'<font name="BodySemi">{text}</font>'
        if cell.get("color"):
            text = f'<font color="{pal.hex(cell["color"])}">{text}</font>'
    else:
        text = esc(cell)
    return Paragraph(text, ParagraphStyle(f"{style.name}-{align}", parent=style, alignment=ALIGN[align]))


class QuoteBar(Flowable):
    """A paragraph with a thin brass bar on its left: the cards' flavour lines and the story."""

    def __init__(self, para: Paragraph, color: colors.Color):
        super().__init__()
        self.para = para
        self.color = color

    def wrap(self, aw, ah):
        w, h = self.para.wrap(aw - 4, ah)
        self.height = h
        self.width = aw
        return aw, h + self.para.style.spaceAfter

    def draw(self):
        self.canv.setFillColor(self.color)
        self.canv.rect(0, self.para.style.spaceAfter, 2, self.height, stroke=0, fill=1)
        self.para.drawOn(self.canv, 4, self.para.style.spaceAfter)


class Rule(Flowable):
    """A short warm line under a section title."""

    def __init__(self, color: colors.Color, width: float = 36 * mm):
        super().__init__()
        self.color = color
        self.rule_width = width

    def wrap(self, aw, ah):
        return aw, 10

    def draw(self):
        self.canv.setStrokeColor(self.color)
        self.canv.setLineWidth(2)
        self.canv.line(0, 6, self.rule_width, 6)


def table_flowable(block, st, pal: Palette, width: float) -> Table:
    widths = block["widths"]
    total = sum(widths)
    col_w = [width * w / total for w in widths]
    align = block["align"]
    data = [[cell_paragraph(h, st, pal, align[i], head=True) for i, h in enumerate(block["head"])]]
    for row in block["rows"]:
        data.append([cell_paragraph(c, st, pal, align[i]) for i, c in enumerate(row)])
    t = Table(data, colWidths=col_w, repeatRows=1, hAlign="LEFT")
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), pal["panelRaised"]),
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, pal["warm"]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 1), (-1, -1), 0.4, pal["line"]),
    ]
    for r in range(1, len(data)):
        if r % 2 == 0:
            style.append(("BACKGROUND", (0, r), (-1, r), pal["panelSolid"]))
    t.setStyle(TableStyle(style))
    return t


def facts_flowable(block, st, pal: Palette, width: float) -> Table:
    data = [
        [Paragraph(esc(label), st["factLabel"]), Paragraph(esc(value), st["factValue"])]
        for label, value in block["rows"]
    ]
    t = Table(data, colWidths=[width * 0.42, width * 0.58], hAlign="LEFT")
    t.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("LINEBELOW", (0, 0), (-1, -1), 0.4, pal["line"]),
            ]
        )
    )
    return t


class WikiDocTemplate(BaseDocTemplate):
    """Pages: the cover, then the contents, then one or more pages per section."""

    def __init__(self, path: str, doc: dict, pal: Palette):
        super().__init__(
            path,
            pagesize=A4,
            leftMargin=MARGIN_X,
            rightMargin=MARGIN_X,
            topMargin=MARGIN_TOP,
            bottomMargin=MARGIN_BOTTOM,
            title=f'{doc["title"]} · {doc["subtitle"]}',
            author=doc["title"],
            subject=doc["subtitle"],
            lang=doc["lang"],
        )
        self.doc_data = doc
        self.pal = pal
        self.section_title = ""
        frame = Frame(MARGIN_X, MARGIN_BOTTOM, PAGE_W - 2 * MARGIN_X, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM, id="body")
        self.addPageTemplates(
            [
                PageTemplate(id="cover", frames=[frame], onPage=self._cover),
                PageTemplate(id="page", frames=[frame], onPage=self._page, onPageEnd=self._page_header),
            ]
        )

    # Pages -----------------------------------------------------------------

    def _background(self, canv) -> None:
        canv.setFillColor(self.pal.bg)
        canv.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)

    def _cover(self, canv, _doc) -> None:
        canv.saveState()
        self._background(canv)
        pal, d = self.pal, self.doc_data
        # The game's mark: one lit corner of a dark city, a sodium lamp and its pool of light.
        lamp_x, lamp_top, ground = PAGE_W * 0.66, PAGE_H * 0.80, PAGE_H * 0.52
        warm = pal["warm"]
        for r, a in ((95 * mm, 0.05), (70 * mm, 0.07), (48 * mm, 0.09), (28 * mm, 0.12)):
            canv.setFillColor(warm, alpha=a)
            canv.circle(lamp_x - 14 * mm, lamp_top - 6 * mm, r, stroke=0, fill=1)
        canv.setFillColor(warm, alpha=0.16)
        path = canv.beginPath()
        path.moveTo(lamp_x - 18 * mm, lamp_top - 8 * mm)
        path.lineTo(lamp_x - 10 * mm, lamp_top - 8 * mm)
        path.lineTo(lamp_x + 12 * mm, ground)
        path.lineTo(lamp_x - 40 * mm, ground)
        path.close()
        canv.drawPath(path, stroke=0, fill=1)
        canv.setFillColor(warm, alpha=0.22)
        canv.ellipse(lamp_x - 44 * mm, ground - 5 * mm, lamp_x + 16 * mm, ground + 5 * mm, stroke=0, fill=1)
        canv.setFillColor(pal["panelRaised"], alpha=1)
        canv.rect(lamp_x - 1.2 * mm, ground, 2.4 * mm, lamp_top - ground, stroke=0, fill=1)
        canv.rect(lamp_x - 15 * mm, lamp_top - 1.2 * mm, 15 * mm, 2.4 * mm, stroke=0, fill=1)
        canv.setFillColor(warm, alpha=1)
        canv.roundRect(lamp_x - 19 * mm, lamp_top - 8 * mm, 10 * mm, 6 * mm, 1.5 * mm, stroke=0, fill=1)
        # Title block.
        x = MARGIN_X + 4 * mm
        canv.setFillColor(pal["text"])
        canv.setFont("DisplayBold", 64)
        canv.drawString(x, PAGE_H * 0.36, d["title"])
        canv.setStrokeColor(warm)
        canv.setLineWidth(3)
        canv.line(x, PAGE_H * 0.36 - 9 * mm, x + 50 * mm, PAGE_H * 0.36 - 9 * mm)
        canv.setFillColor(warm)
        canv.setFont("Display", 26)
        canv.drawString(x, PAGE_H * 0.36 - 22 * mm, d["subtitle"])
        canv.setFillColor(pal["textDim"])
        canv.setFont("BodyItalic", 13)
        canv.drawString(x, PAGE_H * 0.36 - 32 * mm, d["tagline"])
        # The game's version (X1), small and quiet like the version label in the game.
        canv.setFillColor(pal["textFaint"])
        canv.setFont("Display", 13)
        canv.drawString(x, PAGE_H * 0.36 - 42 * mm, d["version"])
        canv.setFont("Body", 8.5)
        canv.setFillColor(pal["textFaint"])
        canv.drawString(x, MARGIN_BOTTOM, d["generated"])
        canv.restoreState()

    def _page(self, canv, doc) -> None:
        canv.saveState()
        self._background(canv)
        pal, d = self.pal, self.doc_data
        canv.setFillColor(pal["textFaint"])
        canv.setFont("Body", 8.5)
        canv.drawCentredString(PAGE_W / 2, 10 * mm, d["pageLabel"].replace("{n}", str(doc.page)))
        canv.restoreState()

    def _page_header(self, canv, _doc) -> None:
        # Drawn when the page is done, so it names the section the page holds.
        canv.saveState()
        pal, d = self.pal, self.doc_data
        canv.setFont("BodySemi", 8)
        canv.setFillColor(pal["textFaint"])
        canv.drawString(MARGIN_X, PAGE_H - 12 * mm, d["footer"])
        if self.section_title:
            canv.drawRightString(PAGE_W - MARGIN_X, PAGE_H - 12 * mm, self.section_title)
        canv.setStrokeColor(pal["line"])
        canv.setLineWidth(0.5)
        canv.line(MARGIN_X, PAGE_H - 14 * mm, PAGE_W - MARGIN_X, PAGE_H - 14 * mm)
        canv.restoreState()

    # Contents --------------------------------------------------------------

    def afterFlowable(self, flowable) -> None:
        if isinstance(flowable, Paragraph) and flowable.style.name == "h1":
            text = flowable.getPlainText()
            key = getattr(flowable, "_bookmark", None)
            if key:
                self.canv.bookmarkPage(key)
                self.canv.addOutlineEntry(text, key, level=0, closed=False)
            self.notify("TOCEntry", (0, text, self.page, key))

    def handle_flowable(self, flowables):
        f = flowables[0] if flowables else None
        if isinstance(f, Paragraph) and f.style.name in ("h1", "tocTitle"):
            # The running header names the section that starts on this page.
            self.section_title = f.getPlainText()
        super().handle_flowable(flowables)


def story(doc: dict, pal: Palette) -> list:
    st = styles(pal)
    width = PAGE_W - 2 * MARGIN_X
    out: list = [NextPageTemplate("page"), PageBreak()]
    # Contents.
    # Same look as a section title, but not listed in the contents itself.
    out.append(Paragraph(esc(doc["tocTitle"]), ParagraphStyle("tocTitle", parent=st["h1"])))
    out.append(Rule(pal["warm"]))
    out.append(Spacer(1, 6))
    toc = TableOfContents(dotsMinLevel=0)
    toc.levelStyles = [st["toc0"]]
    out.append(toc)
    for i, section in enumerate(doc["sections"]):
        out.append(PageBreak())
        h1 = Paragraph(esc(section["title"]), st["h1"])
        h1._bookmark = f"s{i}"
        out.append(h1)
        out.append(Rule(pal["warm"]))
        out.append(Spacer(1, 4))
        for block in section["blocks"]:
            kind = block["type"]
            if kind == "p":
                out.append(Paragraph(esc(block["text"]), st["p"]))
            elif kind == "note":
                out.append(Paragraph(esc(block["text"]), st["note"]))
            elif kind == "quote":
                out.append(QuoteBar(Paragraph(esc(block["text"]), st["quote"]), pal["brass"]))
            elif kind == "h3":
                text = esc(block["text"])
                if block.get("sub"):
                    text += f'  <font name="BodySemi" size="9" color="{pal.hex("brass")}">{esc(block["sub"])}</font>'
                out.append(Paragraph(text, st["h3"]))
            elif kind == "facts":
                out.append(facts_flowable(block, st, pal, width))
                out.append(Spacer(1, 8))
            elif kind == "table":
                out.append(table_flowable(block, st, pal, width))
                out.append(Spacer(1, 8))
            else:
                raise ValueError(f"build_wiki: unknown block type {kind!r}")
    return out


def build_pdf(doc: dict, pal: Palette, path: Path) -> None:
    template = WikiDocTemplate(str(path), doc, pal)
    template.multiBuild(story(doc, pal))


def export_json(path: Path) -> None:
    subprocess.run(["node", str(ROOT / "scripts" / "wiki" / "export-wiki.mjs"), str(path)], check=True, cwd=ROOT)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--json", type=Path, help="use this exported data instead of exporting it now")
    parser.add_argument("--out", type=Path, default=ROOT / "dist" / "wiki", help="folder for the PDF files")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        data_path = args.json
        if data_path is None:
            data_path = work / "wiki.json"
            export_json(data_path)
        bundle = json.loads(data_path.read_text(encoding="utf-8"))
        build_fonts(work)
        pal = Palette(bundle["palette"])
        args.out.mkdir(parents=True, exist_ok=True)
        for lang, doc in bundle["docs"].items():
            path = args.out / f"son-nobet-wiki-{lang}.pdf"
            build_pdf(doc, pal, path)
            print(f"wrote {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}")


if __name__ == "__main__":
    main()
