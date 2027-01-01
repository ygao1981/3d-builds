import {liftOptions} from "../../shared/lift.mjs";
import React from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronRight,
  ClipboardList,
  FileJson,
  LockKeyhole,
  Printer,
  ReceiptText,
  Send,
} from "lucide-react";
import { money } from "../../shared/quote.mjs";
import {
  Badge,
  NumberField,
  TextField,
  formatDate,
  formatNumber,
} from "./ui.jsx";

export function QuoteLines({ quote }) {
  return (
    <div className="table-wrap quote-table">
      <table>
        <thead>
          <tr>
            <th className="row-no">#</th>
            <th>设备 / 型号</th>
            <th>数量</th>
            <th>输送路径</th>
            <th>计价方式</th>
            <th className="money-cell">金额（折扣前）</th>
          </tr>
        </thead>
        <tbody>
          {quote.lines.map((line, i) => (
            <tr key={`${line.sku}-${i}`}>
              <td className="row-no">{String(i + 1).padStart(2, "0")}</td>
              <td>
                <strong>{line.name}</strong>
                <small>{line.sku}</small>
                {line.configuration && (
                  <small className="bom-configuration">
                    {line.type === "curve" ? "半径" : "长"}{" "}
                    {line.configuration.length} × 宽 {line.configuration.width}{" "}
                    × 高 {line.configuration.height} m
                    {line.configuration.liftMode&&<> · {liftOptions("studio.lsw").find(o=>o.value===line.configuration.liftMode)?.label} · 行程 {line.configuration.liftHeight} m</>}
                  </small>
                )}
              </td>
              <td>
                {line.quantity}
                <small className="inline"> 台</small>
              </td>
              <td>
                {formatNumber(line.transportLengthM ?? line.lengthM, 2)}
                <small className="inline"> m</small>
              </td>
              <td>
                <Badge>
                  {line.pricingBasis === "meter" ? "按长度" : "按台"}
                </Badge>
              </td>
              <td className="money-cell">
                {line.pending ? (
                  <Badge tone="amber">待核价</Badge>
                ) : (
                  money(line.totalMinor)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {quote.lines.length === 0 && (
        <div className="empty-table">
          方案中还没有设备，添加模块后会自动生成清单。
        </div>
      )}
    </div>
  );
}

export function QuoteTotals({ quote }) {
  return (
    <dl className="quote-totals">
      <div>
        <dt>{quote.pendingCount ? "已知设备小计" : "设备小计"}</dt>
        <dd>{money(quote.knownSubtotalMinor)}</dd>
      </div>
      <div>
        <dt>优惠金额</dt>
        <dd>−{money(quote.discountMinor)}</dd>
      </div>
      <div>
        <dt>税额</dt>
        <dd>{money(quote.taxMinor)}</dd>
      </div>
      <div>
        <dt>运输费用</dt>
        <dd>{money(quote.freightMinor)}</dd>
      </div>
      <div>
        <dt>安装费用</dt>
        <dd>{money(quote.installationMinor)}</dd>
      </div>
      <div className="total-row">
        <dt>
          方案总价
          <small>
            {quote.pendingCount
              ? `含 ${quote.pendingCount} 项待核价`
              : quote.demo
                ? "样例预算 · 非正式报价"
                : "人民币 CNY"}
          </small>
        </dt>
        <dd data-testid="quote-total">
          {quote.totalMinor == null ? "待核价" : money(quote.totalMinor)}
        </dd>
      </div>
    </dl>
  );
}

export default function QuoteView({
  project,
  quote,
  catalog,
  onUpdateProject,
  onUpdateQuote,
  onCsv,
  onJson,
  onCpq,
  onFreeze,
  freezing,
  onPlan,
  frozen,
}) {
  return (
    <div className="page-scroll quote-page" data-testid="quote-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">BILL OF MATERIALS & QUOTATION</div>
          <h1>从设计清单，得到清晰预算。</h1>
          <p>设备与布局实时关联，调整参数后自动重新核算。</p>
        </div>
        <div className="page-heading-actions print-hide">
          <button
            className="button"
            onClick={() => window.print()}
            data-testid="print-quote"
          >
            <Printer size={16} />
            打印报价
          </button>
          <button
            className="button primary"
            onClick={onFreeze}
            disabled={freezing || !project.nodes.length}
            data-testid="freeze-quote"
          >
            <LockKeyhole size={16} />
            {freezing ? "冻结中…" : "冻结当前报价"}
          </button>
        </div>
      </div>
      <div className="quote-layout">
        <section className="quote-document surface">
          <header className="quote-document-header">
            <div className="quote-brand">
              <img
                src="/lisen-logo.svg"
                alt="力生智能 LISEN"
                className="quote-brand-logo"
              />
              <div>
                <strong>LISEN STUDIO</strong>
                <span>输送系统方案清单</span>
              </div>
            </div>
            <div className="quote-doc-status">
              <Badge
                tone={
                  quote.pendingCount ? "amber" : quote.demo ? "blue" : "green"
                }
              >
                {quote.pendingCount
                  ? "部分待核价"
                  : quote.demo
                    ? "样例预算"
                    : "目录估价"}
              </Badge>
              <small>目录版本 {quote.catalogVersion}</small>
            </div>
          </header>
          <div className="quote-project-meta">
            <div>
              <span>项目名称</span>
              <h2>{project.name}</h2>
            </div>
            <div>
              <span>客户 / 单位</span>
              <strong>{project.customer || "尚未填写"}</strong>
            </div>
            <div>
              <span>设备总数</span>
              <strong>
                {project.nodes.length}
                <small> 台 / {quote.lines.length} 种配置</small>
              </strong>
            </div>
          </div>
          <QuoteLines quote={quote} />
          <div className="quote-document-bottom">
            <div className="quote-notes">
              <h3>报价说明</h3>
              <ul>
                {quote.notes.map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
              {quote.pendingCount > 0 && (
                <p className="pending-notice">
                  <AlertCircle size={15} />
                  待核价项目未计入完整总价，请补齐价格后再确认预算。
                </p>
              )}
              <button className="text-button print-hide" onClick={onPlan}>
                返回设计，调整设备
                <ArrowUpRight size={14} />
              </button>
            </div>
            <QuoteTotals quote={quote} />
          </div>
          <footer className="quote-document-footer">
            <span>LISEN · 输送系统设计台</span>
            <span>
              币种 CNY ·{" "}
              {new Date(quote.issuedAt).toLocaleDateString("zh-CN", {
                timeZone: "Asia/Shanghai",
              })}
            </span>
          </footer>
        </section>
        <aside className="quote-sidebar print-hide">
          <section className="surface">
            <div className="surface-heading">
              <h2>费用设置</h2>
              <ReceiptText size={17} />
            </div>
            <div className="surface-content">
              <div className="field-grid">
                <NumberField
                  label="优惠折扣"
                  value={Number((project.quote.discountRate * 100).toFixed(4))}
                  min={0}
                  max={100}
                  step={1}
                  suffix="%"
                  onChange={(value) =>
                    onUpdateQuote({ discountRate: value / 100 })
                  }
                  testId="quote-discount"
                />
                <NumberField
                  label="增值税率"
                  value={Number((project.quote.taxRate * 100).toFixed(4))}
                  min={0}
                  max={100}
                  step={1}
                  suffix="%"
                  onChange={(value) => onUpdateQuote({ taxRate: value / 100 })}
                  testId="quote-tax"
                />
              </div>
              <NumberField
                label="运输费用"
                value={project.quote.freight / 100}
                min={0}
                max={100000000}
                step={100}
                suffix="元"
                onChange={(value) =>
                  onUpdateQuote({ freight: Math.round(value * 100) })
                }
                testId="quote-freight"
              />
              <NumberField
                label="安装费用"
                value={project.quote.installation / 100}
                min={0}
                max={100000000}
                step={100}
                suffix="元"
                onChange={(value) =>
                  onUpdateQuote({ installation: Math.round(value * 100) })
                }
                testId="quote-installation"
              />
              <p className="field-help">
                税费与费用按当前规则计算，最终口径以业务核准为准。
              </p>
            </div>
          </section>
          <section className="surface">
            <div className="surface-heading">
              <h2>项目信息</h2>
              <ClipboardList size={17} />
            </div>
            <div className="surface-content">
              <TextField
                required
                label="项目名称"
                value={project.name}
                maxLength={120}
                onChange={(name) => onUpdateProject({ name })}
                testId="quote-project-name"
              />
              <TextField
                label="客户 / 单位"
                value={project.customer}
                maxLength={160}
                onChange={(customer) => onUpdateProject({ customer })}
                placeholder="填写客户名称"
              />
              <TextField
                label="项目说明"
                value={project.description}
                maxLength={2000}
                onChange={(description) => onUpdateProject({ description })}
                multiline
                placeholder="记录工艺要求与范围"
              />
            </div>
          </section>
          <section className="surface">
            <div className="surface-heading">
              <h2>导出与交接</h2>
              <ArrowDownToLine size={17} />
            </div>
            <div className="export-actions">
              <button onClick={onCsv} data-testid="export-csv">
                <span className="file-icon">CSV</span>
                <div>
                  <strong>导出设备清单</strong>
                  <small>可在电子表格中继续处理</small>
                </div>
                <ChevronRight size={16} />
              </button>
              <button onClick={onJson} data-testid="export-quote-json">
                <span className="file-icon json">JSON</span>
                <div>
                  <strong>导出报价数据</strong>
                  <small>保留价格、目录版本与状态</small>
                </div>
                <ChevronRight size={16} />
              </button>
              <button onClick={onCpq} data-testid="export-cpq">
                <span className="file-icon cpq">CPQ</span>
                <div>
                  <strong>导出选型交换文件</strong>
                  <small>供后续 CPQ 适配使用</small>
                </div>
                <ChevronRight size={16} />
              </button>
            </div>
          </section>
          {frozen && (
            <div className="frozen-state">
              <Check size={18} />
              <div>
                <strong>最近报价已冻结</strong>
                <span>{formatDate(frozen.issuedAt)}</span>
                <p>后续修改会生成新的预算，不会改写已冻结版本。</p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
