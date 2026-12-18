# 数据模型 · ClassWorkbench

所有业务数据保存在本地加密 SQLite 数据库中（`%APPDATA%\ClassWorkbench\data\classworkbench.db`）。逻辑模型与 `src/shared/types.ts`、`src/main/db/database.ts` 一致。

## 核心表

| 表 | 主要字段 | 约束 / 说明 |
| --- | --- | --- |
| `classes` | `id, name, stage, school_year, status, created_at, updated_at` | `status ∈ active/archived`；`UNIQUE(school_year, name)`；归档优先 |
| `students` | `id, class_id, student_no, name, gender, status, created_at, updated_at` | `UNIQUE(class_id, student_no)`；不存身份证、电话、住址、家庭或健康信息；删除时清空座位 `student_id` 并删除其成绩 / 报告 |
| `subjects` | `id, name, short_name, sort_order, created_at` | `name UNIQUE`；全局字典，满分放在 `exam_subjects` |
| `exams` | `id, class_id, name, exam_type, exam_date, term, is_archived, created_at, updated_at` | 历史按 `exam_date` 排序；归档不删除数据 |
| `exam_subjects` | `id, exam_id, subject_id, full_score, sort_order` | `UNIQUE(exam_id, subject_id)`；`full_score > 0`；降分低于已有成绩时在应用层阻止 |
| `scores` | `id, exam_id, subject_id, student_id, score, status, note, updated_at` | `UNIQUE(exam_id, subject_id, student_id)`；`status ∈ normal/absent/exempt/missing`；`CHECK (status='normal' OR score IS NULL)`；触发器校验 `0 ≤ score ≤ full_score` |
| `import_batches` | `id, class_id, exam_id, source_type, file_name, mapping_json, summary_json, undo_snapshot_json, status, created_at` | `status ∈ committed/undone`；快照保存在加密库内，用于撤销 |
| `seating_plans` | `id, class_id, name, rows, cols, layout_json, is_active, created_at, updated_at` | `rows/cols` 1–15；总数 ≤ 100；部分唯一索引保证每班至多一个 `is_active=1` |
| `seats` | `id, plan_id, row_no, col_no, seat_code, is_disabled, student_id, is_locked, updated_at` | `UNIQUE(plan_id, row_no, col_no)`；`UNIQUE(plan_id, student_id) WHERE student_id IS NOT NULL`；`CHECK (is_disabled=0 OR student_id IS NULL)` |
| `reports` | `id, class_id, exam_id, student_id, template_key, template_snapshot_json, rules_snapshot_text, metrics_snapshot_json, content_json, mode, status, model_info_json, created_at, updated_at, confirmed_at` | `mode ∈ data_only/ai`；`status ∈ draft/confirmed`；保存模板 / 规则 / 指标快照，后续修改不回溯 |
| `models` | `id, name, type, base_url, model, context_limit, anonymize, is_default, has_api_key, created_at, updated_at` | 不保存 API Key 明文；`has_api_key` 仅表示凭据文件中有记录 |
| `app_settings` | `key, value` | 保存 `config / rules / rulesMarkdown / defaultTemplateKey`（配置镜像文件的加密源） |

## 配置镜像文件

`%APPDATA%\ClassWorkbench\config\` 下同步写入可读文件（不含学生数据与 API Key）：

- `app.json`：版本、窗口状态、默认班级 / 考试、引导完成标记、学校名（可选）、更新源工作仓库
- `models.json`：模型服务配置（不含密钥）
- `rules.json`：规则启停与阈值
- `report_rules.md`：分析口径与报告规则文本

`secrets/` 下为 DPAPI 加密文件：`db.key.enc`（数据库密钥）、`credentials.dat`（模型 API Key）。

## 统计口径

- 缺考 / 免考 / 未录入不参与平均分、得分率、及格率、优秀率与排名。
- 科目得分率 = `score / full_score`；班级平均分 = 该科正常成绩算术平均。
- 总分：仅当所有考试科目均为 `normal` 时为完整总分；不完整学生显示“不完整”，不参与总分排名与总分趋势，但可计算已录入科目得分率。
- 总分得分率 = 正常科目得分之和 / 对应满分之和。
- 及格 / 优秀：默认满分 60% / 85%，可在规则中配置；分母为该科正常人数。
- 班级位次：按总分得分率降序，并列同名次；仅完整数据参与。
- 百分位 = 低于该生得分率的人数 ÷（有效人数 − 1）× 100%；有效人数 < 2 显示“—”。
- 趋势：优先比较总分得分率；两次考试科目不一致时只比较共同科目并注明；无历史显示“暂无对比”；本次不完整不计算总分趋势。
- 相对优势 / 薄弱：个人某科得分率与个人平均得分率之差，默认 ≥ 10pp 标记；阈值可配置；仅作描述。

## 报告内容结构（`content_json`）

```json
{
  "sections": {
    "overall": { "body": "", "evidence": [], "aiGenerated": false, "aiNarrative": "" },
    "subjects": { "body": "", "evidence": [], "aiGenerated": false, "aiNarrative": "" },
    "trend": { "body": "", "evidence": [], "aiGenerated": false, "aiNarrative": "" },
    "causes": {
      "body": "",
      "hypotheses": [{ "id": "", "title": "", "body": "", "evidence": [], "aiGenerated": true }],
      "disclaimer": "",
      "aiGenerated": false
    },
    "teacher": { "body": "", "aiNextSteps": [], "aiGenerated": false }
  },
  "teacherNote": ""
}
```

## 座位布局结构（`layout_json`）

```json
{ "aisles": [4], "disabled": ["6-8", "6-7"], "podium": "front" }
```

- `aisles`：在指定列号之后留出过道；`disabled`：不可用座位键 `"row-col"`；`podium` 固定为前方。
- 排号 1 为最靠近讲台，列号 1 为教室左侧。
