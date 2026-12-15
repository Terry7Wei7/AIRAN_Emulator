"""Offline document export using only Python's standard library.
PDF export is performed separately with the installed LibreOffice.
No environment variables, credential files, network or runtime DB are read.
"""
import hashlib
import html
import json
import re
from pathlib import Path
from xml.sax.saxutils import escape
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
NAME = 'RAN_Emulator_功能規格與操作手冊_v1.0_2026-11-05'
source = HERE / (NAME + '.md')
text = source.read_text(encoding='utf-8')
lines = text.splitlines()
blocks = []
i = 0
while i < len(lines):
    line = lines[i]
    if not line.strip():
        i += 1
        continue
    if line.startswith('```'):
        language = line[3:]
        code = []
        i += 1
        while i < len(lines) and not lines[i].startswith('```'):
            code.append(lines[i]); i += 1
        blocks.append(('code', '\n'.join(code), language))
    elif line.startswith('#'):
        match = re.match(r'^(#{1,6})\s+(.*)$', line)
        blocks.append(('heading', len(match[1]), match[2]))
    elif line.startswith('|') and i + 1 < len(lines) and re.fullmatch(r'[|:\-\s]+', lines[i + 1]):
        rows = [[cell.strip() for cell in line.strip('|').split('|')]]
        i += 2
        while i < len(lines) and lines[i].startswith('|'):
            rows.append([cell.strip() for cell in lines[i].strip('|').split('|')]); i += 1
        blocks.append(('table', rows)); continue
    elif re.match(r'^(- |\d+\. )', line):
        blocks.append(('list', line))
    else:
        paragraph = [line]
        while i + 1 < len(lines) and lines[i + 1].strip() and not re.match(r'^(#|```|\||- |\d+\. )', lines[i + 1]):
            i += 1; paragraph.append(lines[i])
        blocks.append(('paragraph', '\n'.join(paragraph)))
    i += 1


def inline(value):
    tokens = re.split(r'(`[^`]+`|\*\*[^*]+\*\*)', value)
    output = []
    for token in tokens:
        if token.startswith('`') and token.endswith('`'):
            output.append('<code>' + html.escape(token[1:-1]) + '</code>')
        elif token.startswith('**') and token.endswith('**'):
            output.append('<strong>' + html.escape(token[2:-2]) + '</strong>')
        else:
            output.append(html.escape(token))
    return ''.join(output)


sections = []
contents = []
for block in blocks:
    if block[0] == 'heading':
        level, title = block[1:]
        anchor = 'section-' + str(len(sections))
        sections.append((level, title, anchor))
        contents.append(f'<h{level} id="{anchor}">{inline(title)}</h{level}>')
    elif block[0] == 'table':
        rows = block[1]
        head = '<tr>' + ''.join('<th>' + inline(cell) + '</th>' for cell in rows[0]) + '</tr>'
        body = ''.join('<tr>' + ''.join('<td>' + inline(cell) + '</td>' for cell in row) + '</tr>' for row in rows[1:])
        contents.append('<div class="table-wrap"><table><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>')
    elif block[0] == 'code':
        contents.append('<pre><code>' + html.escape(block[1]) + '</code></pre>')
    else:
        contents.append('<p class="' + ('list' if block[0] == 'list' else 'text') + '">' + inline(block[1]) + '</p>')
nav = ''.join(f'<a href="#{anchor}">{html.escape(title)}</a>' for level, title, anchor in sections if level == 2)
style = '''
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f1f5f9;color:#1e293b;font-family:"Noto Sans CJK TC","Microsoft JhengHei",sans-serif;line-height:1.85}
header{padding:36px max(24px,calc((100vw - 1200px)/2));background:#123047;color:#fff}header b{font-size:28px}header div{color:#cbd5e1}
.layout{max-width:1440px;margin:auto;display:grid;grid-template-columns:280px minmax(0,1fr);gap:24px;padding:24px}
nav{position:sticky;top:16px;align-self:start;max-height:calc(100vh - 32px);overflow:auto;padding:18px;background:#fff;border-radius:10px;font-size:13px}nav a{display:block;color:#0e7490;text-decoration:none;margin:5px 0}
main{background:#fff;padding:40px;min-width:0;border-radius:10px}h1,h2,h3{line-height:1.5;color:#123047;scroll-margin-top:20px}h1{font-size:30px}h2{margin-top:42px;padding-bottom:10px;border-bottom:2px solid #e2e8f0;font-size:23px}h3{font-size:17px;margin-top:24px}
p{overflow-wrap:anywhere}p.list{margin:7px 0 7px 16px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:13px;margin:16px 0}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eaf2f7;color:#123047}tbody tr:nth-child(even){background:#f8fafc}
code{font-family:"Noto Sans Mono CJK TC",monospace;font-size:.88em;background:#f1f5f9;padding:1px 4px;border-radius:3px}pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:16px;background:#f8fafc;border-left:3px solid #0e7490;line-height:1.6}pre code{padding:0;background:none}
@media(max-width:900px){.layout{display:block;padding:12px}nav{position:static;max-height:260px;margin-bottom:12px}main{padding:20px}}
@media print{body{background:white;font-size:10pt}header,nav{display:none}.layout{display:block;padding:0}main{padding:0}h2,h3{break-after:avoid}tr,pre{break-inside:avoid}thead{display:table-header-group}@page{size:A4;margin:18mm}}
'''
(HERE / (NAME + '.html')).write_text('<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RAN Emulator 功能規格與操作手冊</title><style>' + style + '</style></head><body><header><b>RAN EMULATOR</b><div>功能規格與操作手冊 · v1.0 · 2026-11-05 · 依現況程式整理</div></header><div class="layout"><nav aria-label="章節目錄">' + nav + '</nav><main>' + '\n'.join(contents) + '</main></div></body></html>', encoding='utf-8')

