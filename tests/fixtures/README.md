# Test fixtures · SYNTHETIC DATA ONLY

所有测试数据均为**虚构合成数据**，不包含任何真实学生、教师、学校、成绩或教师备注。

- 生成器：`src/shared/sampleData.ts`
  - `buildSampleState()`：虚构“高一(3)班”30 名学生、5 门科目（150 / 150 / 150 / 100 / 100）、3 次考试（第一次月考 / 期中考试 / 第二次月考），其中当前考试含 1 人物理缺考、1 人化学未录入，另附 6×8 座位方案（2 个不可用座位，28 人入座）。
  - `buildSampleImportWorkbook()`：含 30 名在册学生 + 1 名新学生（学号 31），以及 1 处越界分数、1 人缺考、1 科未录入，用于测试导入校验与撤销。
- 单元测试还构造了并列名次、科目集合不一致趋势、重复学号、姓名冲突等边界用例。
- 请勿在此目录放置任何真实成绩表、真实名单、`.xlsx` 原始文件或私有数据；`tests/fixtures/private/`、`tests/fixtures/local/` 已在 `.gitignore` 中忽略。
