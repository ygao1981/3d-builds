import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

class RenderBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <main className="fatal-screen">
          <div className="brand-mark">L</div>
          <h1>工作台暂时无法显示</h1>
          <p>
            已保存的本机草稿会保留。请刷新页面；如果问题持续，请联系维护人员检查运行日志。
          </p>
          <button className="button primary" onClick={() => location.reload()}>
            重新加载工作台
          </button>
          <details>
            <summary>查看错误信息</summary>
            <pre>{String(this.state.error.message)}</pre>
          </details>
        </main>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById("root")).render(
  <RenderBoundary>
    <App />
  </RenderBoundary>,
);
