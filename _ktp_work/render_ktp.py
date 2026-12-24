# -*- coding: utf-8 -*-
import json, os, textwrap
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
from openpyxl.worksheet.page import PageMargins
from openpyxl.worksheet.pagebreak import Break
from openpyxl.utils import get_column_letter

ROOT = r"C:\Users\Acer\Documents\GitHub\dimono39.github.io"
DATA = os.path.join(ROOT, "_ktp_work", "data")
OUT = os.path.join(ROOT, "docs", "ктп", "КТП")

plans = json.load(open(os.path.join(DATA, "plans.json"), encoding="utf-8"))

FONT_NAME = "Arial"
BODY_SIZE = 14
HEADER_SIZE = 14

thin = Side(style="thin", color="000000")
medium = Side(style="medium", color="000000")
border_thin = Border(left=thin, right=thin, top=thin, bottom=thin)
border_header = Border(left=thin, right=thin, top=thin, bottom=medium)
border_total = Border(left=thin, right=thin, top=medium, bottom=medium)

font_header = Font(name=FONT_NAME, size=HEADER_SIZE, bold=True)
font_body = Font(name=FONT_NAME, size=BODY_SIZE)
font_group = Font(name=FONT_NAME, size=BODY_SIZE, bold=True)
font_total = Font(name=FONT_NAME, size=BODY_SIZE, bold=True)

align_header = Alignment(horizontal="center", vertical="center", wrap_text=True)
align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
align_left = Alignment(horizontal="left", vertical="center", wrap_text=True)

fill_header = PatternFill("solid", fgColor="E7E6E6")
fill_group = PatternFill("solid", fgColor="F2F2F2")
fill_total = PatternFill("solid", fgColor="D9D9D9")


def estimate_lines(text, width=60):
    if text is None:
        return 1
    lines = 0
    for part in str(text).split("\n"):
        wrapped = textwrap.wrap(part, width=width, break_long_words=True, break_on_hyphens=False)
        lines += max(1, len(wrapped))
    return lines


def row_height(text, width=60):
    return max(18.5, estimate_lines(text, width) * 18.5 - 0.5)


def safe_filename(name):
    for ch in '\\/:*?"<>|':
        name = name.replace(ch, "")
    return name


