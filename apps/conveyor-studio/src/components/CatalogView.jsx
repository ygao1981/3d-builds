import {seriesById} from "../../shared/series.mjs";
import React, { useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Box,
  Check,
  ChevronRight,
  Layers3,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import ProductSketch from "./ProductSketch.jsx";
import { Badge, EmptyState, Modal, formatNumber } from "./ui.jsx";
import { money } from "../../shared/quote.mjs";

export const PARAM_LABELS = {
  branchAngle:"支路角度",turnAngle:"转弯角度",rollerPitch:"辊距",rollerDiameter:"辊径",landing:"单端水平段",rise:"进出口高差",
  length: "设备长度",
  width: "有效宽度",
  height: "输送面高度",
  speed: "运行速度",
  liftHeight: "提升高度",
  capacity: "缓冲容量",
  serviceSeconds: "处理时间",
};
export const PARAM_UNITS = {
  branchAngle:"°",turnAngle:"°",rollerPitch:"m",rollerDiameter:"m",landing:"m",rise:"m",
  length: "m",
  width: "m",
  height: "m",
  speed: "m/s",
  liftHeight: "m",
  capacity: "件",
  serviceSeconds: "s",
};

export function PriceLabel({ product, catalog }) {
  const { pricing } = product;
  const known =
    pricing.baseMinor === null
      ? null
      : pricing.basis === "meter"
        ? pricing.perMeterMinor
        : pricing.baseMinor;
  return (
    <>
      <strong>{known == null ? "待核价" : money(known)}</strong>
      {known != null && (
        <span> / {pricing.basis === "meter" ? "米" : "台"}</span>
      )}
      <small>
        {catalog.status === "demo" ? "样例价格" : "目录价格"}
        {pricing.basis === "meter" && pricing.baseMinor > 0
          ? " · 另含基础费"
          : ""}
      </small>
    </>
  );
}

const BROCHURE_REFS = {
  belt: { series: "SBCB / 伸缩皮带", page: "conveying-belt.html" },
  roller: { series: "LRCA 直线辊道", page: "conveying-roller.html" },
  curve: { series: "TRCB 转弯辊道", page: "conveying-roller.html" },
  merge: { series: "BRCA 斜口合流", page: "conveying-roller.html" },
  diverter: { series: "RSSA / DSYZ 分流", page: "conveying-transfer.html" },
  lift: { series: "查看 LS-W / LS-L 系列", page: "conveying-lifter.html" },
  scanner: { series: "单件分离 · DWS 工位", page: "conveying-transfer.html" },
  buffer: { series: "LRCA 积放缓存段", page: "conveying-roller.html" },
};

export default function CatalogView({
  catalog,
  onAdd,
  onSeries,
  onOpenAssets,
  onImportCatalog,
  onExportCatalog,
  admin,
  productHubBase = "http://127.0.0.1:8096",
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [detail, setDetail] = useState(null);
  const series=Object.entries(seriesById).filter(([,s])=>s.name.toLowerCase().includes(query.toLowerCase().trim())&&
    (category==="all"||catalog.products.some(p=>p.type===s.type&&p.category===category)));
  const categories = [...new Set(catalog.products.map((p) => p.category))];
  const products = useMemo(
    () =>
      catalog.products.filter(
        (product) =>
          (category === "all" || product.category === category) &&
          `${product.name} ${product.subtitle} ${product.sku} ${product.description}`
            .toLowerCase()
            .includes(query.toLowerCase().trim()),
      ),
    [catalog, query, category],
  );
  return (
    <div className="page-scroll catalog-page" data-testid="catalog-page">
      <section className="catalog-hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span />
            MODULAR CONVEYOR SYSTEM
          </div>
          <h1>
            让每一段输送，
            <br />
            <em>连接成完整方案。</em>
          </h1>
          <p>
            从模块选型到产线规划，在一个工作台中
            <br className="desktop-only" />
            完成设计、验证与成本评估。
          </p>
          <div className="hero-facts">
            <span>
              <Box size={15} />
              {catalog.products.length} 类标准模块
            </span>
            <span>
              <Layers3 size={15} />
              参数化三维设计
            </span>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-orbit orbit-a" />
          <div className="hero-orbit orbit-b" />
          <div className="hero-product">
            <ProductSketch type="scanner" />
          </div>
          <div className="hero-caption">
            <i />
            <span>输送 · 分流 · 识别 · 缓存</span>
            <span className="hero-number">08</span>
          </div>
        </div>
      </section>
      <section className="catalog-section">
        <div className="section-heading">
          <div>
            <div className="eyebrow">PRODUCT COLLECTION</div>
            <h2>
              找到适合的输送模块{" "}
              <span>{catalog.products.length.toString().padStart(2, "0")}</span>
            </h2>
          </div>
          <div className="section-actions">
            <Badge tone={catalog.status === "demo" ? "amber" : "green"}>
              {catalog.status === "demo" ? "样例目录" : "已核准目录"}
            </Badge>
            <button className="button quiet" onClick={onOpenAssets}>
              <Layers3 size={16} />
              资产库
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
        <div className="catalog-toolbar">
          <div className="filter-pills" role="group" aria-label="设备分类">
            <button
              className={category === "all" ? "active" : ""}
              onClick={() => setCategory("all")}
            >
              全部设备
            </button>
            {categories.map((item) => (
              <button
                className={category === item ? "active" : ""}
                key={item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <label className="search-box">
            <Search size={17} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称、型号或用途"
              aria-label="搜索产品"
              data-testid="catalog-search"
            />
          </label>
        </div>
        <div className="product-grid">
          {products.map((product, index) => (
            <article
              className="product-card"
              key={product.type}
              data-testid={`product-card-${product.type}`}
            >
              <button
                className="product-image"
                onClick={() => setDetail(product)}
                title={`查看${product.name}详情`}
              >
                <span className="product-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <ProductSketch type={product.type} />
                <span className="product-category">{product.category}</span>
              </button>
              <div className="product-info">
                <div className="product-name-row">
                  <h3>
                    <button onClick={() => setDetail(product)}>
                      {product.name}
                    </button>
                  </h3>
                  <span>{product.sku}</span>
                </div>
                <p>{product.subtitle}</p>
                <div className="product-specs">
                  <span>
                    {formatNumber(product.defaults.width * 1000)} mm 有效宽度
                  </span>
                  <i />
                  <span>≤ {product.maxLoadKg} kg</span>
                  {BROCHURE_REFS[product.type] && (
                    <>
                      <i />
                      <a
                        className="product-series-link"
                        href={`${productHubBase}/${BROCHURE_REFS[product.type].page}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="在力生产品中心查看对应官方系列参数"
                      >
                        {BROCHURE_REFS[product.type].series} ↗
                      </a>
                    </>
                  )}
                </div>
                <div className="product-bottom">
                  <div className="price-label">
                    <PriceLabel product={product} catalog={catalog} />
                  </div>
                  <button
                    className="add-product"
                    onClick={() => onAdd(product.type)}
                    title={`将${product.name}添加到方案`}
                    aria-label={`将${product.name}添加到方案`}
                    data-testid={`catalog-add-${product.type}`}
                  >
                    <Plus size={20} />
                  </button>
                </div>
              </div>
            </article>
          ))}
          {series.map(([id,s])=>(
            <article key={id} className="product-card" data-testid={"series-card-"+id.slice(7)}>
              <button className="product-image" onClick={()=>onSeries(id)} title={"选用"+s.name}>
                <ProductSketch type={s.type} assetId={id}/>
                <span className="product-category">规划机型</span>
              </button>
              <div className="product-info">
                <div className="product-name-row"><h3><button onClick={()=>onSeries(id)}>{s.name}</button></h3></div>
                <p>{s.guide}</p>
                <div className="product-bottom">
                  <div className="price-label"><strong>待核价</strong></div>
                  <button className="button" onClick={()=>onSeries(id)}>选型与接驳</button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {products.length === 0 && !series.length && (
          <EmptyState icon={Search} title="没有找到匹配的设备">
            换一个关键词，或选择其他分类。
          </EmptyState>
        )}
        <div className="catalog-footer">
          <p>
            <span className="status-dot" />
            目录版本 {catalog.version} ·{" "}
            {catalog.status === "demo"
              ? "产品参数与价格用于方案试算"
              : `来源：${catalog.source}`}
          </p>
          <div>
            <button className="text-button" onClick={onExportCatalog}>
              <ArrowDownToLine size={14} />
              导出目录
            </button>
            {admin && (
              <button className="text-button" onClick={onImportCatalog}>
                <SlidersHorizontal size={14} />
                更新目录
              </button>
            )}
          </div>
        </div>
      </section>
      {detail && (
        <Modal
          title={detail.name}
          subtitle={detail.sku}
          wide
          onClose={() => setDetail(null)}
          footer={
            <>
              <button className="button" onClick={() => setDetail(null)}>
                返回目录
              </button>
              <button
                className="button primary"
                onClick={() => {
                  onAdd(detail.type);
                  setDetail(null);
                }}
              >
                <Plus size={17} />
                加入当前方案
              </button>
            </>
          }
        >
          <div className="product-detail">
            <div className="product-detail-image">
              <ProductSketch type={detail.type} />
              <Badge tone="blue">{detail.category}</Badge>
            </div>
            <div>
              <h3>{detail.subtitle}</h3>
              <p>{detail.description}</p>
              <ul className="feature-list">
                {detail.features.map((feature) => (
                  <li key={feature}>
                    <Check size={15} />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="price-label detail-price">
                <PriceLabel product={detail} catalog={catalog} />
              </div>
            </div>
          </div>
          <h3 className="subsection-title">默认参数与可调范围</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>参数</th>
                  <th>默认值</th>
                  <th>可调范围</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(detail.defaults).map(([key, value]) => (
                  <tr key={key}>
                    <td>
                      {key === "length" && detail.type === "curve"
                        ? "转弯半径"
                        : PARAM_LABELS[key] || key}
                    </td>
                    <td>
                      {value} {PARAM_UNITS[key] || ""}
                    </td>
                    <td>
                      {detail.bounds[key]
                        ? `${detail.bounds[key].min} – ${detail.bounds[key].max} ${PARAM_UNITS[key] || ""}`
                        : "固定"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
}
