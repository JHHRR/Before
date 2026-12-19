const assert=require('node:assert/strict');

module.exports=async function testWorkbook({page,click,expect,upload,check,fixture}){
  const parts={
    'xl/workbook.xml':`<workbook xmlns:rel="urn:link"><sheets>
      <sheet name="Missing" rel:id="gone"/><sheet name="Remote" rel:id="remote"/>
      <sheet name="Data" rel:id="active"/></sheets>
      <definedNames><definedName name="BrokenName">#REF!$A1</definedName>
      <definedName name="Literal">"#REF!"</definedName></definedNames>
      <calcPr calcMode="manual"/></workbook>`,
    'xl/_rels/workbook.xml.rels':`<Relationships>
      <Relationship Id="active" Type="x/worksheet" Target="/xl/worksheets/work%20sheet.xml"/>
      <Relationship Id="gone" Type="x/worksheet" Target="worksheets/missing.xml"/>
      <Relationship Id="remote" Type="x/worksheet" TargetMode="External" Target="https://example.invalid/external.xml"/>
      <Relationship Id="words" Type="x/sharedStrings" Target="strings/data.xml"/>
      </Relationships>`,
    'xl/strings/data.xml':'<sst><si><t>Normal text</t><rPh><t>TODO</t></rPh></si></sst>',
    'xl/worksheets/work sheet.xml':`<worksheet><sheetData><row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1"><f>SUM(#REF!,1)</f><v>0</v></c>
      <c r="C1"><f>SUM(2,2)</f><v/></c>
      <c r="D1"><f>IF(A1="a""#REF!",1,2)</f><v>2</v></c>
      <c r="E1"><f>'Example #REF!'!A1</f><v>9</v></c>
      <c r="F1"><f t="shared" si="0"/></c>
      </row></sheetData></worksheet>`
  };
  await upload(await fixture('some.xlsx',parts));await check();
  const results=page.locator('#results');
  for(const text of ['已读取 1 / 3 张表','工作簿为手动计算','5 个公式单元格','1 处 · Data!B1','1 处 · BrokenName','2 处 · Data!C1、Data!F1'])await expect(text);
  assert.equal(await results.getByText('未读取工作表',{exact:true}).count(),2);
  assert.doesNotMatch(await results.innerText(),/疑似占位文字|未匹配内置占位词|部分文字索引无效|无法完整检查/);
  await upload(await fixture('corrupt.xlsx',{...parts,'xl/strings/data.xml':'<sst>'}));await check();
  await expect('无法读取共享文本');await expect('部分文字索引无效');await expect('公式疑似引用失效');
  await click('设置');await click('清空会话');
};
