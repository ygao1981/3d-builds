import React from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Cloud,
  CloudOff,
  FileClock,
  FileJson,
  FolderOpen,
  HardDrive,
  LockKeyhole,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, EmptyState, IconButton, formatDate } from "./ui.jsx";
import { money } from "../../shared/quote.mjs";

export const TEMPLATES = [
  {
    id: "starter",
    name: "基础输送线",
    subtitle: "直线输送与识别",
    description: "连接皮带、滚筒和识别模块，快速建立基础方案。",
    color: "blue",
    tags: ["连续输送", "识别工位"],
  },
  {
    id: "sorting",
    name: "分拣作业线",
    subtitle: "分流与合流工艺",
    description: "验证多路流转与汇合工况，观察分流后的负载。",
    color: "orange",
    tags: ["多路分流", "流量平衡"],
  },
  {
    id: "pallet",
    name: "托盘输送线",
    subtitle: "重载滚筒与缓存",
    description: "以托盘工况为起点，规划缓冲及设备节拍。",
    color: "purple",
    tags: ["托盘输送", "缓冲区"],
  },
  {
    id: "empty",
    name: "空白方案",
    subtitle: "从第一台设备开始",
    description: "自行定义设备组合、场地范围和运行工况。",
    color: "slate",
    tags: ["自由组合", "全新布局"],
  },
];

