import SeriesPicker, {linkedSeries} from "./components/SeriesPicker.jsx";
import {placeEquipment, createLine, resizeConnected, resizeLineWidth} from "../shared/layout.mjs";
import {seriesFor} from "../shared/series.mjs";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cloud,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FolderOpen,
  Grid2X2,
  HardDrive,
  LayoutDashboard,
  Layers3,
  Link2,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  LogOut,
  Magnet,
  Maximize2,
  Menu,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Settings2,
  ShieldCheck,
  Sun,
  Tag,
  Trash2,
  Undo2,
  Upload,
  User,
  X,
} from "lucide-react";
import SceneView from "./SceneView.jsx";
import { displayFrame } from "./scene/playback.mjs";
import CatalogView from "./components/CatalogView.jsx";
import {
  EquipmentLibrary,
  IssuesPanel,
  NodeInspector,
} from "./components/PlannerPanels.jsx";
import SimulationView from "./components/SimulationView.jsx";
import QuoteView, { QuoteLines, QuoteTotals } from "./components/QuoteView.jsx";
import ProjectsView, { TemplateCards } from "./components/ProjectsView.jsx";
import {
  Badge,
  Busy,
  EmptyState,
  IconButton,
  Modal,
  Notices,
  NumberField,
  TextField,
  formatDate,
} from "./components/ui.jsx";
import {
  DEFAULT_CATALOG,
  getProduct,
  validateCatalog,
} from "../shared/catalog.mjs";
import {
  cloneProject,
  connectNodes,
  createNode,
  createProject,
  disconnectNode,
  inspectProject,
  portsFor,
  snapNode,
  validateProject,
} from "../shared/project.mjs";
import { createSimulation, runSimulation } from "../shared/simulation.mjs";
import {
  calculateQuote,
  projectToCpqRequest,
  quoteToCsv,
} from "../shared/quote.mjs";
import { api, setCsrfToken } from "./api.mjs";
import {
  downloadFile,
  projectFingerprint,
  readDraft,
  readJsonFile,
  saveDraft,
} from "./storage.mjs";

const NAVIGATION = [
  { id: "catalog", name: "产品目录", subtitle: "产品与选型", icon: Grid2X2 },
  { id: "planner", name: "方案设计", subtitle: "三维布局", icon: Layers3 },
  {
    id: "simulation",
    name: "工艺仿真",
    subtitle: "运行与验证",
    icon: Activity,
  },
  { id: "quote", name: "清单报价", subtitle: "设备与预算", icon: FileJson },
  {
    id: "projects",
    name: "我的项目",
    subtitle: "保存与交接",
    icon: FolderOpen,
  },
];
const INITIAL_SESSION = {
  authenticated: false,
  setupRequired: false,
  user: null,
  csrfToken: null,
};

function getInitialState() {
  const params = new URLSearchParams(window.location.search);
  const templateParam = params.get("template");
  if (templateParam && ["starter", "sorting", "pallet", "empty"].includes(templateParam)) {
    return {
      project: createProject(templateParam),
      savedAt: null,
      restored: false,
      fromDeepLink: true,
    };
  }
  const draft = readDraft();
  if (draft?.project) {
    try {
      return {
        project: validateProject(draft.project),
        savedAt: draft.savedAt,
        restored: true,
      };
    } catch {
      return {
        project: createProject("starter"),
        savedAt: null,
        restored: false,
        invalid: true,
      };
    }
  }
  return { project: createProject("starter"), savedAt: null, restored: false };
}

function getInitialView() {
  const viewParam = new URLSearchParams(window.location.search).get("view");
  if (viewParam && ["catalog", "planner", "simulation", "quote", "projects"].includes(viewParam)) {
    return viewParam;
  }
  return "planner";
}

function getProductHubBase() {
  const raw = new URLSearchParams(window.location.search).get("productUrl");
  if (raw && /^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, "");
  return "http://127.0.0.1:8096";
}

function useProjectHistory(initial) {
  const [project, setState] = useState(initial);
  const projectRef = useRef(initial);
  const history = useRef({ past: [], future: [] });
  const [counts, setCounts] = useState({ past: 0, future: 0 });
  const updateCounts = () =>
    setCounts({
      past: history.current.past.length,
      future: history.current.future.length,
    });
  const setProject = useCallback(
    (next, { reset = false, record = true } = {}) => {
      if (reset) history.current = { past: [], future: [] };
      else if (record) {
        history.current.past.push(projectRef.current);
        if (history.current.past.length > 60) history.current.past.shift();
        history.current.future = [];
      }
      projectRef.current = next;
      setState(next);
      updateCounts();
    },
    [],
  );
  const undo = useCallback(() => {
    const { past, future } = history.current;
    if (!past.length) return;
    future.push(projectRef.current);
    const next = past.pop();
    projectRef.current = next;
    setState(next);
    updateCounts();
  }, []);
  const redo = useCallback(() => {
    const { past, future } = history.current;
    if (!future.length) return;
    history.current.past.push(projectRef.current);
    const next = future.pop();
    projectRef.current = next;
    setState(next);
    updateCounts();
  }, []);
  return {
    project,
    projectRef,
    setProject,
    undo,
    redo,
    canUndo: counts.past > 0,
    canRedo: counts.future > 0,
  };
}