# WordprocessingML with real editable headings, paragraphs and tables.
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
NS = 'xmlns:w="' + W + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

def runs(value):
    result = []
    for token in re.split(r'(`[^`]+`|\*\*[^*]+\*\*)', value):
        prop = ''
        if token.startswith('`') and token.endswith('`'):
            token = token[1:-1]; prop = '<w:rStyle w:val="CodeChar"/>'
        elif token.startswith('**') and token.endswith('**'):
            token = token[2:-2]; prop = '<w:b/>'
        for index, line in enumerate(token.split('\n')):
            if index: result.append('<w:r><w:br/></w:r>')
            result.append('<w:r><w:rPr>' + prop + '</w:rPr><w:t xml:space="preserve">' + escape(line) + '</w:t></w:r>')
    return ''.join(result)

def para(value='', style='Normal', extra=''):
    return '<w:p><w:pPr><w:pStyle w:val="' + style + '"/>' + extra + '</w:pPr>' + runs(value) + '</w:p>'

pagebreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
body = []
for block in blocks:
    if block[0] == 'heading':
        level, title = block[1:]
        if level == 1:
            body.append(para('RAN EMULATOR', 'Subtitle'))
        extra = '<w:pageBreakBefore/>' if title in ('文件目錄', '1. 文件範圍與狀態定義') else ''
        body.append(para(title, 'Title' if level == 1 else 'Heading' + str(level - 1), extra))
    elif block[0] == 'table':
        rows = block[1]; columns = len(rows[0])
        assert all(len(row) == columns for row in rows), rows
        weights = []
        for col in range(columns):
            lengths = [len(row[col]) for row in rows]
            weights.append(min(35, max(8, sum(sorted(lengths, reverse=True)[:5]) / min(5, len(lengths)))))
        widths = [round(9300 * weight / sum(weights)) for weight in weights]
        widths[-1] += 9300 - sum(widths)
        xml = '<w:tbl><w:tblPr><w:tblStyle w:val="SpecTable"/><w:tblW w:w="9300" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'
        xml += ''.join(f'<w:gridCol w:w="{width}"/>' for width in widths) + '</w:tblGrid>'
        for index, row in enumerate(rows):
            xml += '<w:tr><w:trPr><w:cantSplit/>' + ('<w:tblHeader/>' if index == 0 else '') + '</w:trPr>'
            for col, value in enumerate(row):
                xml += f'<w:tc><w:tcPr><w:tcW w:w="{widths[col]}" w:type="dxa"/>' + ('<w:shd w:fill="EAF2F7"/>' if index == 0 else '') + '</w:tcPr>'
                xml += para(('**' + value + '**') if index == 0 else value, 'TableText') + '</w:tc>'
            xml += '</w:tr>'
        body.append(xml + '</w:tbl>'); body.append(para('', 'TableText'))
    elif block[0] == 'code':
        body.extend(para(line, 'CodeBlock') for line in block[1].split('\n'))
    elif block[0] == 'list':
        body.append(para(block[1], 'ListText'))
    else:
        body.append(para(block[1]))