export function TemplateCards({ onCreate }) {
  return (
    <div className="template-grid">
      {TEMPLATES.map((template, index) => (
        <button
          className={`template-card template-${template.color}`}
          key={template.id}
          onClick={() => onCreate(template.id)}
          data-testid={`template-${template.id}`}
        >
          <div className="template-visual" aria-hidden="true">
            <span className="template-line line-a" />
            <span className="template-line line-b" />
            <span className="template-line line-c" />
            <span className="template-node node-a" />
            <span className="template-node node-b" />
            <span className="template-node node-c" />
            <span className="template-ordinal">0{index + 1}</span>
          </div>
          <div className="template-copy">
            <h3>
              {template.name}
              <ArrowRight size={17} />
            </h3>
            <p>{template.description}</p>
            <div>
              {template.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

export default function ProjectsView({
  project,
  session,
  projects,
  quotes,
  loading,
  loadError,
  onRefresh,
  onLogin,
  onCreate,
  onLoad,
  onDelete,
  onSave,
  onExport,
  onImport,
  onOpenQuote,
  draftSavedAt,
  serverSavedId,
  saving,
}) {
  return (
    <div className="page-scroll projects-page" data-testid="projects-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PROJECT WORKSPACE</div>
          <h1>每一个方案，都有清晰的起点。</h1>
          <p>从工艺模板开始，保存设计过程，并与团队交接。</p>
        </div>
        <button className="button primary" onClick={() => onCreate("empty")}>
          <Plus size={17} />
          新建空白方案
        </button>
      </div>
      <section className="project-section">
        <div className="section-heading">
          <div>
            <h2>选择起始模板</h2>
            <p>模板包含可编辑的设备、连接与工况参数。</p>
          </div>
          <Badge tone="blue">4 种起点</Badge>
        </div>
        <TemplateCards onCreate={onCreate} />
      </section>
      <section className="current-draft surface">
        <div className="draft-icon">
          <HardDrive size={23} strokeWidth={1.5} />
        </div>
        <div>
          <span>当前本机草稿</span>
          <h3>{project.name}</h3>
          <p>
            {project.nodes.length} 台设备 · {project.connections.length} 组连接
            ·{" "}
            {draftSavedAt
              ? `${formatDate(draftSavedAt)} 自动保存`
              : "自动保存中"}
          </p>
        </div>
        <div className="draft-actions">
          <button className="button" onClick={onImport}>
            <Upload size={15} />
            导入项目
          </button>
          <button
            className="button"
            onClick={onExport}
            data-testid="export-project"
          >
            <ArrowDownToLine size={15} />
            导出项目
          </button>
          <button
            className="button primary"
            onClick={onSave}
            disabled={saving}
            data-testid="save-project-page"
          >
            <Cloud size={15} />
            {saving ? "保存中…" : "保存到项目库"}
          </button>
        </div>
      </section>
      <section className="project-section">
        <div className="section-heading">
          <div>
            <h2>
              项目库 <span>{projects.length}</span>
            </h2>
            <p>已保存方案可跨会话加载，并检查版本冲突。</p>
          </div>
          <button
            className="button quiet"
            onClick={onRefresh}
            disabled={loading || !session.authenticated}
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            刷新
          </button>
        </div>
        {!session.authenticated ? (
          <div className="login-empty surface">
            <div className="empty-icon">
              <Cloud size={30} strokeWidth={1.5} />
            </div>
            <div>
              <h3>
                {session.setupRequired
                  ? "设置管理员，启用项目库"
                  : "登录后管理已保存的项目"}
              </h3>
              <p>
                本机草稿、设计、仿真与导出可直接使用。项目库和冻结报价需要账户。
              </p>
            </div>
            <button className="button primary" onClick={onLogin}>
              <LockKeyhole size={16} />
              {session.setupRequired ? "设置管理员" : "登录账户"}
            </button>
          </div>
        ) : loadError ? (
          <div className="inline-alert error">
            <CloudOff size={21} />
            <div>
              <strong>项目库暂时无法加载</strong>
              <p>{loadError}</p>
            </div>
            <button className="button" onClick={onRefresh}>
              重试
            </button>
          </div>
        ) : (
          <div className="surface saved-projects">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>项目名称</th>
                    <th>客户 / 单位</th>
                    <th>设备</th>
                    <th>版本</th>
                    <th>最近更新</th>
                    <th className="table-actions-cell">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <button
                          className="project-name-button"
                          onClick={() => onLoad(item.id)}
                        >
                          <FolderOpen size={17} />
                          <strong>{item.name}</strong>
                          {serverSavedId === item.id && (
                            <Badge tone="blue">当前</Badge>
                          )}
                        </button>
                      </td>
                      <td>{item.customer || "—"}</td>
                      <td>{item.nodeCount} 台</td>
                      <td>v{item.version}</td>
                      <td>{formatDate(item.updatedAt)}</td>
                      <td className="table-actions-cell">
                        <button
                          className="text-button"
                          onClick={() => onLoad(item.id)}
                          data-testid={`load-project-${item.id}`}
                        >
                          打开
                          <ArrowRight size={13} />
                        </button>
                        <IconButton
                          icon={Trash2}
                          label={`删除项目 ${item.name}`}
                          className="danger-quiet"
                          onClick={() => onDelete(item)}
                          data-testid={`delete-project-${item.id}`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!projects.length && (
              <EmptyState
                icon={FolderOpen}
                title={loading ? "正在读取项目库…" : "项目库还没有方案"}
                action={
                  !loading && (
                    <button className="button" onClick={onSave}>
                      <Cloud size={15} />
                      保存当前方案
                    </button>
                  )
                }
              >
                保存当前方案后，即可在这里打开和管理。
              </EmptyState>
            )}
          </div>
        )}
      </section>
      {session.authenticated && (
        <section className="project-section">
          <div className="section-heading">
            <div>
              <h2>
                冻结报价 <span>{quotes.length}</span>
              </h2>
              <p>保留生成时的设备清单、目录版本与费用快照。</p>
            </div>
            <FileClock size={21} className="muted" />
          </div>
          <div className="surface">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>关联项目</th>
                    <th>状态</th>
                    <th>目录版本</th>
                    <th>冻结时间</th>
                    <th className="money-cell">金额</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {quotes.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.projectName || item.projectId}</strong>
                      </td>
                      <td>
                        <Badge
                          tone={
                            item.status === "INCOMPLETE"
                              ? "amber"
                              : item.demo || item.status === "DEMO"
                                ? "blue"
                                : "green"
                          }
                        >
                          {item.status === "INCOMPLETE"
                            ? "待核价"
                            : item.demo || item.status === "DEMO"
                              ? "样例预算"
                              : "目录估价"}
                        </Badge>
                      </td>
                      <td>{item.catalogVersion}</td>
                      <td>{formatDate(item.issuedAt)}</td>
                      <td className="money-cell">{money(item.totalMinor)}</td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => onOpenQuote(item.id)}
                        >
                          查看
                          <ArrowRight size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {quotes.length === 0 && (
              <EmptyState icon={FileClock} title="还没有冻结报价">
                在清单报价中冻结一个版本，便于后续核对和交接。
              </EmptyState>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
