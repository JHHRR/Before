"""Generate synthetic, full Office documents and validate exported copies."""
from pathlib import Path
from sys import argv
from zipfile import ZipFile
from xml.etree import ElementTree

from docx import Document
from pptx import Presentation
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment

root = Path('work/office')
root.mkdir(parents=True, exist_ok=True)
if '--verify' in argv:
    # openpyxl fills missing creator fields with its own name on load.
    # Inspect the actual serialized properties in all three archives.
    for ext in ['docx', 'xlsx', 'pptx']:
        with ZipFile(root / ('clean.' + ext)) as z:
            assert z.testzip() is None
            core = ElementTree.fromstring(z.read('docProps/core.xml'))
            assert core.find('{*}creator') is None
            assert core.find('{*}lastModifiedBy') is None
    word = Document(root / 'clean.docx')
    assert not word.core_properties.author
    assert word.paragraphs[0].text == 'Before comparison example'
    assert next(iter(word.comments)).text == 'Check the example'
    assert word.sections[0].header.paragraphs[0].text == 'TODO header'
    assert word.paragraphs[1].runs[0].font.hidden
    slides = Presentation(root / 'clean.pptx')
    assert not slides.core_properties.author
    assert 'Speaker only' in slides.slides[1].notes_slide.notes_text_frame.text
    book = load_workbook(root / 'clean.xlsx')
    assert book['数据']['B7'].value == '待补充'
    assert book['数据']['D10'].value == '=SUM(#REF!,1)'
    assert book.calculation.calcMode == 'manual'
    assert book['草稿'].sheet_state == 'veryHidden'
    print('PASS · independent Office readers reopened all three exported copies')
else:
    word = Document()
    word.core_properties.author = 'Example Author'
    paragraph = word.add_paragraph('Before comparison example')
    word.add_comment(paragraph.runs, 'Check the example', author='Reviewer')
    word.sections[0].header.paragraphs[0].text = 'TODO header'
    word.sections[0].footer.paragraphs[0].text = 'Error! Reference source not found.'
    word.add_paragraph().add_run('Example hidden content').font.hidden = True
    word.save(root / 'example.docx')

    slides = Presentation()
    slides.core_properties.author = 'Example Author'
    slides.slides.add_slide(slides.slide_layouts[0]).shapes.title.text = 'Introduction'
    slide = slides.slides.add_slide(slides.slide_layouts[1])
    slide._element.set('show', '0')
    slide.notes_slide.notes_text_frame.text = 'Speaker only'
    slides.save(root / 'example.pptx')

    book = Workbook()
    book.properties.creator = 'Example Author'
    sheet = book.active
    sheet.title = '数据'
    sheet['B7'] = '待补充'
    sheet['C8'] = '#DIV/0!'
    sheet['D9'] = '=SUM(1,2)'
    sheet['D10'] = '=SUM(#REF!,1)'
    book.calculation.calcMode = 'manual'
    sheet['B7'].comment = Comment('Review before sending', 'Reviewer')
    sheet.row_dimensions[8].hidden = True
    sheet.column_dimensions['B'].hidden = True
    book.create_sheet('草稿').sheet_state = 'veryHidden'
    book.save(root / 'example.xlsx')