sect = '''<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1243" w:bottom="1134" w:left="1243" w:header="500" w:footer="500"/></w:sectPr>'''
document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + ''.join(body) + sect + '</w:body></w:document>'
styles = '''<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="''' + W + '''">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Noto Sans CJK TC" w:hAnsi="Noto Sans CJK TC" w:eastAsia="Noto Sans CJK TC"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="zh-TW" w:eastAsia="zh-TW"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="310" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="1400" w:after="400"/></w:pPr><w:rPr><w:b/><w:color w:val="123047"/><w:sz w:val="48"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:pPr><w:spacing w:before="1200" w:after="200"/></w:pPr><w:rPr><w:color w:val="0E7490"/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="320" w:after="180"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="123047"/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="0E7490"/><w:sz w:val="25"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="50" w:line="275" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="250" w:lineRule="auto"/><w:shd w:fill="F1F5F9"/></w:pPr><w:rPr><w:rFonts w:ascii="Liberation Mono" w:hAnsi="Liberation Mono" w:eastAsia="Noto Sans Mono CJK TC"/><w:sz w:val="17"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Inline Code"/><w:rPr><w:rFonts w:ascii="Liberation Mono" w:hAnsi="Liberation Mono"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListText"><w:name w:val="List Text"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="220" w:hanging="160"/></w:pPr></w:style>
<w:style w:type="table" w:styleId="SpecTable"><w:name w:val="Specification Table"/><w:tblPr><w:tblBorders>''' + ''.join('<w:' + edge + ' w:val="single" w:sz="4" w:color="CBD5E1"/>' for edge in ['top','left','bottom','right','insideH','insideV']) + '''</w:tblBorders><w:tblCellMar><w:top w:w="65" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="65" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>'''
header = '<?xml version="1.0" encoding="UTF-8"?><w:hdr ' + NS + '>' + para('RAN Emulator｜功能規格與操作手冊｜v1.0 · 2026-11-05', 'TableText') + '</w:hdr>'
footer = '<?xml version="1.0" encoding="UTF-8"?><w:ftr ' + NS + '><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>第 </w:t></w:r><w:fldSimple w:instr="PAGE"/><w:r><w:t> 頁／共 </w:t></w:r><w:fldSimple w:instr="NUMPAGES"/><w:r><w:t> 頁</w:t></w:r></w:p></w:ftr>'
content_types = '''<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>''' + ''.join(f'<Override PartName="/{part}" ContentType="{kind}"/>' for part, kind in [
('word/document.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'),('word/styles.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml'),('word/header1.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml'),('word/footer1.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml'),('word/settings.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml')]) + '</Types>'
rels = '''<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'''
doc_rels = '''<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">''' + ''.join(f'<Relationship Id="{rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/{kind}" Target="{target}"/>' for rid, kind, target in [('rIdStyles','styles','styles.xml'),('rIdHeader','header','header1.xml'),('rIdFooter','footer','footer1.xml'),('rIdSettings','settings','settings.xml')]) + '</Relationships>'
with ZipFile(HERE / (NAME + '.docx'), 'w', ZIP_DEFLATED) as archive:
    for path, content in {'[Content_Types].xml':content_types,'_rels/.rels':rels,'word/document.xml':document,'word/styles.xml':styles,'word/_rels/document.xml.rels':doc_rels,'word/header1.xml':header,'word/footer1.xml':footer,'word/settings.xml':'<w:settings xmlns:w="'+W+'"><w:updateFields w:val="true"/><w:defaultTabStop w:val="720"/></w:settings>'}.items():
        archive.writestr(path,content)

# A source snapshot without source contents or credentials.
sources = []
for base in ['Frontend-React/src','backend/src/main','backend/o1-agent','backend/docs','sionna-service']:
    for path in (ROOT / base).rglob('*'):
        if not path.is_file() or any(part in {'.venv','__pycache__','.git','node_modules','target','build'} for part in path.relative_to(ROOT).parts):
            continue
        if path.suffix not in {'.java','.jsx','.js','.css','.py','.c','.yaml','.yml','.json','.xml','.md','.txt','.sh','.service','.xsd','.yang'}:
            continue
        sources.append(path)
for relative in ['Frontend-React/package.json','backend/pom.xml','backend/00-vgnb-template.yaml','backend/central-db.yaml','backend/RADIO_CONTROL.md','backend/SCENARIO_AI.md']:
    sources.append(ROOT / relative)
manifest = {'document': source.name,'date':'2026-11-05','basis':'Working-tree source snapshot; not a deployment or interoperability attestation',
            'markdown_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),
            'sources':[{'path':str(path.relative_to(ROOT)),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()} for path in sorted(set(sources))]}
(HERE / 'source_manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'blocks':len(blocks),'tables':sum(b[0]=='table' for b in blocks),'chapters':sum(b[0]=='heading' and b[1]==2 for b in blocks),'source_files':len(manifest['sources']),'markdown_characters':len(text)},ensure_ascii=False))