def build_workbook(plan):
    wb = Workbook()
    ws = wb.active
    ws.title = "Планирование"

    # Column widths and sheet view as in the template
    ws.column_dimensions["A"].width = 12.7
    ws.column_dimensions["B"].width = 76.9
    ws.column_dimensions["C"].width = 18.3
    ws.sheet_view.showGridLines = False
    ws.freeze_panes = "A2"

    # Page setup: A4 landscape, fit to one page wide
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_margins = PageMargins(left=0.5, right=0.5, top=0.6, bottom=0.5, header=0.3, footer=0.3)
    ws.print_options.horizontalCentered = True
    ws.print_title_rows = "1:1"

    # Header / footer
    ws.oddHeader.left.text = f"КТП «{plan['program']}»"
    ws.oddHeader.left.font = "Arial"
    ws.oddHeader.left.size = 10
    ws.oddHeader.right.text = f"{plan['class']} класс"
    ws.oddHeader.right.font = "Arial"
    ws.oddHeader.right.size = 10
    ws.oddFooter.center.text = "Страница &P из &N"
    ws.oddFooter.center.font = "Arial"
    ws.oddFooter.center.size = 9

    # Header row
    headers = ["№ п/п", "Тема", "Кол-во часов"]
    for c, text in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=c, value=text)
        cell.font = font_header
        cell.alignment = align_header
        cell.border = border_header
        cell.fill = fill_header
    ws.row_dimensions[1].height = 26

    # Build rows first, then add manual page breaks where a section heading
    # would otherwise be left alone at the bottom of a page.
    specs = []
    row = 2
    num = 1
    for group in plan["groups"]:
        if group.get("name"):
            specs.append({
                "row": row,
                "type": "group",
                "name": group["name"],
                "hours": group["hours"],
                "height": row_height(group["name"], 58),
            })
            row += 1
        for topic in group["topics"]:
            specs.append({
                "row": row,
                "type": "topic",
                "num": num,
                "topic": topic["topic"],
                "hours": topic["hours"],
                "height": row_height(topic["topic"], 60),
            })
            num += 1
            row += 1
    specs.append({"row": row, "type": "total", "height": 22, "hours": plan["total"]})

    # A4 landscape, 0.6"/0.5" top/bottom margins: about 516 pt of body.
    # The table header repeats on every page (26 pt).
    CAPACITY = 516.0
    HEADER_HEIGHT = 26.0
    cumulative = HEADER_HEIGHT
    breaks = set()
    for i, spec in enumerate(specs):
        h = spec["height"]
        if spec["type"] == "group":
            next_h = specs[i + 1]["height"] if i + 1 < len(specs) else 0
            if cumulative + h + next_h > CAPACITY:
                breaks.add(spec["row"] - 1)
                cumulative = HEADER_HEIGHT
        elif cumulative + h > CAPACITY:
            cumulative = HEADER_HEIGHT
        cumulative += h
    for b in sorted(breaks):
        if b >= 1:
            ws.row_breaks.append(Break(id=b))

    for spec in specs:
        r = spec["row"]
        if spec["type"] == "group":
            ws.cell(row=r, column=1, value=None)
            ws.cell(row=r, column=2, value=spec["name"])
            ws.cell(row=r, column=3, value=spec["hours"])
            for c in range(1, 4):
                cell = ws.cell(row=r, column=c)
                cell.font = font_group
                cell.border = border_thin
                cell.fill = fill_group
                cell.alignment = align_center if c != 2 else align_left
            ws.row_dimensions[r].height = spec["height"]
        elif spec["type"] == "topic":
            ws.cell(row=r, column=1, value=spec["num"])
            ws.cell(row=r, column=2, value=spec["topic"])
            ws.cell(row=r, column=3, value=spec["hours"])
            for c in range(1, 4):
                cell = ws.cell(row=r, column=c)
                cell.font = font_body
                cell.border = border_thin
                cell.alignment = align_center if c != 2 else align_left
            ws.row_dimensions[r].height = spec["height"]
        else:
            ws.cell(row=r, column=1, value=None)
            ws.cell(row=r, column=2, value="ИТОГО")
            ws.cell(row=r, column=3, value=spec["hours"])
            for c in range(1, 4):
                cell = ws.cell(row=r, column=c)
                cell.font = font_total
                cell.border = border_total
                cell.fill = fill_total
                cell.alignment = align_center if c != 2 else align_left
            ws.row_dimensions[r].height = spec["height"]

    wb.properties.title = f"КТП «{plan['program']}», {plan['class']} класс"
    wb.properties.subject = "Календарно-тематическое планирование"
    wb.properties.description = f"Составлено по рабочей программе: {plan['source']}"
    wb.properties.creator = "МОУ «Рудновская ООШ»"
    wb.properties.lastModifiedBy = "МОУ «Рудновская ООШ»"

    return wb


os.makedirs(OUT, exist_ok=True)
manifest = []
for plan in plans:
    cls_dir = os.path.join(OUT, f"{plan['class']} класс")
    os.makedirs(cls_dir, exist_ok=True)
    fname = safe_filename(f"КТП {plan['program']} {plan['class']} класс.xlsx")
    path = os.path.join(cls_dir, fname)
    wb = build_workbook(plan)
    wb.save(path)
    manifest.append({
        "class": plan["class"],
        "program": plan["program"],
        "file": os.path.relpath(path, OUT).replace("\\", "/"),
        "topics": plan["topic_count"],
        "hours": plan["total"],
        "modules": sum(1 for g in plan["groups"] if g.get("name")),
        "source": plan["source"],
    })
    print(f"OK  {fname}  ({plan['topic_count']} тем, {plan['total']} ч)")

json.dump(manifest, open(os.path.join(DATA, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"\nСоздано файлов: {len(manifest)}")
