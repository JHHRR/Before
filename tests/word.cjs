const assert=require('node:assert/strict');
const {PDFDocument}=require('../vendor/pdf-lib.min.js');

module.exports=async function testWord({page,click,expect,upload,check,fixture}){
  const parts={
    'word/document.xml':`<d:document xmlns:d="urn:test"><d:body>
      <d:p><d:commentRangeStart d:id="4"/><d:r><d:t>Before comparison example</d:t></d:r><d:commentRangeEnd d:id="4"/></d:p>
      <d:p><d:r><d:rPr><d:vanish/></d:rPr><d:t>TODO hidden snippet</d:t></d:r></d:p>
      <d:p><d:del><d:r><d:t>TODO deleted snippet</d:t></d:r></d:del></d:p>
      <d:p><d:commentReference d:id="4"/></d:p>
      <d:sdt><d:sdtPr><d:showingPlcHdr/></d:sdtPr></d:sdt>
      <d:sectPr><d:sectPrChange/></d:sectPr>
    </d:body></d:document>`,
    'word/_rels/document.xml.rels':`<Relationships>
      <Relationship Type="x/header" Target="custom/first.xml"/>
      <Relationship Type="x/footer" Target="/word/footer1.xml"/>
      <Relationship Type="x/comments" Target="comments.xml"/>
    </Relationships>`,
    'word/comments.xml':'<c:comments xmlns:c="urn:test"><c:comment c:id="4"><c:t>Sample reviewer</c:t></c:comment><c:comment c:id="5"><c:t>Orphan</c:t></c:comment></c:comments>',
    'word/settings.xml':'<settings><trackRevisions/></settings>',
    'word/custom/first.xml':'<hdr><p><t>TO</t><t>DO header text</t></p></hdr>',
    'word/footer1.xml':'<ftr><p><t>Error! Book</t><t>mark not defined.</t></p></ftr>',
    'word/footnotes.xml':'<footnotes><footnote><p><t>待补充</t></p></footnote></footnotes>',
    'word/endnotes.xml':'<endnotes><endnote><p><t>错误！未找到引用源。</t></p></endnote></endnotes>'
  };
  const pdf=await PDFDocument.create();
  pdf.addPage().drawText('Before comparison example');
  await upload([await fixture('sample.docx',parts),{
    name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())
  }]);
  await check();
  for(const text of ['修订跟踪已开启','含隐藏文字标记','内容控件仍显示占位符','页眉（first.xml）','页脚（footer1.xml）',
    '脚注（footnotes.xml）','尾注（endnotes.xml）','Sample reviewer','1 条批注未匹配到引用','源稿段落匹配 1 / 1'])await expect(text);
  const results=page.locator('#results');
  for(const [title,count] of [['保留批注',1],['疑似失效的交叉引用',2],['存在修订标记',2],['疑似占位文字',2]])
    assert.equal(await results.getByText(title,{exact:true}).count(),count);
  assert.doesNotMatch(await results.innerText(),/hidden snippet|deleted snippet|Orphan/);
  await upload(await fixture('broken.docx',{
    'word/document.xml':'<document><p><t>Example</t><commentReference id="6"/><footnoteReference id="2"/></p><sectPr><footerReference id="missing"/></sectPr></document>',
    'word/_rels/document.xml.rels':'<Relationships><Relationship Type="x/header" Target="missing.xml"/></Relationships>',
    'word/footer2.xml':'<ftr><p><t>错误!未定义书签。</t></p></ftr>'
  }));
  await check();await expect('无法读取页眉');await expect('批注内容未解析');await expect('部分文档引用未解析');await expect('疑似失效的交叉引用');
  assert.doesNotMatch(await results.innerText(),/文档审阅标记|可读取文本中未匹配/);
  await upload(await fixture('visible.docx',{
    'word/settings.xml':'<settings><trackRevisions val="false"/></settings>',
    'word/document.xml':'<document><p><r><rPr><vanish val="0"/></rPr><t>TODO</t></r></p><p><t>Outer</t><textbox><p><t>TODO nested</t></p></textbox></p></document>'
  }));
  await check();await expect('文档审阅标记');
  assert.equal(await results.getByText('疑似占位文字',{exact:true}).count(),2);
  assert.doesNotMatch(await results.innerText(),/含隐藏文字标记|修订跟踪已开启/);
  await click('设置');await click('清空会话');
};