function AuthDialog({ setup, onClose, onSuccess }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (setup && password !== confirmation) {
      setError("两次密码不一致，请重新输入。");
      return;
    }
    setBusy(true);
    try {
      const next = await api.login({ name: name.trim(), password }, setup);
      onSuccess(next);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={setup ? "设置工作台管理员" : "登录项目库"}
      subtitle={
        setup
          ? "首次设置后，即可保存项目和管理价格目录。"
          : "登录以保存方案、冻结报价及管理历史项目。"
      }
      onClose={onClose}
    >
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-symbol">
          <LockKeyhole size={26} strokeWidth={1.5} />
        </div>
        <div className="field">
          <label htmlFor="account-name">账户名称</label>
          <input
            id="account-name"
            name="username"
            autoComplete="username"
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={3}
            maxLength={60}
            required
            placeholder="3～60 个字符"
            data-testid="account-name"
          />
        </div>
        <div className="field">
          <label htmlFor="account-password">密码</label>
          <input
            id="account-password"
            name="password"
            type="password"
            autoComplete={setup ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={setup ? 12 : undefined}
            maxLength={128}
            required
            placeholder={setup ? "至少 12 个字符" : "输入账户密码"}
            data-testid="account-password"
          />
        </div>
        {setup && (
          <div className="field">
            <label htmlFor="account-confirm-password">确认密码</label>
            <input
              id="account-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              minLength={12}
              maxLength={128}
              required
              data-testid="account-confirm-password"
            />
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            <AlertCircle size={16} />
            {error}
          </div>
        )}
        <button
          type="submit"
          className="button primary full"
          disabled={busy}
          data-testid="account-submit"
        >
          {busy ? (
            <Busy>正在验证</Busy>
          ) : (
            <>
              <LogIn size={17} />
              {setup ? "创建管理员并登录" : "登录"}
            </>
          )}
        </button>
        <p className="auth-note">本机草稿与导出文件不受登录状态影响。</p>
      </form>
    </Modal>
  );
}

export default function App() {
  const [initial] = useState(getInitialState);
  const { project, projectRef, setProject, undo, redo, canUndo, canRedo } =
    useProjectHistory(initial.project);
  const [view, setView] = useState(getInitialView);
  const [productHubBase] = useState(getProductHubBase);
  const [catalog, setCatalog] = useState(DEFAULT_CATALOG);
  const [session, setSession] = useState(INITIAL_SESSION);
  const [serviceState, setServiceState] = useState("checking");
  const [selectedId, setSelectedId] = useState(null);
  const [viewMode, setViewMode] = useState("3d");
  const [fitToken, setFitToken] = useState(0);
  const [showConnections, setShowConnections] = useState(true);
  const [liftSection,setLiftSection]=useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [sceneTheme, setSceneTheme] = useState("light");
  const [cameraPreset, setCameraPreset] = useState(null);
  const [showLibrary, setShowLibrary] = useState(
    () => window.innerWidth >= 1100,
  );
  const [showInspector, setShowInspector] = useState(
    () => window.innerWidth >= 1100,
  );
  const [showIssues, setShowIssues] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  const [seriesChoice, setSeriesChoice] = useState(linkedSeries);
  const [modal, setModal] = useState(seriesChoice ? "series" : null);
  function openSeries(assetId) {
    setSeriesChoice(assetId);
    setModal("series");
  }
  const [confirmation, setConfirmation] = useState(null);
  const [notices, setNotices] = useState([]);
  const noticeId = useRef(0);
  const [draftSavedAt, setDraftSavedAt] = useState(initial.savedAt);
  const [draftError, setDraftError] = useState(false);
  const [serverSavedId, setServerSavedId] = useState(
    initial.project.version > 0 ? initial.project.id : null,
  );
  const [serverFingerprint, setServerFingerprint] = useState("");
  const serverVersion = useRef(initial.project.version);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const loadSerial = useRef(0);
  const [projects, setProjects] = useState([]);
  const [frozenQuotes, setFrozenQuotes] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState("");
  const [conflict, setConflict] = useState(null);
  const [frozenQuote, setFrozenQuote] = useState(null);
  const [viewQuote, setViewQuote] = useState(null);
  const [freezing, setFreezing] = useState(false);
  const [assets, setAssets] = useState(null);
  const [assetError, setAssetError] = useState("");
  const [catalogImport, setCatalogImport] = useState(null);
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [computing, setComputing] = useState(false);
  const [blockedIds, setBlockedIds] = useState([]);
  const [samples, setSamples] = useState([]);
  const simulation = useRef(null);
  const motionFrame = useRef(null);
  const [economy,setEconomy]=useState(null);
  const [software,setSoftware]=useState(false);
  const simulationSignature = useRef("");
  const projectInputRef = useRef(null);
  const catalogInputRef = useRef(null);
  const selected = project.nodes.find((node) => node.id === selectedId) || null;
  const issues = useMemo(
    () => inspectProject(project, catalog),
    [project, catalog],
  );
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  const quote = useMemo(
    () => calculateQuote(project, catalog),
    [project, catalog],
  );
  const dirty = useMemo(() => projectFingerprint(project), [project]) !== serverFingerprint;
  const nav = NAVIGATION.find((item) => item.id === view);

  const notify = useCallback((message, tone = "info") => {
    const id = ++noticeId.current;
    setNotices((items) => [...items.slice(-3), { id, message, tone }]);
    setTimeout(
      () => setNotices((items) => items.filter((item) => item.id !== id)),
      tone === "error" ? 12000 : 7000,
    );
  }, []);
  const acceptSession = useCallback((next) => {
    setSession(next);
    setCsrfToken(next.csrfToken);
    setServiceState("ready");
  }, []);
  useEffect(() => {
    let alive = true;
    Promise.allSettled([api.session(), api.catalog()]).then((results) => {
      if (!alive) return;
      const [sessionResult, catalogResult] = results;
      if (sessionResult.status === "fulfilled")
        acceptSession(sessionResult.value);
      else setServiceState("offline");
      if (catalogResult.status === "fulfilled") {
        try {
          setCatalog(validateCatalog(catalogResult.value.catalog));
        } catch (error) {
          notify(
            `目录未能加载：${error.message}。已使用本机样例目录。`,
            "error",
          );
        }
      }
    });
    if (initial.restored) notify("已恢复上次的本机草稿。", "success");
    if (initial.invalid)
      notify(
        "上次草稿格式无效，已打开基础模板。请导入最近的有效备份。",
        "error",
      );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 1099px)");
    const handleLayout = (event) => {
      setShowLibrary(!event.matches);
      setShowInspector(!event.matches);
    };
    narrow.addEventListener("change", handleLayout);
    return () => narrow.removeEventListener("change", handleLayout);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setDraftSavedAt(saveDraft(project));
        setDraftError(false);
      } catch {
        setDraftError(true);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [project]);
  useEffect(() => {
    if (draftError)
      notify(
        "浏览器无法保存草稿。请立即导出项目 JSON，避免关闭页面后丢失修改。",
        "error",
      );
  }, [draftError]);
  useEffect(() => {
    if (selectedId && !project.nodes.some((node) => node.id === selectedId))
      setSelectedId(null);
  }, [project, selectedId]);
  useEffect(() => {
    const signature = JSON.stringify({
      nodes: project.nodes,
      connections: project.connections,
      simulation: project.simulation,
      floor: project.floor,
      catalogVersion: catalog.version,
    });
    if (signature !== simulationSignature.current) {
      simulationSignature.current = signature;
      simulation.current = null;
      setSnapshot(null);
      setRunning(false);
      setBlockedIds([]);
      setSamples([]);
    }
  }, [project, catalog.version]);
  useEffect(() => {
    if (!running) return;
    let frame;
    let last = null;
    let lastPaint = -1;
    let lastDashboard = -Infinity;
    // The 3D canvas reads every frame. On large lines coalesce only the
    // dashboard DOM updates, keeping the one-second throughput samples.
    const dashboardInterval = projectRef.current.nodes.length > 80 ? 200 : 0;
    let previous=null,latest=null;
    const tick = (time) => {
      const dt =
        last === null
          ? 0
          : Math.min(Math.max(0, (time - last) / 1000), 1) * speed;
      last = time;
      try {
        const engine = simulation.current;
        if (!engine) {
          setRunning(false);
          return;
        }
        const current = engine.step(dt);
        if(current.time!==latest?.time)previous=latest;
        latest=current;
        motionFrame.current=displayFrame(previous,current,engine.elapsed);
        if (current.time !== lastPaint) {
          if (current.finished || time - lastDashboard >= dashboardInterval) {
            setSnapshot(current);
            lastDashboard = time;
          }
          lastPaint = current.time;
          setSamples((items) =>
            items.length === 0 || current.time - items.at(-1).time >= 1
              ? [
                  ...items.slice(-79),
                  {
                    time: current.time,
                    value: current.metrics.throughputPerHour,
                  },
                ]
              : items,
          );
          if (current.finished) {
            setRunning(false);
            notify("本轮工况已完成，结果已保留在当前页面。", "success");
            return;
          }
        }
      } catch (error) {
        setRunning(false);
        notify(error.message, "error");
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      motionFrame.current=null;
    };
  }, [running, speed]);

  const commit = useCallback(
    (updater, options = {}) => {
      try {
        const current = projectRef.current;
        const next =
          typeof updater === "function"
            ? updater(cloneProject(current))
            : updater;
        next.updatedAt = new Date(
          Math.max(Date.now(), Date.parse(next.createdAt)),
        ).toISOString();
        const validated = validateProject(next);
        setProject(validated, options);
        return validated;
      } catch (error) {
        notify(error.message || "修改无法应用，请检查输入参数。", "error");
        return null;
      }
    },
    [notify, setProject],
  );

  const selectNode = useCallback((id) => {
    setSelectedId(id);
    if (id && window.innerWidth < 1100) {
      setShowInspector(true);
      setShowLibrary(false);
    }
  }, []);
  const pauseSimulation = useCallback(() => {
    if (simulation.current && motionFrame.current) setSnapshot(simulation.current.snapshot());
    setRunning(false);
  }, []);
  const navigate = useCallback((next) => {
    setView(next);
    setMobileNav(false);
    setMoreMenu(false);
    if (next !== "simulation") pauseSimulation();
  }, [pauseSimulation]);
  const updateNode = useCallback(
    (id, patch) => {
      const previous = projectRef.current.nodes.find((node) => node.id === id);
      if (!previous) return;
      if (patch.params && seriesFor(previous))
        return commit(current => resizeConnected(current,id,patch.params));
      const geometric = !!(
        patch.position ||
        patch.rotation !== undefined ||
        (patch.params &&
          ["length", "width", "height", "liftHeight"].some(
            (key) =>
              key in patch.params && patch.params[key] !== previous.params[key],
          ))
      );
      const connected =
        geometric &&
        projectRef.current.connections.some(
          (edge) => edge.from.nodeId === id || edge.to.nodeId === id,
        );
      const result = commit((current) => {
        const next = geometric ? disconnectNode(current, id) : current;
        next.nodes = next.nodes.map((node) =>
          node.id === id
            ? {
                ...node,
                ...patch,
                position: { ...node.position, ...patch.position },
                params: { ...node.params, ...patch.params },
              }
            : node,
        );
        return next;
      });
      if (result && connected)
        notify(
          "设备位置或尺寸已更新，原连接已断开。可使用“吸附最近接口”重新对接。",
        );
      return result;
    },
    [commit, notify],
  );
  const deleteNode = useCallback(
    (id) => {
      const node = projectRef.current.nodes.find((item) => item.id === id);
      if (!node) return;
      const next = commit((current) => ({
        ...disconnectNode(current, id),
        nodes: current.nodes.filter((item) => item.id !== id),
      }));
      if (next) {
        setSelectedId(null);
        notify(`已删除${node.label}，可撤销恢复。${next.simulation.loopSize?"请补齐断口后再运行循环线。":""}`);
      }
    },
    [commit, notify],
  );
  const duplicateNode = useCallback(
    (id) => {
      const node = projectRef.current.nodes.find((item) => item.id === id);
      if (!node) return;
      try {
        const duplicate = createNode(node.type, {
          label: `${node.label.slice(0, 110)} 副本`,
          params: node.params,
          position: {
            ...node.position,
            x: node.position.x + 0.6,
            z: node.position.z + Math.max(1.5, node.params.width + 0.5),
          },
          rotation: node.rotation,
        });
        if (
          commit((current) => ({
            ...current,
            nodes: [...current.nodes, duplicate],
          }))
        ) {
          selectNode(duplicate.id);
          notify("已复制设备。副本可单独移动和对接。", "success");
        }
      } catch (error) {
        notify(error.message, "error");
      }
    },
    [commit, notify, selectNode],
  );
  const addNode = useCallback(
    (type) => {
      try {
        const current = projectRef.current;
        const product = getProduct(type, catalog);
        const anchor =
          current.nodes.find((node) => node.id === selectedId) ||
          current.nodes.at(-1);
        const output =
          anchor &&
          portsFor(anchor).find(
            (port) =>
              port.kind === "output" &&
              !current.connections.some(
                (edge) =>
                  edge.from.nodeId === anchor.id &&
                  edge.from.portId === port.id,
              ),
          );
        const node = createNode(type, {
          params: product.defaults,
          ...(product.assetId ? { assetId: product.assetId } : {}),
          label: `${product.name} ${current.nodes.filter((item) => item.type === type).length + 1}`,
          position: anchor
            ? {
                x: anchor.position.x + 1,
                y: anchor.position.y,
                z: anchor.position.z + 2,
              }
            : { x: 0, y: 0, z: 0 },
          rotation: output?.direction ?? anchor?.rotation ?? 0,
        });
        if (output) {
          const input = portsFor(node).find((port) => port.id === "in");
          node.position = {
            x:
              node.position.x +
              output.position.x -
              input.position.x +
              Math.cos(output.direction) * 0.08,
            y: Math.max(
              0,
              node.position.y + output.position.y - input.position.y,
            ),
            z:
              node.position.z +
              output.position.z -
              input.position.z +
              Math.sin(output.direction) * 0.08,
          };
        }
        let next = { ...current, nodes: [...current.nodes, node] };
        let snapped = false;
        if (output) {
          const result = snapNode(next, node.id);
          next = result.project;
          snapped = result.snapped;
        }
        if (commit(next)) {
          navigate("planner");
          selectNode(node.id);
          setFitToken((value) => value + 1);
          notify(
            snapped
              ? `${product.name}已加入并完成接口对接。`
              : `${product.name}已加入方案。`,
            "success",
          );
        }
      } catch (error) {
        notify(error.message, "error");
      }
    },
    [catalog, selectedId, commit, notify, navigate, selectNode],
  );
  const snapSelected = useCallback(
    (id) => {
      try {
        const result = snapNode(projectRef.current, id);
        if (result.snapped) {
          commit(result.project);
          setFitToken((value) => value + 1);
        }
        notify(result.message, result.snapped ? "success" : "info");
      } catch (error) {
        notify(error.message, "error");
      }
    },
    [commit, notify],
  );
  const disconnectSelected = useCallback(
    (id) => {
      if (commit((current) => disconnectNode(current, id)))
        notify("本设备的接口连接已断开。");
    },
    [commit, notify],
  );
  const manualConnect = useCallback(
    (fromId, toId, fromPort, toPort) => {
      try {
        if (
          commit(
            connectNodes(projectRef.current, fromId, toId, fromPort, toPort),
          )
        )
          notify("设备接口已建立连接。", "success");
      } catch (error) {
        notify(error.message, "error");
      }
    },
    [commit, notify],
  );

  useEffect(() => {
    function shortcut(event) {
      if (
        modal ||
        confirmation ||
        conflict ||
        catalogImport ||
        viewQuote ||
        /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) ||
        event.target.isContentEditable
      )
        return;
      const control = event.ctrlKey || event.metaKey;
      if (control && event.key.toLowerCase() === "z") {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
      } else if (control && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      } else if (
        view === "planner" &&
        selectedId &&
        (event.key === "Delete" || event.key === "Backspace")
      ) {
        event.preventDefault();
        deleteNode(selectedId);
      } else if (
        view === "planner" &&
        selected &&
        event.key.toLowerCase() === "r" &&
        !control
      ) {
        event.preventDefault();
        updateNode(selectedId, { rotation: selected.rotation + Math.PI / 12 });
      } else if (event.key === "Escape") {
        setSelectedId(null);
        setMobileNav(false);
        setMoreMenu(false);
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [
    modal,
    confirmation,
    conflict,
    catalogImport,
    viewQuote,
    view,
    selectedId,
    selected,
    deleteNode,
    updateNode,
    undo,
    redo,
  ]);

  const openAccount = useCallback(async () => {
    if (session.authenticated) {
      setModal("account");
      return;
    }
    try {
      const next = await api.session();
      acceptSession(next);
      setModal("auth");
    } catch (error) {
      setServiceState("offline");
      notify(error.message, "error");
    }
  }, [session.authenticated, acceptSession, notify]);
  const refreshProjects = useCallback(async () => {
    if (!session.authenticated) return;
    setProjectsLoading(true);
    setProjectsError("");
    const results = await Promise.allSettled([api.projects(), api.quotes()]);
    if (results[0].status === "fulfilled")
      setProjects(results[0].value.projects);
    else setProjectsError(results[0].reason.message);
    if (results[1].status === "fulfilled")
      setFrozenQuotes(results[1].value.quotes);
    else if (results[0].status === "fulfilled")
      notify(`冻结报价列表未能读取：${results[1].reason.message}`, "error");
    if (
      results.some(
        (item) => item.status === "rejected" && item.reason.status === 401,
      )
    ) {
      acceptSession(INITIAL_SESSION);
      notify("会话已过期，请重新登录。");
    }
    setProjectsLoading(false);
  }, [session.authenticated, acceptSession, notify]);
  useEffect(() => {
    if (view === "projects" && session.authenticated) refreshProjects();
  }, [view, session.authenticated]);

  const exportProject = useCallback(() => {
    downloadFile(
      `${projectRef.current.name}.json`,
      JSON.stringify(projectRef.current, null, 2),
    );
    notify("项目文件已导出，可用于恢复或交接。", "success");
  }, [notify]);
  const loadIntoEditor = useCallback(
    (next, { saved = false } = {}) => {
      const validated = validateProject(next);
      loadSerial.current += 1;
      setProject(validated, { reset: true });
      setSelectedId(null);
      setServerSavedId(saved ? validated.id : null);
      serverVersion.current = saved ? validated.version : 0;
      setServerFingerprint(saved ? projectFingerprint(validated) : "");
      setFitToken((value) => value + 1);
      setFrozenQuote(null);
      navigate("planner");
    },
    [setProject, navigate],
  );
  const confirmReplace = useCallback(
    (action, title = "打开新的方案？") => {
      if (projectRef.current.nodes.length > 0 && dirty)
        setConfirmation({
          title,
          message:
            "当前本机草稿会被替换。需要保留时，请先导出项目文件；已保存的项目库版本不受影响。",
          action,
          confirmText: "继续打开",
          exportCurrent: true,
        });
      else action();
    },
    [dirty],
  );
  // A template URL initializes a new layout. Once a selection is made,
  // reload from the same isolated draft key instead of rebuilding the template.
  function keepSeriesLayout() {
    const url=new URL(window.location.href);
    const template=url.searchParams.get("template");
    if(!["starter","sorting","pallet","empty"].includes(template))return;
    url.searchParams.set("draftTemplate",template);
    url.searchParams.delete("template");
    url.searchParams.delete("add");
    url.searchParams.set("view","planner");
    window.history.replaceState(window.history.state,"",url);
  }
  function placeSeries(option) {
    const next=commit(current=>placeEquipment(current,option,catalog).project);
    if(!next)return;
    keepSeriesLayout();
    setModal(null);
    navigate("planner");
    selectNode(next.nodes.at(-1).id);
    setFitToken(value=>value+1);
    notify(option.anchorId?"已对齐接口并连接，可继续添加下一段。":"已独立放置，可选择出口继续接驳。","success");
  }
  function loadLine(key) {
    setModal(null);
    confirmReplace(()=>{
      try { loadIntoEditor(createLine(key)); keepSeriesLayout(); }
      catch(error) { notify(error.message,"error"); }
    },"打开整线方案？");
  }
  const newProject = useCallback(
    (template) => {
      setModal(null);
      confirmReplace(() => {
        loadIntoEditor(createProject(template));
        notify("新方案已建立，可继续添加和调整设备。", "success");
      }, "基于模板创建新方案？");
    },
    [confirmReplace, loadIntoEditor, notify],
  );
  const importProject = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const value = validateProject(await readJsonFile(file));
      confirmReplace(() => {
        loadIntoEditor(value);
        notify("项目已导入并通过格式检查。", "success");
      }, "导入项目并替换当前草稿？");
    } catch (error) {
      notify(`导入失败：${error.message}`, "error");
    }
  };
  const saveServerProject = useCallback(
    async (asCopy = false) => {
      if (savingRef.current) {
        notify("项目正在保存，请稍后再试。");
        return;
      }
      if (!session.authenticated) {
        notify("登录后可保存到项目库，本机草稿已保留。");
        await openAccount();
        return;
      }
      savingRef.current = true;
      setSaving(true);
      let snapshotToSave = cloneProject(projectRef.current);
      if (asCopy) {
        const blank = createProject("empty");
        snapshotToSave = {
          ...snapshotToSave,
          id: blank.id,
          name: `${snapshotToSave.name.slice(0, 145)} 副本`,
          createdAt: blank.createdAt,
          updatedAt: blank.updatedAt,
          version: 0,
        };
      }
      const startingId = projectRef.current.id;
      const startingFingerprint = projectFingerprint(projectRef.current);
      const expectedVersion = serverVersion.current;
      try {
        const response =
          !asCopy && serverSavedId === snapshotToSave.id
            ? await api.updateProject(snapshotToSave, expectedVersion)
            : await api.createProject(snapshotToSave);
        const saved = validateProject(response.project);
        const stillSameDraft =
          projectRef.current.id === startingId &&
          projectFingerprint(projectRef.current) === startingFingerprint;
        if (asCopy && stillSameDraft) setProject(saved, { reset: true });
        else if (!asCopy && projectRef.current.id === saved.id) {
          const latest = projectRef.current;
          setProject(
            {
              ...latest,
              version: saved.version,
              updatedAt:
                latest.updatedAt < saved.updatedAt
                  ? saved.updatedAt
                  : latest.updatedAt,
            },
            { record: false },
          );
        }
        if (
          (!asCopy && projectRef.current.id === saved.id) ||
          (asCopy && stillSameDraft)
        ) {
          setServerSavedId(saved.id);
          serverVersion.current = saved.version;
          setServerFingerprint(projectFingerprint(saved));
        }
        setConflict(null);
        notify(
          asCopy && !stillSameDraft
            ? `副本“${saved.name}”已保存。当前草稿的新修改继续保留。`
            : `已保存“${saved.name}”，项目版本 v${saved.version}。`,
          "success",
        );
        if (view === "projects") refreshProjects();
      } catch (error) {
        if (error.status === 409)
          setConflict({ message: error.message, projectId: snapshotToSave.id });
        else {
          notify(error.message, "error");
          if (error.status === 401) acceptSession(INITIAL_SESSION);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [
      session.authenticated,
      serverSavedId,
      view,
      openAccount,
      notify,
      setProject,
      refreshProjects,
      acceptSession,
    ],
  );
  const loadServerProject = useCallback(
    (id) => {
      confirmReplace(async () => {
        const serial = ++loadSerial.current;
        const before = projectFingerprint(projectRef.current);
        try {
          const response = await api.project(id);
          if (serial !== loadSerial.current) return;
          const apply = () => {
            loadIntoEditor(response.project, { saved: true });
            setConflict(null);
            notify("已打开项目库中的方案。", "success");
          };
          if (projectFingerprint(projectRef.current) !== before)
            setConfirmation({
              title: "替换读取期间的新修改？",
              message:
                "服务器项目已读取，但当前草稿又产生了新修改。请先导出需要保留的内容，再决定是否替换。",
              action: apply,
              confirmText: "打开服务器项目",
              exportCurrent: true,
            });
          else apply();
        } catch (error) {
          if (serial === loadSerial.current) notify(error.message, "error");
        }
      }, "打开项目库中的方案？");
    },
    [confirmReplace, loadIntoEditor, notify],
  );
  const deleteServerProject = useCallback(
    (item) => {
      setConfirmation({
        title: `删除“${item.name}”？`,
        message: "此操作删除项目库中的方案。当前本机草稿和已冻结报价会保留。",
        confirmText: "删除项目",
        dangerous: true,
        action: async () => {
          try {
            await api.deleteProject(item.id, item.version);
            if (serverSavedId === item.id) {
              setServerSavedId(null);
              setServerFingerprint("");
              serverVersion.current = 0;
            }
            notify("项目已从项目库中删除。", "success");
            refreshProjects();
          } catch (error) {
            notify(
              error.status === 409
                ? "项目已被更新，请刷新列表后再决定是否删除。"
                : error.message,
              "error",
            );
          }
        },
      });
    },
    [serverSavedId, notify, refreshProjects],
  );
  const freezeQuote = async () => {
    if (!session.authenticated) {
      notify("请先登录，以保存可追溯的报价快照。");
      await openAccount();
      return;
    }
    setFreezing(true);
    try {
      const response = await api.freezeQuote(projectRef.current);
      setFrozenQuote(response.quote);
      setViewQuote(response.quote);
      notify("报价快照已冻结，后续修改不会改写此版本。", "success");
      if (response.quote.catalogVersion !== catalog.version) {
        const fresh = await api.catalog();
        setCatalog(validateCatalog(fresh.catalog));
        notify("服务端目录已更新，本次冻结报价使用了最新目录。");
      }
    } catch (error) {
      notify(error.message, "error");
      if (error.status === 401) acceptSession(INITIAL_SESSION);
    } finally {
      setFreezing(false);
    }
  };
  const openFrozenQuote = async (id) => {
    try {
      const response = await api.quote(id);
      setViewQuote(response.quote);
    } catch (error) {
      notify(error.message, "error");
    }
  };

  const playSimulation = () => {
    try {
      if (errors.length) {
        notify(errors[0].message, "error");
        return;
      }
      if (!simulation.current || snapshot?.finished) {
        simulation.current = createSimulation(projectRef.current, { catalog });
        setSnapshot(simulation.current.snapshot());
        setBlockedIds([]);
        setSamples([]);
      }
      setRunning(true);
    } catch (error) {
      notify(error.message, "error");
    }
  };
  const resetSimulation = () => {
    setRunning(false);
    setBlockedIds([]);
    setSamples([]);
    try {
      if (!errors.length && project.nodes.length) {
        simulation.current = createSimulation(projectRef.current, { catalog });
        setSnapshot(simulation.current.snapshot());
      } else {
        simulation.current = null;
        setSnapshot(null);
      }
    } catch (error) {
      simulation.current = null;
      setSnapshot(null);
      notify(error.message, "error");
    }
  };
  const finishSimulation = () => {
    setRunning(false);
    setComputing(true);
    setTimeout(() => {
      try {
        const result = runSimulation(projectRef.current, { catalog });
        simulation.current = null;
        setSnapshot(result);
        setBlockedIds([]);
        setSamples([]);
        notify(
          `工况计算完成，${result.metrics.laps!=null?"回圈 "+result.metrics.laps+" 箱次":"完成 "+result.metrics.completed+" 件"}，入口等待 ${result.metrics.waiting} 件。`,
          "success",
        );
      } catch (error) {
        notify(error.message, "error");
      } finally {
        setComputing(false);
      }
    }, 30);
  };
  const toggleBlocked = (id) => {
    if (!simulation.current || !id) return;
    const blocked = !blockedIds.includes(id);
    simulation.current.setBlocked(id, blocked);
    setBlockedIds((ids) =>
      blocked ? [...ids, id] : ids.filter((item) => item !== id),
    );
    setSnapshot(simulation.current.snapshot());
    notify(blocked ? "已模拟设备停机，可观察上游排队。" : "设备已恢复运行。");
  };

  const openAssets = async () => {
    setModal("assets");
    setAssetError("");
    if (assets !== null) return;
    try {
      const response = await fetch(
        `${import.meta.env.BASE_URL}simready/index.json`,
      );
      if (!response.ok) throw new Error();
      const data = await response.json();
      const list = Array.isArray(data)
        ? data
        : data.assets || data.models || data.items || [];
      setAssets(
        Array.isArray(list)
          ? list
          : Object.entries(list).map(([id, value]) => ({ id, ...value })),
      );
    } catch {
      setAssets([]);
      setAssetError(
        "当前运行环境尚未准备可选模型。标准参数化设备可正常用于设计与仿真。",
      );
    }
  };
  const importCatalog = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = validateCatalog(await readJsonFile(file));
      setCatalogImport(next);
    } catch (error) {
      notify(`目录导入失败：${error.message}`, "error");
    }
  };
  const saveImportedCatalog = async () => {
    setCatalogSaving(true);
    try {
      const response = await api.saveCatalog(catalogImport, catalog.version);
      setCatalog(validateCatalog(response.catalog));
      setCatalogImport(null);
      notify("目录已更新，清单预算已按新目录重新计算。", "success");
    } catch (error) {
      notify(
        error.status === 409
          ? "目录已被其他用户更新，请重新读取当前目录后再上传。"
          : error.message,
        "error",
      );
      if (error.status === 409) {
        try {
          const response = await api.catalog();
          setCatalog(validateCatalog(response.catalog));
        } catch {}
      }
    } finally {
      setCatalogSaving(false);
    }
  };

  const scene = (editable) => (
    <SceneView
      project={project}
      selectedId={selectedId}
      onSelect={selectNode}
      onNodeTransform={(id, transform) => updateNode(id, transform)}
      viewMode={viewMode}
      fitToken={fitToken}
      simulation={editable ? null : snapshot}
      motionFrame={!editable&&running?motionFrame:null}
      economy={economy}
      onEconomy={setEconomy}
      onSoftware={setSoftware}
      editable={editable}
      showConnections={showConnections}
      showLabels={editable ? showLabels : false}
      liftSection={liftSection}
      onLiftSection={setLiftSection}
      onToggleReceiver={editable ? undefined : toggleBlocked}
      onLiftView={()=>setViewMode("3d")}
      sceneTheme={sceneTheme}
      cameraPreset={cameraPreset}
    />
  );
  return (
    <div className={`app-shell view-${view}`}>
      <input
        type="file"
        accept="application/json,.json"
        ref={projectInputRef}
        onChange={importProject}
        className="visually-hidden"
        data-testid="project-import-input"
        tabIndex={-1}
        aria-label="导入项目 JSON 文件"
      />
      <input
        type="file"
        accept="application/json,.json"
        ref={catalogInputRef}
        onChange={importCatalog}
        className="visually-hidden"
        data-testid="catalog-import-input"
        tabIndex={-1}
        aria-label="导入目录 JSON 文件"
      />
      {mobileNav && (
        <button
          className="nav-backdrop"
          aria-label="关闭导航"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside className={`main-nav ${mobileNav ? "nav-open" : ""}`}>
        <a
          href="#planner"
          className="brand"
          onClick={(event) => {
            event.preventDefault();
            navigate("planner");
          }}
          aria-label="LISEN 输送系统设计台首页"
        >
          <img
            src="/lisen-logo.svg"
            alt="力生智能 LISEN"
            className="brand-logo-svg"
          />
          <small className="brand-studio-sub">输送系统设计台 · STUDIO</small>
        </a>
        <div className="nav-workspace">
          <span className="workspace-avatar">设</span>
          <div>
            <strong>方案工作空间</strong>
            <small>Design workspace</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <div className="nav-label">工作台</div>
        <nav aria-label="主导航">
          {NAVIGATION.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? "active" : ""}`}
              onClick={() => navigate(item.id)}
              aria-current={view === item.id ? "page" : undefined}
              data-testid={`nav-${item.id}`}
            >
              <item.icon size={19} strokeWidth={1.6} />
              <span>{item.name}</span>
              {view === item.id && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="nav-project-summary">
          <span>CURRENT PROJECT</span>
          <strong>{project.name}</strong>
          <div>
            <Badge>{project.nodes.length} 台设备</Badge>
            <small>{project.connections.length} 组连接</small>
          </div>
          <button onClick={() => setModal("project-settings")}>
            <Settings2 size={14} />
            项目信息
            <ChevronRight size={13} />
          </button>
        </div>
        <div className="nav-bottom">
          <a
            className="nav-item nav-hub-link"
            href={`${productHubBase}/conveying.html`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={17} />
            <span>输送产品专区</span>
          </a>
          <button className="nav-item" onClick={() => setModal("help")}>
            <CircleHelp size={18} />
            <span>使用指南</span>
            <span className="shortcut-key">?</span>
          </button>
          <button
            className="user-button"
            onClick={openAccount}
            data-testid="account-button"
          >
            <span
              className={`user-avatar ${session.authenticated ? "signed-in" : ""}`}
            >
              <User size={19} />
            </span>
            <span>
              <strong>
                {session.authenticated
                  ? session.user.name
                  : session.setupRequired
                    ? "设置管理员"
                    : "登录项目库"}
              </strong>
              <small>
                {session.authenticated
                  ? session.user.role === "admin"
                    ? "工作台管理员"
                    : "工作台成员"
                  : serviceState === "offline"
                    ? "服务暂未连接"
                    : "本机设计可直接使用"}
              </small>
            </span>
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>
      <main className="main-content">
        <header className="app-header">
          <div className="header-breadcrumb">
            <IconButton
              icon={Menu}
              label="打开导航菜单"
              className="mobile-menu"
              onClick={() => setMobileNav(true)}
            />
            <span className="breadcrumb-home">工作台</span>
            <ChevronRight size={13} />
            <strong>{nav.name}</strong>
            <span className="header-divider" />
            <button
              className="header-project-name"
              onClick={() => setModal("project-settings")}
              title="编辑项目信息"
            >
              {project.name}
              <ChevronDown size={13} />
            </button>
          </div>
          <div className="header-actions">
            <span
              className={`save-state ${draftError ? "save-error" : ""}`}
              title={
                draftError
                  ? "请导出项目文件备份"
                  : draftSavedAt
                    ? `本机草稿保存于 ${formatDate(draftSavedAt)}`
                    : "正在保存草稿"
              }
            >
              {draftError ? (
                <AlertCircle size={14} />
              ) : serverSavedId === project.id && !dirty ? (
                <Cloud size={14} />
              ) : (
                <CheckCircle2 size={14} />
              )}
              {draftError
                ? "草稿未保存"
                : serverSavedId === project.id && !dirty
                  ? `已保存 v${serverVersion.current}`
                  : "本机草稿"}
            </span>
            <button
              className="button compact save-project-button"
              onClick={() => saveServerProject()}
              disabled={saving}
              data-testid="save-project"
            >
              <Cloud size={15} />
              {saving ? "保存中…" : "保存项目"}
            </button>
            <div className="more-menu-wrap">
              <IconButton
                icon={MoreHorizontal}
                label="更多项目操作"
                onClick={() => setMoreMenu((value) => !value)}
                aria-expanded={moreMenu}
              />
              {moreMenu && (
                <>
                  <button
                    className="menu-dismiss"
                    aria-label="关闭操作菜单"
                    onClick={() => setMoreMenu(false)}
                  />
                  <div className="dropdown-menu">
                    <button
                      onClick={() => {
                        setMoreMenu(false);
                        setModal("templates");
                      }}
                    >
                      <Plus size={15} />
                      新建方案
                    </button>
                    <button
                      onClick={() => {
                        setMoreMenu(false);
                        projectInputRef.current?.click();
                      }}
                    >
                      <Upload size={15} />
                      导入项目 JSON
                    </button>
                    <button
                      onClick={() => {
                        setMoreMenu(false);
                        exportProject();
                      }}
                      data-testid="header-export-project"
                    >
                      <Download size={15} />
                      导出项目 JSON
                    </button>
                    <button
                      onClick={() => {
                        setMoreMenu(false);
                        saveServerProject(true);
                      }}
                    >
                      <Copy size={15} />
                      另存到项目库
                    </button>
                    <button
                      onClick={() => {
                        setMoreMenu(false);
                        setModal("project-settings");
                      }}
                    >
                      <Settings2 size={15} />
                      项目信息
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        {view === "planner" && (
          <div
            className={`planner-page ${showLibrary ? "library-visible" : "library-hidden"} ${showInspector ? "inspector-visible" : "inspector-hidden"}`}
            data-testid="planner-page"
          >
            <header className="planner-heading">
              <div>
                <div className="eyebrow">LAYOUT DESIGN</div>
                <h1>
                  构建你的输送方案<span>从模块到产线</span>
                </h1>
              </div>
              <div>
                <button
                  className="button"
                  onClick={() => setModal("templates")}
                  data-testid="open-templates"
                >
                  <Plus size={16} />
                  选择模板
                </button>
                <button
                  className="button primary"
                  onClick={() => navigate("simulation")}
                  data-testid="open-simulation"
                >
                  <Play size={15} fill="currentColor" />
                  运行仿真
                  <ArrowRight size={15} />
                </button>
              </div>
            </header>
            <div className="planner-workspace">
              {showLibrary && (
                <EquipmentLibrary
                  catalog={catalog}
                  project={project}
                  selectedId={selectedId}
                  onSelect={selectNode}
                  onSeries={openSeries}
                  onAdd={addNode}
                  onClose={() => setShowLibrary(false)}
                />
              )}
              <section className="design-center">
                <div className="scene-toolbar">
                  <div className="toolbar-actions">
                    <IconButton
                      icon={showLibrary ? PanelLeftClose : PanelLeftOpen}
                      label={showLibrary ? "收起设备库" : "展开设备库"}
                      onClick={() => {
                        setShowLibrary((value) => !value);
                        if (window.innerWidth < 1100) setShowInspector(false);
                      }}
                    />
                    <span className="toolbar-divider" />
                    <IconButton
                      icon={Undo2}
                      label="撤销（Ctrl / ⌘ Z）"
                      onClick={undo}
                      disabled={!canUndo}
                      data-testid="undo"
                    />
                    <IconButton
                      icon={Redo2}
                      label="重做（Ctrl / ⌘ Shift Z）"
                      onClick={redo}
                      disabled={!canRedo}
                      data-testid="redo"
                    />
                    <button className="button compact danger-quiet" data-testid="delete-selected"
                      title="只删除选中的设备和相连接口（Delete）" disabled={!selected}
                      onClick={()=>selected&&deleteNode(selected.id)}>
                      <Trash2 size={14}/>删除选中段
                    </button>
                    <span className="toolbar-divider" />
                    <IconButton
                      icon={RotateCw}
                      label="顺时针旋转 90°"
                      onClick={() =>
                        selected &&
                        updateNode(selected.id, {
                          rotation: selected.rotation + Math.PI / 2,
                        })
                      }
                      disabled={!selected}
                      data-testid="rotate-node"
                    />
                    <IconButton
                      icon={Magnet}
                      label="吸附最近接口"
                      onClick={() => selected && snapSelected(selected.id)}
                      disabled={!selected}
                      data-testid="toolbar-snap"
                    />
                    <IconButton
                      icon={Link2}
                      label={showConnections ? "隐藏连接线" : "显示连接线"}
                      onClick={() => setShowConnections((value) => !value)}
                      aria-pressed={showConnections}
                      className={showConnections ? "active" : ""}
                    />
                    <IconButton
                      icon={Tag}
                      label={showLabels ? "隐藏设备标签" : "显示设备标签"}
                      onClick={() => setShowLabels((value) => !value)}
                      aria-pressed={showLabels}
                      className={showLabels ? "active" : ""}
                      data-testid="toggle-labels"
                    />
                    <IconButton
                      icon={sceneTheme === "blueprint" ? Sun : Moon}
                      label={
                        sceneTheme === "blueprint"
                          ? "切换明亮展厅背景"
                          : "切换蓝图深景背景"
                      }
                      onClick={() =>
                        setSceneTheme((value) =>
                          value === "blueprint" ? "light" : "blueprint",
                        )
                      }
                      aria-pressed={sceneTheme === "blueprint"}
                      className={sceneTheme === "blueprint" ? "active" : ""}
                      data-testid="toggle-scene-theme"
                    />
                  </div>
                  <div className="toolbar-actions">
                    <div className="segmented">
                      <button
                        className={viewMode === "3d" ? "active" : ""}
                        onClick={() => {
                          setCameraPreset(null);
                          setViewMode("3d");
                        }}
                        data-testid="view-3d"
                      >
                        三维
                      </button>
                      <button
                        className={viewMode === "2d" ? "active" : ""}
                        onClick={() => {
                          setCameraPreset(null);
                          setViewMode("2d");
                        }}
                        data-testid="view-2d"
                      >
                        俯视
                      </button>
                    </div>
                    <IconButton
                      icon={Maximize2}
                      label="适应整个方案"
                      onClick={() => {
                        setCameraPreset(null);
                        setFitToken((value) => value + 1);
                      }}
                      data-testid="fit-scene"
                    />
                    <IconButton
                      icon={showInspector ? PanelRightClose : PanelRightOpen}
                      label={showInspector ? "收起属性面板" : "展开属性面板"}
                      onClick={() => {
                        setShowInspector((value) => !value);
                        if (window.innerWidth < 1100) setShowLibrary(false);
                      }}
                    />
                  </div>
                </div>
                <div className="scene-viewport planner-viewport">
                  {scene(true)}
                  <div className="scene-corner-label">
                    <i />
                    {viewMode === "3d" ? "三维设计视图" : "平面布置视图"}
                    <span>单位 m</span>
                  </div>
                  {project.nodes.length === 0 && (
                    <div className="scene-empty">
                      <div>
                        <Box size={27} strokeWidth={1.4} />
                      </div>
                      <h3>你的第一段输送，从这里开始</h3>
                      <p>在左侧选择设备，或使用一个工艺模板。</p>
                      <button
                        className="button"
                        onClick={() => setModal("templates")}
                      >
                        选择起始模板
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                  <div className="scene-guide">
                    <span>
                      <i className="port-in" />
                      入口
                    </span>
                    <span>
                      <i className="port-out" />
                      出口
                    </span>
                    <span className="scene-guide-tip">拖动设备调整位置</span>
                  </div>
                </div>
                <div className="scene-status">
                  <span>
                    <Box size={13} />
                    {project.nodes.length} 台设备
                    <span className="status-separator">/</span>
                    <Link2 size={13} />
                    {project.connections.length} 组连接
                  </span>
                  <button
                    className={`check-status ${errors.length ? "has-error" : warnings.length ? "has-warning" : "is-clear"}`}
                    onClick={() => setShowIssues((value) => !value)}
                    data-testid="engineering-check"
                  >
                    {errors.length ? (
                      <AlertCircle size={14} />
                    ) : (
                      <ShieldCheck size={14} />
                    )}
                    {errors.length
                      ? `${errors.length} 项需要修正`
                      : warnings.length
                        ? `${warnings.length} 项检查建议`
                        : "工程检查通过"}
                    <ChevronDown size={13} />
                  </button>
                </div>
                {showIssues && (
                  <IssuesPanel
                    issues={issues}
                    onLocate={(id) => {
                      if (id) {
                        selectNode(id);
                        setFitToken((value) => value + 1);
                      }
                    }}
                    onClose={() => setShowIssues(false)}
                  />
                )}
              </section>
              {showInspector && (
                <NodeInspector
                  project={project}
                  node={selected}
                  catalog={catalog}
                  onUpdate={updateNode}
                  onResizeLine={(id,width)=>commit(current=>resizeLineWidth(current,id,width,catalog))}
                  onDelete={deleteNode}
                  onDuplicate={duplicateNode}
                  onSnap={snapSelected}
                  onDisconnect={disconnectSelected}
                  onConnect={manualConnect}
                  onSelect={selectNode}
                  onClose={() => setShowInspector(false)}
                />
              )}
            </div>
          </div>
        )}
        {view === "catalog" && (
          <CatalogView
            onSeries={openSeries}
            catalog={catalog}
            onAdd={addNode}
            onOpenAssets={openAssets}
            onImportCatalog={() => catalogInputRef.current?.click()}
            onExportCatalog={() =>
              downloadFile(
                `产品目录-${catalog.version}.json`,
                JSON.stringify(catalog, null, 2),
              )
            }
            admin={session.user?.role === "admin"}
            productHubBase={productHubBase}
          />
        )}
        {view === "simulation" && (
          <SimulationView
            project={project}
            snapshot={snapshot}
            running={running}
            speed={speed}
            setSpeed={setSpeed}
            onPlay={playSimulation}
            onPause={pauseSimulation}
            onReset={resetSimulation}
            onFinish={finishSimulation}
            computing={computing}
            blockedIds={blockedIds}
            onToggleBlocked={toggleBlocked}
            onUpdateSettings={(patch) =>
              commit((current) => ({
                ...current,
                simulation: { ...current.simulation, ...patch },
              }))
            }
            selectedId={selectedId}
            onSelect={selectNode}
            scene={scene(false)}
            motionFrame={motionFrame}
            software={software}
            onFit={() => setFitToken((value) => value + 1)}
            viewMode={viewMode}
            onViewMode={setViewMode}
            issues={issues}
            onPlan={() => {
              navigate("planner");
              setShowIssues(true);
            }}
            samples={samples}
          />
        )}
        {view === "quote" && (
          <QuoteView
            project={project}
            quote={quote}
            catalog={catalog}
            onUpdateProject={(patch) =>
              commit((current) => ({ ...current, ...patch }))
            }
            onUpdateQuote={(patch) =>
              commit((current) => ({
                ...current,
                quote: { ...current.quote, ...patch },
              }))
            }
            onCsv={() =>
              downloadFile(
                `${project.name}-设备清单.csv`,
                quoteToCsv(quote),
                "text/csv;charset=utf-8",
              )
            }
            onJson={() =>
              downloadFile(
                `${project.name}-报价.json`,
                JSON.stringify(quote, null, 2),
              )
            }
            onCpq={() =>
              downloadFile(
                `${project.name}-CPQ交换.json`,
                JSON.stringify(projectToCpqRequest(project, quote), null, 2),
              )
            }
            onFreeze={freezeQuote}
            freezing={freezing}
            onPlan={() => navigate("planner")}
            frozen={frozenQuote}
          />
        )}
        {view === "projects" && (
          <ProjectsView
            project={project}
            session={session}
            projects={projects}
            quotes={frozenQuotes}
            loading={projectsLoading}
            loadError={projectsError}
            onRefresh={refreshProjects}
            onLogin={openAccount}
            onCreate={newProject}
            onLoad={loadServerProject}
            onDelete={deleteServerProject}
            onSave={() => saveServerProject()}
            onExport={exportProject}
            onImport={() => projectInputRef.current?.click()}
            onOpenQuote={openFrozenQuote}
            draftSavedAt={draftSavedAt}
            serverSavedId={serverSavedId}
            saving={saving}
          />
        )}
      </main>
      <Notices
        notices={modal==="series"?notices.filter(n=>n.tone==="error"):notices}
        onDismiss={(id) =>
          setNotices((items) => items.filter((item) => item.id !== id))
        }
      />
      {modal === "auth" && (
        <AuthDialog
          setup={session.setupRequired}
          onClose={() => setModal(null)}
          onSuccess={(next) => {
            acceptSession(next);
            setModal(null);
            notify(`已登录，欢迎 ${next.user.name}。`, "success");
          }}
        />
      )}
      {modal === "account" && (
        <Modal
          title="账户与工作空间"
          subtitle="项目与报价保存在当前工作台服务中。"
          onClose={() => setModal(null)}
        >
          <div className="account-card">
            <span className="user-avatar signed-in">
              <User size={27} />
            </span>
            <div>
              <h3>{session.user?.name}</h3>
              <Badge tone="blue">
                {session.user?.role === "admin" ? "管理员" : "成员"}
              </Badge>
            </div>
          </div>
          <dl className="compact-details account-details">
            <div>
              <dt>项目服务</dt>
              <dd>已连接</dd>
            </div>
            <div>
              <dt>当前目录</dt>
              <dd>{catalog.version}</dd>
            </div>
            <div>
              <dt>目录状态</dt>
              <dd>{catalog.status === "demo" ? "样例目录" : "已核准"}</dd>
            </div>
          </dl>
          {session.user?.role === "admin" && (
            <button
              className="button full"
              onClick={() => {
                setModal(null);
                catalogInputRef.current?.click();
              }}
            >
              <Upload size={16} />
              导入更新后的目录
            </button>
          )}
          <button
            className="button full danger-quiet account-logout"
            onClick={async () => {
              try {
                await api.logout();
                acceptSession({ ...INITIAL_SESSION, setupRequired: false });
                setModal(null);
                setProjects([]);
                setFrozenQuotes([]);
                notify("已退出账户，本机草稿继续保留。");
              } catch (error) {
                notify(error.message, "error");
              }
            }}
            data-testid="account-logout"
          >
            <LogOut size={16} />
            退出账户
          </button>
        </Modal>
      )}
      {modal === "series" && (
        <SeriesPicker project={project} catalog={catalog} selectedId={selectedId}
          initial={seriesChoice} onClose={()=>setModal(null)} onPlace={placeSeries} onLine={loadLine}/>
      )}
      {modal === "templates" && (
        <Modal
          title="选择一个起点"
          subtitle="按你的工艺场景创建可编辑的方案。"
          wide
          onClose={() => setModal(null)}
        >
          <button className="button" onClick={()=>openSeries("studio.lrca")}>按机型选设备或搭整线</button>
          <TemplateCards onCreate={newProject} />
        </Modal>
      )}
      {modal === "project-settings" && (
        <Modal
          title="项目信息"
          subtitle="修改会自动保存到本机草稿。"
          onClose={() => setModal(null)}
          footer={
            <button className="button primary" onClick={() => setModal(null)}>
              <Check size={16} />
              完成
            </button>
          }
        >
          <TextField
            required
            label="项目名称"
            value={project.name}
            maxLength={160}
            onChange={(name) => commit((current) => ({ ...current, name }))}
            testId="project-name"
          />
          <TextField
            label="客户 / 单位"
            value={project.customer}
            maxLength={160}
            onChange={(customer) =>
              commit((current) => ({ ...current, customer }))
            }
          />
          <TextField
            label="项目说明"
            value={project.description}
            multiline
            maxLength={5000}
            onChange={(description) =>
              commit((current) => ({ ...current, description }))
            }
          />
          <div className="modal-section-heading">
            <h3>场地范围</h3>
            <span>以原点为中心的矩形区域</span>
          </div>
          <div className="field-grid">
            <NumberField
              label="场地宽度 X"
              value={project.floor.width}
              min={5}
              max={500}
              suffix="m"
              onChange={(width) =>
                commit((current) => ({
                  ...current,
                  floor: { ...current.floor, width },
                }))
              }
            />
            <NumberField
              label="场地深度 Z"
              value={project.floor.depth}
              min={5}
              max={500}
              suffix="m"
              onChange={(depth) =>
                commit((current) => ({
                  ...current,
                  floor: { ...current.floor, depth },
                }))
              }
            />
          </div>
        </Modal>
      )}
      {modal === "assets" && (
        <Modal
          title="三维资产库"
          subtitle="已准备的模型可供后续方案选型与资产适配使用。"
          wide
          onClose={() => setModal(null)}
        >
          {assets === null ? (
            <EmptyState icon={Layers3} title="正在读取资产库…" />
          ) : assets.length ? (
            <>
              <div className="asset-library-heading">
                <Badge tone="blue">{assets.length} 项已准备</Badge>
                <p>
                  当前输送设备使用统一参数化模型。资产模型的结构尺寸与接口需经适配后才能替换。
                </p>
              </div>
              <div className="asset-list">
                {assets.map((item, index) => (
                  <div key={item.id || index}>
                    <div className="asset-icon">
                      <Layers3 size={21} />
                    </div>
                    <div>
                      <strong>
                        {item.name ||
                          item.label ||
                          item.id ||
                          `资产 ${index + 1}`}
                      </strong>
                      <small>
                        {item.category || item.type || "三维模型"}
                        {item.license ? ` · ${item.license}` : ""}
                      </small>
                    </div>
                    <Badge tone="green">可用</Badge>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState icon={Layers3} title="可选模型尚未准备">
              {assetError || "当前没有已准备的外观资产。参数化设备可正常使用。"}
            </EmptyState>
          )}
        </Modal>
      )}
      {modal === "help" && (
        <Modal
          title="设计台使用指南"
          subtitle="从选型到交接，按这五步完成一个方案。"
          wide
          onClose={() => setModal(null)}
        >
          <div className="help-steps">
            {[
              {
                title: "选择模板或设备",
                text: "在“我的项目”选择工艺模板，或从产品目录添加设备。新设备会优先对接选中设备的空闲出口。",
              },
              {
                title: "布置并检查接口",
                text: "拖动设备调整位置，右侧修改参数。移动或改变尺寸会断开旧连接，使用“吸附最近接口”重新对接。点击底部工程检查可定位问题。",
              },
              {
                title: "设置工况并运行",
                text: "填写到达率、货物和时长。开始后可暂停、调整倍速、模拟设备停机。完整工况计算会从零重新运行当前参数。",
              },
              {
                title: "核对清单与费用",
                text: "BOM 随方案更新。样例价、待核价与已核准目录分别标识。设置税率、折扣、运输和安装费用，再导出或冻结报价。",
              },
              {
                title: "保存并交接",
                text: "浏览器自动保存一个当前草稿。用 JSON 备份和转移方案。登录后保存到项目库；版本冲突时可另存副本或加载最新版本。",
              },
            ].map((step, i) => (
              <div key={step.title}>
                <span>{i + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="help-shortcuts">
            <span>
              <kbd>R</kbd> 旋转 15°
            </span>
            <span>
              <kbd>Delete</kbd> 删除设备
            </span>
            <span>
              <kbd>Ctrl/⌘ Z</kbd> 撤销
            </span>
            <span>
              <kbd>Shift + Ctrl/⌘ Z</kbd> 重做
            </span>
          </div>
          <p className="field-help">
            报价和工况中的假设用于方案比较。机械安全、实际产能与商业价格需按业务流程核准。
          </p>
        </Modal>
      )}
      {confirmation && (
        <Modal
          title={confirmation.title}
          onClose={() => setConfirmation(null)}
          footer={
            <>
              {confirmation.exportCurrent && (
                <button className="button" onClick={exportProject}>
                  <Download size={15} />
                  先导出当前草稿
                </button>
              )}
              <button className="button" onClick={() => setConfirmation(null)}>
                取消
              </button>
              <button
                className={`button ${confirmation.dangerous ? "danger" : "primary"}`}
                onClick={() => {
                  const action = confirmation.action;
                  setConfirmation(null);
                  action();
                }}
                data-testid="confirm-action"
              >
                {confirmation.confirmText}
              </button>
            </>
          }
        >
          <p className="confirmation-message">{confirmation.message}</p>
        </Modal>
      )}
      {conflict && (
        <Modal
          title="项目版本发生冲突"
          subtitle="当前修改仍保存在本机草稿中。"
          onClose={() => setConflict(null)}
          footer={
            <>
              <button className="button" onClick={() => setConflict(null)}>
                保留当前草稿
              </button>
              <button
                className="button"
                onClick={() => {
                  const id = conflict.projectId;
                  setConflict(null);
                  loadServerProject(id);
                }}
              >
                加载服务器版本
              </button>
              <button
                className="button primary"
                disabled={saving}
                onClick={() => saveServerProject(true)}
                data-testid="save-conflict-copy"
              >
                <Copy size={15} />
                另存为新项目
              </button>
            </>
          }
        >
          <div className="inline-alert warning">
            <AlertCircle size={20} />
            <p>
              {conflict.message}
              。为避免覆盖他人的修改，请另存副本，或导出当前草稿后读取最新版本。
            </p>
          </div>
          <button className="text-button" onClick={exportProject}>
            <Download size={15} />
            导出当前草稿
          </button>
        </Modal>
      )}
      {catalogImport && (
        <Modal
          title="确认更新产品目录"
          subtitle="新目录会影响后续选型检查与报价，已冻结报价不变。"
          onClose={() => !catalogSaving && setCatalogImport(null)}
          footer={
            <>
              <button
                className="button"
                disabled={catalogSaving}
                onClick={() => setCatalogImport(null)}
              >
                取消
              </button>
              <button
                className="button primary"
                disabled={catalogSaving}
                onClick={saveImportedCatalog}
                data-testid="confirm-catalog-import"
              >
                {catalogSaving ? <Busy>正在更新</Busy> : "更新目录"}
              </button>
            </>
          }
        >
          <dl className="compact-details">
            <div>
              <dt>当前版本</dt>
              <dd>{catalog.version}</dd>
            </div>
            <div>
              <dt>导入版本</dt>
              <dd>{catalogImport.version}</dd>
            </div>
            <div>
              <dt>产品数量</dt>
              <dd>{catalogImport.products.length} 类</dd>
            </div>
            <div>
              <dt>目录状态</dt>
              <dd>
                <Badge
                  tone={catalogImport.status === "demo" ? "amber" : "green"}
                >
                  {catalogImport.status === "demo" ? "样例目录" : "已核准目录"}
                </Badge>
              </dd>
            </div>
            {catalogImport.approvedBy && (
              <div>
                <dt>核准人</dt>
                <dd>{catalogImport.approvedBy}</dd>
              </div>
            )}
          </dl>
          <div className="catalog-source">
            <h3>目录来源</h3>
            <p>{catalogImport.source}</p>
          </div>
        </Modal>
      )}
      {viewQuote && (
        <Modal
          title="已冻结的报价快照"
          subtitle={`${viewQuote.projectName} · ${formatDate(viewQuote.issuedAt)}`}
          wide
          onClose={() => setViewQuote(null)}
          footer={
            <>
              <button
                className="button"
                onClick={() =>
                  downloadFile(
                    `${viewQuote.projectName}-冻结报价.csv`,
                    quoteToCsv(viewQuote),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                <Download size={15} />
                导出 CSV
              </button>
              <button
                className="button primary"
                onClick={() =>
                  downloadFile(
                    `${viewQuote.projectName}-冻结报价.json`,
                    JSON.stringify(viewQuote, null, 2),
                  )
                }
              >
                <FileJson size={15} />
                导出报价 JSON
              </button>
            </>
          }
        >
          <div className="frozen-quote-heading">
            <Badge
              tone={
                viewQuote.status === "INCOMPLETE"
                  ? "amber"
                  : viewQuote.demo
                    ? "blue"
                    : "green"
              }
            >
              {viewQuote.status === "INCOMPLETE"
                ? "待核价"
                : viewQuote.demo
                  ? "样例预算"
                  : "目录估价"}
            </Badge>
            <span>目录版本 {viewQuote.catalogVersion}</span>
            <span>已冻结</span>
          </div>
          <QuoteLines quote={viewQuote} />
          <div className="frozen-quote-total">
            <QuoteTotals quote={viewQuote} />
          </div>
          <div className="quote-notes">
            <h3>报价说明</h3>
            <ul>
              {viewQuote.notes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </div>
  );
}
