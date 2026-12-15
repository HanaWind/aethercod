import { modalOpen, useModal } from "./useModal";
import { ActionDialogProvider, useActionDialog } from "./ActionDialog";
import { Glass } from "glisse";
import { AnimatePresence, LayoutGroup, MotionConfig, MotionGlobalConfig, motion, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Command,
  Ellipsis,
  FilePlus2,
  FolderOpen,
  Gem,
  History,
  Link2,
  LockKeyhole,
  LockKeyholeOpen,
  Copy,
  Minus,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  Search,
  Save,
  Star,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  desktopApi,
  type Entity,
  type EntityDate,
  type EntitySummary,
  type EntityType,
  type FieldDefinition,
  type GraphData,
  type HistoryEntry,
  type Project,
  type ProjectState,
  type TimelineEntry,
} from "./api";
import ColorPicker from "./ColorPicker";
import AmbientBackdrop from "./AmbientBackdrop";
import { glassFade, glassSlide, menuReveal } from "./glassMotion";
import Dropdown from "./Dropdown";
import LiquidToggle from "./LiquidToggle";
import { formatWorldDate } from "./worldDate";
import GraphView from "./GraphView";
import SettingsView from "./SettingsView";
import LibraryGooMenu, { type LibraryAction } from "./LibraryGooMenu";
import TimelineView from "./TimelineView";
import ViewFade, { pageFade } from "./ViewFade";
import WeightWave from "./WeightWave";
import { readTimelineMode, timelineModeKey, type TimelineMode } from "./timelinePreferences";
import ElasticScroll from "./ElasticScroll";
import { propertyLayout } from "./propertyLayout";
import TypeIconPicker, { getTypeIcon } from "./TypeIconPicker";
import brandMark from "../../src/aethercod/resources/aethercod-mark.svg";
import { displayFieldName, displayFieldValue, displayTypeName, translate, type Language } from "./i18n";

const workspaceViews = [
  { id: "entries", label: "词条", icon: BookOpen },
  { id: "timeline", label: "时间线", icon: CalendarDays },
  { id: "graph", label: "关系网", icon: Network },
  { id: "favorites", label: "收藏夹", icon: Star },
  { id: "settings", label: "设置", icon: Settings2 },
] as const;
type WorkspaceView = typeof workspaceViews[number]["id"];

const TYPE_ICONS: Record<string, typeof UserRound> = {
  person: UserRound,
  polity: Gem,
  place: BookOpen,
  organization: Sparkles,
  branch: Link2,
  event: CalendarDays,
  item: Gem,
  species: UserRound,
  concept: Sparkles,
};

const emptyDate = { label: "", year: "", date_value: null as string | null, precision: "year", description: "" };
const entryAnimation = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.18 },
};

type RecentLibrary = Pick<Project, "path" | "name">;
const recentLibrariesKey = "aethercod-recent-libraries";

function readRecentLibraries(): RecentLibrary[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(recentLibrariesKey) ?? "[]");
    if (Array.isArray(stored)) {
      return stored.filter((item): item is RecentLibrary =>
        typeof item?.path === "string" && Boolean(item.path.trim()) && typeof item?.name === "string",
      ).slice(0, 3);
    }
  } catch {
    // A stale or unavailable preference must not block startup.
  }
  return [];
}

function hasPropertyValue(value: unknown) {
  if (typeof value === "string") return Boolean(value.trim());
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === "object") return Object.keys(value).length > 0;
  return value !== null && value !== undefined;
}

function TypeIcon({ type, size = 15 }: { type: EntityType; size?: number }) {
  const Icon = getTypeIcon(type.icon) ?? TYPE_ICONS[type.id] ?? Sparkles;
  return <Icon size={size} strokeWidth={1.7} />;
}

function App() {
  const [language, setLanguage] = useState<Language>(() =>
    localStorage.getItem("aethercod-language") === "en" ? "en" : "zh",
  );
  const [transitionsEnabled, setTransitionsEnabled] = useState(
    () => localStorage.getItem("aethercod-transitions") !== "off",
  );
  const [timelineMode, setTimelineMode] = useState(readTimelineMode);
  const prefersReducedMotion = useReducedMotion();
  const motionEnabled = transitionsEnabled && !prefersReducedMotion;

  useLayoutEffect(() => {
    MotionGlobalConfig.skipAnimations = !motionEnabled;
    return () => { MotionGlobalConfig.skipAnimations = false; };
  }, [motionEnabled]);

  return (
    <MotionConfig reducedMotion={motionEnabled ? "never" : "always"}>
      <ActionDialogProvider language={language}>
        <Workspace
          motionEnabled={motionEnabled}
          transitionsEnabled={transitionsEnabled}
          timelineMode={timelineMode}
          onTimelineModeChange={(mode) => {
            localStorage.setItem(timelineModeKey, mode);
            setTimelineMode(mode);
          }}
          language={language}
          onLanguageChange={(next) => {
            localStorage.setItem("aethercod-language", next);
            setLanguage(next);
          }}
          onTransitionsChange={(enabled) => {
            localStorage.setItem("aethercod-transitions", enabled ? "on" : "off");
            setTransitionsEnabled(enabled);
          }}
        />
      </ActionDialogProvider>
    </MotionConfig>
  );
}

function Workspace({
  motionEnabled,
  transitionsEnabled,
  timelineMode,
  onTimelineModeChange,
  language,
  onLanguageChange,
  onTransitionsChange,
}: {
  motionEnabled: boolean;
  transitionsEnabled: boolean;
  timelineMode: TimelineMode;
  onTimelineModeChange: (mode: TimelineMode) => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onTransitionsChange: (enabled: boolean) => void;
}) {
  const actionDialog = useActionDialog();
  const [state, setState] = useState<ProjectState>({
    project: null,
    types: [],
    entities: [],
    writable: false,
    read_only: false,
    save_mode: "realtime",
    save_interval: 1,
  });
  const [recentLibraries, setRecentLibraries] = useState(readRecentLibraries);
  const [welcomeLens, setWelcomeLens] = useState<HTMLDivElement | null>(null);
  const libraryPath = state.project?.path;
  const libraryName = state.project?.name;
  useEffect(() => {
    if (!libraryPath || libraryName === undefined) return;
    setRecentLibraries((current) => [
      { path: libraryPath, name: libraryName },
      ...current.filter(({ path }) => path !== libraryPath),
    ].slice(0, 3));
  }, [libraryPath, libraryName]);
  useEffect(() => {
    try {
      localStorage.setItem(recentLibrariesKey, JSON.stringify(recentLibraries));
    } catch {
      // Opening and removing recent libraries still works for this session.
    }
  }, [recentLibraries]);
  const [activeView, setActiveView] = useState<WorkspaceView>("entries");
  const [settingsTab, setSettingsTab] = useState<"library" | "types">(
    "library",
  );
  const [settingsTypeId, setSettingsTypeId] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    localStorage.getItem("aethercod-theme") === "dark" ? "dark" : "light",
  );
  const [selectedId, setSelectedId] = useState("");
  const [loadingEntry, setLoadingEntry] = useState(false);
  const [draft, setDraft] = useState<Entity | null>(null);
  const [activeTypeId, setActiveTypeId] = useState("");
  const [openTypeIds, setOpenTypeIds] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);
  const [closing, setClosing] = useState(false);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const windowStateRequest = useRef(0);
  const windowActionPending = useRef(false);
  const titlebarDrag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const pendingWindowPosition = useRef<{ x: number; y: number } | null>(null);
  const movingWindow = useRef(false);
  const [saving, setSaving] = useState(false);
  const [changingReadOnly, setChangingReadOnly] = useState(false);
  const [statusToast, setStatusToast] = useState<{
    message: string;
    kind: "success" | "error";
    key: number;
  } | null>(null);
  const [intervalSaveCycle, setIntervalSaveCycle] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const libraryTrigger = useRef<HTMLButtonElement>(null);
  const [gooPoint, setGooPoint] = useState<{ x: number; y: number } | null>(null);
  const closeGooMenu = useCallback(() => setGooPoint(null), []);
  useEffect(() => { closeGooMenu(); }, [sidebarOpen, state.project?.path, closeGooMenu]);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [typeCreateOpen, setTypeCreateOpen] = useState(false);
  const [typeCreateValues, setTypeCreateValues] = useState({
    name: "",
    icon: "Sparkles",
  });
  const [typeCreateSubmitting, setTypeCreateSubmitting] = useState(false);
  const typeCreateSession = useRef(0);
  const typeCreateInFlight = useRef(false);
  const [createValues, setCreateValues] = useState({
    name: "",
    era_name: "",
    author: "",
    description: "",
  });
  const [error, setError] = useState("");
  const [paletteNoMatch, setPaletteNoMatch] = useState(false);
  const [globalTimeline, setGlobalTimeline] = useState<TimelineEntry[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [categoryEditing, setCategoryEditing] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [graph, setGraph] = useState<GraphData>({ nodes: [], edges: [] });
  const [graphFilterIds, setGraphFilterIds] = useState<string[]>([]);
  const [relatedGraphId, setRelatedGraphId] = useState("");
  const graphCenterId = relatedGraphId || (graphFilterIds.length === 1 ? graphFilterIds[0] : "");
  const sidebarSelectedId = activeView === "graph" ? graphCenterId : selectedId;
  const [contextMenu, setContextMenu] = useState<{
    kind: "type" | "entity" | "library";
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [showRelationForm, setShowRelationForm] = useState(false);
  const [relationPreview, setRelationPreview] = useState<{
    entityId: string;
    name: string;
    summary: string;
    left: number;
    bottom: number;
  } | null>(null);
  const [relationValues, setRelationValues] = useState({
    target_id: "",
    label: "",
    reverse_label: "",
  });
  const [newDate, setNewDate] = useState(emptyDate);
  const [showDateForm, setShowDateForm] = useState(false);
  const [revision, setRevision] = useState(0);
  const revisionRef = useRef(0);
  const projectPath = useRef<string | undefined>(undefined);
  const selectedEntryId = useRef("");
  const entityRequest = useRef(0);
  const modeChange = useRef(false);
  const pendingDrafts = useRef(new Map<string, { entity: Entity; version: number }>());
  const pendingSaves = useRef(
    new Map<string, { promise: Promise<void>; version: number }>(),
  );
  const closeInProgress = useRef(false);
  const settingsDirty = useRef(false);
  const onSettingsDirtyChange = useCallback((value: boolean) => {
    settingsDirty.current = value;
  }, []);
  const paletteList = useRef<HTMLDivElement>(null);
  const entryHeading = useRef<HTMLDivElement>(null);
  const propertiesPanel = useRef<HTMLDivElement>(null);
  const propertyPlaceholder = useRef({ heading: 0, panel: 0 });
  const statusToastTimer = useRef<number | undefined>(undefined);
  const themeTransitionTimer = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    localStorage.setItem("aethercod-theme", theme);
  }, [theme]);
  useEffect(() => () => window.clearTimeout(themeTransitionTimer.current), []);

  useEffect(() => {
    const showStartupError = (event: Event) => {
      const error = event as CustomEvent<string>;
      window.dispatchEvent(new CustomEvent("aethercod:show-error", { detail: error.detail }));
    };
    window.addEventListener("aethercod:startup-error", showStartupError);
    if (window.__aethercodStartupError) {
      window.dispatchEvent(new CustomEvent("aethercod:show-error", { detail: window.__aethercodStartupError }));
      delete window.__aethercodStartupError;
    }
    return () => window.removeEventListener("aethercod:startup-error", showStartupError);
  }, []);

  useEffect(
    () => () => window.clearTimeout(statusToastTimer.current),
    [],
  );

  const refreshWindowState = useCallback(async () => {
    const api = desktopApi();
    if (!api || windowActionPending.current) return;
    const request = ++windowStateRequest.current;
    const maximized = await api.window_maximized();
    if (request === windowStateRequest.current) setWindowMaximized(maximized);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("window-maximized", windowMaximized);
    return () => document.documentElement.classList.remove("window-maximized");
  }, [windowMaximized]);

  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refreshWindowState().catch(() => undefined), 80);
    };
    schedule();
    window.addEventListener("pywebviewready", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("focus", schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pywebviewready", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("focus", schedule);
    };
  }, [refreshWindowState]);

  useEffect(() => {
    const resize = () => {
      if (window.innerWidth < 900) setSidebarOpen(false);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const closeTypeCreate = useCallback(() => {
    typeCreateSession.current += 1;
    setTypeCreateOpen(false);
  }, []);

  const changeSelection = useCallback((id: string, entity: Entity | null = null) => {
    // Reserve the glass card's position while the next entry loads.
    const panelHeight = propertiesPanel.current?.offsetHeight;
    propertyPlaceholder.current = {
      heading: entryHeading.current?.offsetHeight ?? 0,
      panel: panelHeight ?? 0,
    };
    entityRequest.current += 1;
    selectedEntryId.current = id;
    setSelectedId(id);
    setLoadingEntry(Boolean(id && !entity));
    setDraft(entity);
    setHistory([]);
    setContextMenu(null);
    setPaletteOpen(false);
    closeTypeCreate();
    setCreateOpen(false);
    setCategoryEditing(false);
    setRelationPreview(null);
    setShowRelationForm(false);
    setRelationValues({ target_id: "", label: "", reverse_label: "" });
    setNewDate(emptyDate);
    setShowDateForm(false);
  }, [closeTypeCreate]);

  useLayoutEffect(() => {
    const scroll = propertiesPanel.current?.closest(".document-scroll");
    if (scroll) scroll.scrollTop = 0;
  }, [selectedId]);

  const syncState = useCallback((next: ProjectState) => {
    setState(next);
    const path = next.project?.path;
    if (path !== projectPath.current || !next.project) {
      projectPath.current = path;
      pendingDrafts.current.clear();
      pendingSaves.current.clear();
      setDirty(false);
      setOpenTypeIds({});
      setActiveTypeId("");
      changeSelection("");
      setGlobalTimeline([]);
      setGraph({ nodes: [], edges: [] });
      setGraphFilterIds([]);
      setRelatedGraphId("");
      setActiveView("entries");
    }
  }, [changeSelection]);

  useEffect(() => {
    const api = desktopApi();
    if (api) {
      api
        .get_state()
        .then(syncState)
        .catch((reason: Error) => setError(reason.message));
      return;
    }
    const onReady = () => {
      desktopApi()
        ?.get_state()
        .then(syncState)
        .catch((reason: Error) => setError(reason.message));
    };
    window.addEventListener("pywebviewready", onReady, { once: true });
    return () => window.removeEventListener("pywebviewready", onReady);
  }, [syncState]);

  useEffect(() => {
    const showStartupError = (event: Event) => setError((event as CustomEvent<string>).detail);
    window.addEventListener("aethercod:show-error", showStartupError);
    return () => window.removeEventListener("aethercod:show-error", showStartupError);
  }, []);

  const loadEntity = useCallback(async (id: string, reveal = true) => {
    const api = desktopApi();
    if (!api || !projectPath.current || closeInProgress.current) return;
    id = normalizeEntryId(id);
    if (reveal) {
      if (id !== selectedEntryId.current) changeSelection(id, pendingDrafts.current.get(id)?.entity);
      else {
        setContextMenu(null);
        setRelationPreview(null);
      }
      setActiveView("entries");
      setError("");
    } else if (id !== selectedEntryId.current) {
      return;
    }
    const request = ++entityRequest.current;
    const isCurrent = () => request === entityRequest.current && id === selectedEntryId.current;
    try {
      const entity = await api.get_entity(id);
      if (!isCurrent()) return;
      const current = pendingDrafts.current.get(id)?.entity ??
        (entity && normalizeEntryId(entity.id) === id ? entity : null);
      setDraft(current);
      if (current && reveal) {
        setActiveTypeId(current.type_id);
        setOpenTypeIds((types) => ({ ...types, [current.type_id]: true }));
      }
      setLoadingEntry(false);
      if (!current) return;
      const versions = await api.get_history(id).catch(() => null);
      if (!isCurrent()) return;
      if (versions) setHistory(versions);
    } catch (reason) {
      if (!isCurrent()) return;
      setLoadingEntry(false);
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [changeSelection]);

  const flushDraft = useCallback(async () => {
    const api = desktopApi();
    if (!api || closeInProgress.current) return false;
    while (pendingDrafts.current.size > 0) {
      if (closeInProgress.current) return false;
      const [entityId, change] = pendingDrafts.current.entries().next().value as [
        string,
        { entity: Entity; version: number },
      ];
      if (!pendingSaves.current.has(entityId)) {
        const path = projectPath.current;
        setSaving(true);
        const promise = api
          .save_entity(change.entity)
          .then(async (saved) => {
            if (projectPath.current !== path) return;
            setState((current) => ({
              ...current,
              entities: [
                ...current.entities.filter((item) => item.id !== saved.id),
                saved,
              ].sort((left, right) => left.name.localeCompare(right.name)),
            }));
            if (pendingDrafts.current.get(entityId)?.version === change.version) {
              pendingDrafts.current.delete(entityId);
              if (selectedEntryId.current === saved.id) setDraft(saved);
              setDirty(pendingDrafts.current.size > 0);
            }
            if (selectedEntryId.current === saved.id) {
              setError("");
              void loadEntity(saved.id, false);
            }
          })
          .finally(() => {
            if (projectPath.current !== path) return;
            pendingSaves.current.delete(entityId);
            setSaving(false);
          });
        pendingSaves.current.set(entityId, { promise, version: change.version });
      }
      const attempt = pendingSaves.current.get(entityId)!;
      try {
        await attempt.promise;
      } catch (reason) {
        if (
          pendingDrafts.current.has(entityId) &&
          pendingDrafts.current.get(entityId)?.version !== attempt.version
        )
          continue;
        setError(reason instanceof Error ? reason.message : String(reason));
        return false;
      }
    }
    return true;
  }, [loadEntity]);

  const requestClose = useCallback(async (target: "project" | "window") => {
    const api = desktopApi();
    if (!api || closeInProgress.current) return;
    closeInProgress.current = true;
    setClosing(true);
    let windowClosing = false;
    try {
      // Commit controls that stage their value on blur before inspecting the drafts.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if ((pendingDrafts.current.size > 0 || settingsDirty.current) && (await actionDialog({
        title: translate(language, "是否丢弃修改？"),
        message: target === "project"
          ? translate(language, "当前资料库有未保存的修改。关闭资料库会丢弃这些修改。")
          : translate(language, "当前资料库有未保存的修改。退出程序会丢弃这些修改。"),
        confirmLabel: translate(language, "放弃修改并关闭"),
        danger: true,
      })) === null) return;

      await Promise.allSettled([...pendingSaves.current.values()].map(({ promise }) => promise));
      if (target === "project") {
        syncState(await api.close_project());
      } else {
        await api.window_action("close");
        windowClosing = true;
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (!windowClosing) {
        closeInProgress.current = false;
        setClosing(false);
      }
    }
  }, [actionDialog, language, syncState]);

  useLayoutEffect(() => {
    const closeWindow = () => void requestClose("window");
    window.addEventListener("aethercod:close-request", closeWindow);
    return () => window.removeEventListener("aethercod:close-request", closeWindow);
  }, [requestClose]);

  const showStatusToast = useCallback(
    (message: string, kind: "success" | "error") => {
      window.clearTimeout(statusToastTimer.current);
      setStatusToast({ message: translate(language, message), kind, key: Date.now() });
      statusToastTimer.current = window.setTimeout(() => setStatusToast(null), 3000);
    },
    [language],
  );

  const manualSave = useCallback(async () => {
    if (!state.project || !state.writable) return;
    if (await flushDraft()) {
      setIntervalSaveCycle((cycle) => cycle + 1);
      showStatusToast("已保存至本地资料库", "success");
    }
  }, [flushDraft, showStatusToast, state.project, state.writable]);

  const showIssueToast = (message: string) =>
    showStatusToast(message, "error");

  const navigateTo = async (view: WorkspaceView) => {
    setContextMenu(null);
    setActiveView(view);
    const api = desktopApi();
    if (!api || !state.project) return;
    try {
      if (view === "timeline") setGlobalTimeline(await api.get_timeline());
      if (view === "graph") setGraph(await api.get_graph());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const openWorkspaceView = (view: WorkspaceView) => {
    if (view === "graph") {
      setRelatedGraphId("");
      setGraphFilterIds([]);
    } else if (view === "settings") {
      setSettingsTypeId("");
      setSettingsTab("library");
    }
    void navigateTo(view);
  };

  const refreshProject = useCallback(async () => {
    const api = desktopApi();
    if (!api) return;
    const path = projectPath.current;
    const next = await api.get_state();
    if (projectPath.current !== path || next.project?.path !== path) return;
    syncState(next);
    const id = selectedEntryId.current;
    if (id) await loadEntity(id, false);
  }, [loadEntity, syncState]);

  const setReadOnly = async (enabled: boolean) => {
    const api = desktopApi();
    const path = projectPath.current;
    if (!api || !path || modeChange.current) return false;
    modeChange.current = true;
    setChangingReadOnly(true);
    try {
      if (enabled && !(await flushDraft())) return false;
      if (projectPath.current !== path || closeInProgress.current) return false;
      const next = await api.set_read_only(enabled);
      if (projectPath.current !== path || next.project?.path !== path) return false;
      setShowRelationForm(false);
      setShowDateForm(false);
      setNewDate(emptyDate);
      setCategoryEditing(false);
      setState((current) => ({ ...current, writable: next.writable, read_only: next.read_only }));
      showStatusToast(next.read_only ? "已切换至只读模式" : "已切换至编辑模式", "success");
      return enabled ? next.read_only : next.writable;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      modeChange.current = false;
      setChangingReadOnly(false);
    }
  };

  const restoreVersion = async (version: number) => {
    const api = desktopApi();
    if (!api || !state.writable || !draft || !(await flushDraft())) return;
    try {
      await api.restore_entity_version(draft.id, version);
      await refreshProject();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const openRelatedGraph = (id: string) => {
    setRelatedGraphId(normalizeEntryId(id));
    setGraphFilterIds([]);
    if (activeView === "graph") setContextMenu(null);
    else void navigateTo("graph");
  };

  const openCurrentRelatedGraph = async () => {
    if (!draft) return;
    if (state.entities.some((entity) => entity.id === draft.id) || await flushDraft()) {
      openRelatedGraph(draft.id);
    }
  };

  const toggleFavorite = () => {
    if (!draft || !state.writable) return;
    const isFavorite = !draft.is_favorite;
    updateDraft((current) => ({ ...current, is_favorite: isFavorite }));
    setState((current) => ({
      ...current,
      entities: current.entities.map((item) =>
        item.id === draft.id ? { ...item, is_favorite: isFavorite } : item,
      ),
    }));
    showStatusToast(
      isFavorite ? "已加入收藏夹" : "已移出收藏夹",
      "success",
    );
  };

  const removeFavorite = async (entityId: string) => {
    const api = desktopApi();
    if (!api || !state.writable || (draft?.id === entityId && !(await flushDraft()))) return;
    try {
      const entity = await api.get_entity(entityId);
      if (!entity) return;
      await api.save_entity({ ...entity, is_favorite: false });
      setState((current) => ({
        ...current,
        entities: current.entities.map((item) => item.id === entityId ? { ...item, is_favorite: false } : item),
      }));
      if (draft?.id === entityId) {
        updateDraft((current) => ({ ...current, is_favorite: false }));
        pendingDrafts.current.delete(entityId);
      }
      showStatusToast(translate(language, "已移出收藏夹"), "success");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const exportJson = async () => {
    try {
      await desktopApi()?.export_json();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const importJson = async () => {
    const api = desktopApi();
    if (!api || !state.writable || !(await flushDraft())) return;
    try {
      const next = await api.import_json();
      syncState(next);
      setGraph(await api.get_graph());
      setGlobalTimeline(await api.get_timeline());
      const id = selectedEntryId.current;
      if (id) await loadEntity(id, false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const openContextMenu = (
    event: React.MouseEvent,
    kind: "type" | "entity" | "library",
    id: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    setContextMenu((current) =>
      current?.kind === kind && current.id === id
        ? null
        : {
            kind,
            id,
            x: Math.min(
              event.type === "contextmenu" ? event.clientX : bounds.left,
              window.innerWidth - 205,
            ),
            y: Math.min(
              event.type === "contextmenu" ? event.clientY : bounds.bottom + 4,
              window.innerHeight - 155,
            ),
          },
    );
  };

  const renameType = async (typeId: string) => {
    const type = state.types.find((item) => item.id === typeId);
    if (!type || type.is_builtin) return;
    const name = await actionDialog({
      title: translate(language, "类型名称"),
      initialValue: type.name,
      confirmLabel: translate(language, "重命名"),
    });
    if (!name || name === type.name) return;
    try {
      await desktopApi()?.update_type(type.id, name, type.icon);
      await refreshProject();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const createType = () => {
    if (!state.writable || closeInProgress.current) return;
    setContextMenu(null);
    setPaletteOpen(false);
    setTypeCreateValues({ name: "", icon: "Sparkles" });
    setTypeCreateOpen(true);
  };

  const submitCreateType = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !state.writable ||
      typeCreateInFlight.current ||
      !typeCreateValues.name.trim()
    )
      return;
    const path = projectPath.current;
    const session = typeCreateSession.current;
    typeCreateInFlight.current = true;
    setTypeCreateSubmitting(true);
    try {
      const created = await desktopApi()?.create_type(
        typeCreateValues.name.trim(),
        typeCreateValues.icon,
      );
      if (created && projectPath.current === path) {
        if (typeCreateSession.current === session) {
          closeTypeCreate();
          setSettingsTab("types");
          setSettingsTypeId(created.id);
          void navigateTo("settings");
        }
        void refreshProject().catch((reason: Error) => setError(reason.message));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      typeCreateInFlight.current = false;
      setTypeCreateSubmitting(false);
    }
  };

  const deleteType = async (typeId: string) => {
    const type = state.types.find((item) => item.id === typeId);
    if (
      !type ||
      type.is_builtin ||
      (await actionDialog({
        title: translate(language, "删除类型"),
        message: `${translate(language, "删除类型确认前缀")}${displayTypeName(language, type)}${translate(language, "删除类型确认后缀")}`,
        confirmLabel: translate(language, "删除"),
        danger: true,
      })) === null
    )
      return;
    try {
      await desktopApi()?.delete_type(type.id);
      setActiveTypeId("");
      await refreshProject();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const renameEntity = async (entityId: string) => {
    if (!state.writable || !(await flushDraft())) return;
    const entity = await desktopApi()?.get_entity(entityId);
    if (!entity) return;
    const name = await actionDialog({
      title: translate(language, "词条名称"),
      initialValue: entity.name,
      confirmLabel: translate(language, "重命名"),
    });
    if (!name || name === entity.name) return;
    try {
      const saved = await desktopApi()?.save_entity({ ...entity, name });
      if (saved) {
        setState((current) => ({
          ...current,
          entities: current.entities.map((item) =>
            item.id === saved.id ? saved : item,
          ),
        }));
        void loadEntity(saved.id, false);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  useEffect(() => {
    if (selectedEntryId.current || !state.entities.length || activeView !== "entries")
      return;
    void loadEntity(state.entities[0].id);
  }, [activeView, state.entities, loadEntity, selectedId]);

  useEffect(() => {
    if (closing || !state.project || !state.writable || state.save_mode !== "interval") return;
    const timer = window.setInterval(
      () => {
        if (pendingDrafts.current.size) void flushDraft();
      },
      Math.max(1, state.save_interval) * 60_000,
    );
    return () => window.clearInterval(timer);
  }, [
    closing,
    flushDraft,
    intervalSaveCycle,
    state.project,
    state.save_interval,
    state.save_mode,
    state.writable,
  ]);

  useEffect(() => {
    if (closing || !dirty || !state.writable || state.save_mode !== "realtime") return;
    const timer = window.setTimeout(() => void flushDraft(), 360);
    return () => window.clearTimeout(timer);
  }, [closing, dirty, flushDraft, revision, state.save_mode, state.writable]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (closeInProgress.current || event.defaultPrevented || event.isComposing || modalOpen()) return;
      const usesShortcut = event.ctrlKey || event.metaKey;
      const shortcut = event.key.toLowerCase();
      if (usesShortcut && ["k", "s", "d"].includes(shortcut) && !state.project) {
        event.preventDefault();
        return;
      }
      if (usesShortcut && shortcut === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        setPaletteQuery("");
        setPaletteIndex(0);
        setPaletteNoMatch(false);
      } else if (usesShortcut && shortcut === "s") {
        event.preventDefault();
        void manualSave();
      } else if (usesShortcut && shortcut === "d") {
        if (activeView !== "entries" || !draft) return;
        event.preventDefault();
        toggleFavorite();
      } else if (event.key === "Escape") {
        setContextMenu(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeView, draft, manualSave, state.project, toggleFavorite]);

  const paletteModal = useModal<HTMLDivElement>(paletteOpen, () => setPaletteOpen(false));
  const typeModal = useModal<HTMLFormElement>(typeCreateOpen, closeTypeCreate);
  const projectModal = useModal<HTMLFormElement>(createOpen, () => setCreateOpen(false));

  const paletteItems = useMemo(() => {
    const normalized = paletteQuery.trim().toLocaleLowerCase();
    return state.entities.filter(
      (item) =>
        !normalized ||
        `${item.name} ${item.summary}`.toLocaleLowerCase().includes(normalized),
    );
  }, [paletteQuery, state.entities]);

  const visibleItems = paletteItems.slice(0, 12);
  const activeIndex = Math.min(paletteIndex, visibleItems.length - 1);
  useLayoutEffect(() => {
    if (paletteOpen && activeIndex >= 0)
      paletteList.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, paletteOpen, paletteQuery]);

  const onPaletteKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (visibleItems.length) setPaletteIndex(Math.min(activeIndex + 1, visibleItems.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setPaletteIndex(Math.max(activeIndex - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (visibleItems[activeIndex]) {
        void selectEntity(visibleItems[activeIndex]);
        setPaletteOpen(false);
      } else {
        setPaletteNoMatch(true);
      }
    }
  };

  const updateDraft = (update: (current: Entity) => Entity) => {
    const current = (draft && pendingDrafts.current.get(draft.id)?.entity) ?? draft;
    if (!current || current.id !== selectedEntryId.current || !state.writable) return;
    const entity = update(current);
    const version = ++revisionRef.current;
    pendingDrafts.current.set(entity.id, { entity, version });
    setDraft(entity);
    setRevision(version);
    setDirty(true);
  };

  const selectEntity = (entity: EntitySummary) => loadEntity(entity.id);

  const selectById = (id: string) => {
    void loadEntity(id);
  };

  const changeWindow = async (action: "minimize" | "maximize") => {
    const api = desktopApi();
    if (!api || windowActionPending.current) return;
    windowActionPending.current = true;
    windowStateRequest.current++;
    titlebarDrag.current = null;
    pendingWindowPosition.current = null;
    try {
      setWindowMaximized(await api.window_action(action));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      windowActionPending.current = false;
    }
  };

  const openProject = async (path?: string) => {
    if (!(await flushDraft())) return;
    try {
      const next = await desktopApi()?.open_project(path ?? "");
      if (next) {
        syncState(next);
        setError("");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const switchTheme = (dark: boolean) => {
    const next = dark ? "dark" : "light";
    if (next === theme) return;
    const shell = document.querySelector(".app-shell");
    shell?.classList.add("theme-transition");
    setTheme(next);
    window.clearTimeout(themeTransitionTimer.current);
    themeTransitionTimer.current = window.setTimeout(() => shell?.classList.remove("theme-transition"), 340);
  };

  const createProject = async (event: React.FormEvent) => {
    event.preventDefault();
    const eraName = createValues.era_name.trim();
    if (!eraName) {
      setError(translate(language, "纪年法名称不能为空"));
      return;
    }
    if (!(await flushDraft())) return;
    try {
      const next = await desktopApi()?.create_project(
        "",
        createValues.name,
        eraName,
        createValues.author,
        createValues.description,
      );
      if (next) {
        syncState(next);
        setCreateOpen(false);
        setError("");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const createEntity = async (type: EntityType) => {
    const api = desktopApi();
    const path = projectPath.current;
    if (!api || !path || modeChange.current || closeInProgress.current) return;
    const previouslySelected = selectedEntryId.current;
    try {
      if (!state.writable && (!state.read_only || !(await setReadOnly(false)))) return;
      if (projectPath.current !== path || closeInProgress.current ||
          selectedEntryId.current !== previouslySelected) return;
      const entity = await api.create_entity(type.id);
      if (projectPath.current !== path) return;
      entity.name = `未命名${type.name}`;
      const missingRequired = entity.fields?.some(
        (field) =>
          field.required &&
          (entity.custom_fields[field.name] === undefined ||
            entity.custom_fields[field.name] === ""),
      );
      if (selectedEntryId.current !== previouslySelected) return;
      const version = ++revisionRef.current;
      setRevision(version);
      pendingDrafts.current.set(entity.id, { entity, version });
      changeSelection(entity.id, entity);
      setActiveTypeId(entity.type_id);
      setOpenTypeIds((types) => ({ ...types, [entity.type_id]: true }));
      setActiveView("entries");
      setDirty(true);
      if (missingRequired) setError(translate(language, "请填写必填属性后保存词条"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const addDate = () => {
    if (!newDate.year || !draft || !state.writable) return;
    const year = Number(newDate.year);
    if (!Number.isInteger(year)) return;
    const date: EntityDate = {
      date_kind: "custom",
      label: newDate.label.trim() || translate(language, "历史节点"),
      description: newDate.description.trim(),
      year,
      date_value: newDate.date_value,
      precision: newDate.precision,
    };
    updateDraft((current) => ({ ...current, dates: [...current.dates, date] }));
    setNewDate(emptyDate);
    setShowDateForm(false);
  };

  const cancelDate = () => {
    setNewDate(emptyDate);
    setShowDateForm(false);
  };

  const addRelation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !draft ||
      !state.writable ||
      !state.entities.some((entity) => entity.id === relationValues.target_id && entity.id !== draft.id) ||
      !relationValues.label.trim() ||
      !(await flushDraft())
    )
      return;
    try {
      await desktopApi()?.save_relation({
        source_id: draft.id,
        target_id: relationValues.target_id,
        label: relationValues.label.trim(),
        reverse_label: relationValues.reverse_label.trim(),
      });
      if (selectedEntryId.current === draft.id) {
        setRelationValues({ target_id: "", label: "", reverse_label: "" });
        setShowRelationForm(false);
        await loadEntity(draft.id, false);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const removeRelation = async (relationId: string) => {
    if (!draft || !state.writable || !(await flushDraft())) return;
    const relation = draft.relations?.find((item) => item.id === relationId);
    if (
      !relation ||
      (await actionDialog({
        title: translate(language, "删除关联"),
        message: `${translate(language, "删除关联确认")}${relation.other_name}?`,
        confirmLabel: translate(language, "删除关联"),
        danger: true,
      })) === null
    )
      return;
    try {
      await desktopApi()?.delete_relation(relationId);
      await loadEntity(draft.id, false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const removeEntity = async (entityId: string, entityName: string) => {
    if (
      !state.writable ||
      (await actionDialog({
        title: translate(language, "永久删除词条"),
        message: translate(language, "确定永久删除「{name}」及其关联数据吗？此操作无法撤销。").replace("{name}", () => entityName),
        confirmLabel: translate(language, "永久删除"),
        danger: true,
      })) === null
    )
      return;
    try {
      pendingDrafts.current.delete(entityId);
      setDirty(pendingDrafts.current.size > 0);
      await pendingSaves.current.get(entityId)?.promise.catch(() => undefined);
      await desktopApi()?.delete_entity(entityId);
      setState((current) => ({
        ...current,
        entities: current.entities.filter((entity) => entity.id !== entityId),
      }));
      if (selectedEntryId.current === entityId) changeSelection("");
      if (activeView === "timeline")
        setGlobalTimeline((await desktopApi()?.get_timeline()) ?? []);
      if (activeView === "graph")
        setGraph((await desktopApi()?.get_graph()) ?? { nodes: [], edges: [] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const deleteEntity = async () => {
    if (draft) await removeEntity(draft.id, draft.name);
  };

  useEffect(() => {
    const onDeleteKey = (event: KeyboardEvent) => {
      if (closeInProgress.current || event.defaultPrevented || event.isComposing || modalOpen()) return;
      if (event.key !== "Delete" || activeView !== "entries" || !draft) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable='true'], .editable-view, [role='textbox'], [role='menu'], [role='dialog'], .glass-menu")
      ) return;
      event.preventDefault();
      void deleteEntity();
    };
    window.addEventListener("keydown", onDeleteKey);
    return () => window.removeEventListener("keydown", onDeleteKey);
  }, [activeView, draft, selectedId, state.writable]);

  const deleteGraphNode = async (entityId: string, name: string) => {
    if (
      !state.writable ||
      !(await flushDraft()) ||
      (await actionDialog({
        title: translate(language, "永久删除词条"),
        message: translate(language, "确定永久删除「{name}」及其关联数据吗？此操作无法撤销。").replace("{name}", () => name),
        confirmLabel: translate(language, "永久删除"),
        danger: true,
      })) === null
    )
      return;
    try {
      await desktopApi()?.delete_graph_node(entityId);
      setState((current) => ({
        ...current,
        entities: current.entities.filter((entity) => entity.id !== entityId),
      }));
      if (selectedEntryId.current === entityId) changeSelection("");
      const api = desktopApi();
      if (api) {
        setGraph(await api.get_graph());
        setGlobalTimeline(await api.get_timeline());
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const typeById = (id: string) => state.types.find((type) => type.id === id);
  const reportError = useCallback((message: string) => setError(message), []);
  const properties = draft ? propertyLayout(draft) : null;
  const visibleProperty = (field: FieldDefinition) => state.writable || hasPropertyValue(draft?.custom_fields[field.name]);
  const entryProperties = properties ? [...properties.fields, ...properties.additional] : [];
  const visibleProperties = entryProperties.filter(visibleProperty);
  const populatedProperties = entryProperties
    .filter((field) => hasPropertyValue(draft?.custom_fields[field.name])).length;
  const renderProperty = (field: FieldDefinition) => (
    <PropertyEditor
      key={field.id}
      field={field}
      value={draft?.custom_fields[field.name]}
      language={language}
      disabled={!state.writable}
      entities={state.entities}
      onIssue={showIssueToast}
      allowEmpty={draft?.type_id !== "place" || field.name !== "地点类别"}
      onChange={(value) =>
        updateDraft((current) => ({
          ...current,
          custom_fields: { ...current.custom_fields, [field.name]: value },
        }))
      }
    />
  );
  const libraryActions: LibraryAction[] = [
    { label: translate(language, "打开资料库"), icon: FolderOpen, run: () => void openProject() },
    { label: translate(language, "新建资料库"), icon: FilePlus2, run: () => setCreateOpen(true) },
    { label: translate(language, "资料库设置"), icon: Settings2, run: () => {
      setSettingsTab("library");
      setSettingsTypeId("");
      void navigateTo("settings");
    } },
    { label: translate(language, "导出为 JSON"), icon: Save, run: () => void exportJson() },
    { label: translate(language, "导入 JSON"), icon: FolderOpen, disabled: !state.writable, run: () => void importJson() },
  ];
  return (
    <div
      className={`app-shell theme-${theme}${motionEnabled ? "" : " motion-disabled"}${windowMaximized ? " window-maximized" : ""}`}
      data-theme={theme}
      data-workspace={Boolean(state.project)}
      style={{ "--accent": draft?.color || "#7C3AED" } as React.CSSProperties}
      onClick={() => contextMenu && setContextMenu(null)}
    >
      <AmbientBackdrop theme={theme} lens={state.project ? null : welcomeLens} motionEnabled={motionEnabled} />
      <header className="titlebar"
        onDoubleClick={(event) => {
          if (event.button === 0 && !closing && event.target instanceof Element &&
            !event.target.closest(".no-drag, button, input, textarea, select, a")) {
            void changeWindow("maximize");
          }
        }}
        onPointerDown={(event) => {
          if (windowMaximized || windowActionPending.current || closing || !event.isPrimary || event.button !== 0 ||
            (event.target instanceof Element && event.target.closest(".no-drag, button, input, textarea, select, a"))) return;
          const x = event.screenX - event.clientX;
          const y = event.screenY - event.clientY;
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          // Keep the pointer's client offset while the native window moves beneath it.
          titlebarDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = titlebarDrag.current;
          const api = desktopApi();
          if (windowMaximized || closing || !drag || drag.pointerId !== event.pointerId || !api) return;
          if (!(event.buttons & 1)) {
            titlebarDrag.current = null;
            pendingWindowPosition.current = null;
            return;
          }
          const x = event.screenX - drag.x;
          const y = event.screenY - drag.y;
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          pendingWindowPosition.current = { x: Math.round(x), y: Math.round(y) };
          if (movingWindow.current) return;
          movingWindow.current = true;
          void (async () => {
            try {
              while (pendingWindowPosition.current) {
                const point = pendingWindowPosition.current;
                pendingWindowPosition.current = null;
                await api.move_window(point.x, point.y);
              }
            } catch (error) {
              setError(error instanceof Error ? error.message : String(error));
              pendingWindowPosition.current = null;
            } finally {
              movingWindow.current = false;
            }
          })();
        }}
        onLostPointerCapture={() => {
          titlebarDrag.current = null;
        }}
        onPointerCancel={() => {
          titlebarDrag.current = null;
          pendingWindowPosition.current = null;
        }}>
        <div className="brand-lockup">
          <div className="brand-mark">
            <img src={brandMark} alt="" aria-hidden="true" />
          </div>
          <span>AETHERCOD</span>
          {state.project && (
            <>
              <span className="brand-divider" />
              <span className="title-project">{state.project.name}</span>
            </>
          )}
        </div>
        <div className="titlebar-actions no-drag">
          {state.project && (
            <div className={`save-indicator ${saving ? "is-saving" : ""}`}>
              <span />
              {translate(language, saving ? "正在同步" : dirty ? "尚未保存" : "已同步至本地库")}
            </div>
          )}
          {state.project && state.writable && (
            <button
              className="topbar-save"
              disabled={!dirty || saving || closing}
              title={language === "en" ? "Save all changes (Ctrl+S)" : "保存所有未保存修改（Ctrl+S）"}
              onClick={() => void manualSave()}
            >
              <Save size={13} />
              {translate(language, "保存")}
            </button>
          )}
          {state.project && (
            <button
              className="close-library-pill"
              title={translate(language, "关闭资料库")}
              onClick={() => void requestClose("project")}
            >
              <FolderOpen size={13} />
              <span>{translate(language, "关闭资料库")}</span>
            </button>
          )}
          {state.project && (
            <button
              className={`readonly-toggle ${state.read_only ? "active" : ""}`}
              disabled={changingReadOnly}
              title={translate(language, state.read_only ? "编辑模式" : "只读模式")}
              aria-label={translate(language, "只读模式")}
              aria-pressed={state.read_only}
              onClick={() => void setReadOnly(!state.read_only)}
            >
              {state.read_only ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
              <span>{translate(language, state.read_only ? "只读模式" : "编辑模式")}</span>
            </button>
          )}
          <LiquidToggle
            checked={theme === "dark"}
            onCheckedChange={switchTheme}
            label={language === "en" ? "Dark mode" : "深色模式"}
            title={theme === "light"
              ? (language === "en" ? "Switch to dark theme" : "切换到深色主题")
              : (language === "en" ? "Switch to light theme" : "切换到浅色主题")}
            motionEnabled={motionEnabled}
          />
          <button
            className="icon-button window-control"
            title={translate(language, "最小化")}
            onClick={() => void changeWindow("minimize")}
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <button
            className="icon-button window-control"
            title={translate(language, windowMaximized ? "还原窗口" : "最大化窗口")}
            aria-label={translate(language, windowMaximized ? "还原窗口" : "最大化窗口")}
            onClick={() => void changeWindow("maximize")}
          >
            {windowMaximized ? <Copy size={13} aria-hidden="true" /> : <Square size={12} aria-hidden="true" />}
          </button>
          <button
            className="icon-button window-control close-control"
            title={translate(language, "关闭")}
            onClick={() => void requestClose("window")}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="workspace">
        {state.project && (
          <aside
            id="workspace-sidebar"
            className="sidebar"
            data-collapsed={!sidebarOpen}
          >
            <div className="sidebar-top">
              <button
                className="library-selector"
                ref={libraryTrigger}
                onClick={(event) => {
                  if (sidebarOpen) {
                    openContextMenu(event, "library", "");
                    return;
                  }
                  event.stopPropagation();
                  setContextMenu(null);
                  const bounds = event.currentTarget.getBoundingClientRect();
                  setGooPoint((current) => current ? null : { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 });
                }}
                title={state.project.name}
                aria-label={translate(language, "资料库菜单")}
                aria-haspopup={sidebarOpen ? "menu" : undefined}
                aria-expanded={sidebarOpen ? contextMenu?.kind === "library" : Boolean(gooPoint)}
              >
                <div className="library-icon">
                  <BookOpen size={16} />
                </div>
                <div className="library-copy sidebar-label">
                  <span className={`muted-label${language === "en" ? " font-bold" : ""}`}>{translate(language, "当前资料库")}</span>
                  <strong>{state.project.name}</strong>
                </div>
                <ChevronDown size={15} className="quiet-icon" />
              </button>
              <button
                className="search-trigger"
                title={translate(language, "搜索词条")}
                aria-label={translate(language, "搜索词条")}
                onClick={() => {
                  setPaletteOpen(true);
                  setPaletteQuery("");
                }}
              >
                <span className="sidebar-nav-icon" aria-hidden="true"><Search size={15} /></span>
                <span className="sidebar-action-label sidebar-label">{translate(language, "搜索词条")}</span>
                <kbd className="sidebar-label" aria-hidden="true">
                  <Command size={11} /> K
                </kbd>
              </button>
              <div className="library-actions" hidden={!sidebarOpen}>
                <button className="subtle-action" title={translate(language, "打开资料库")} onClick={() => void openProject()}>
                  <span className="sidebar-nav-icon" aria-hidden="true"><FolderOpen size={14} /></span>
                  <span className="sidebar-action-label">{translate(language, "打开资料库")}</span>
                </button>
                <button className="subtle-action" title={translate(language, "新建资料库")} onClick={() => setCreateOpen(true)}>
                  <span className="sidebar-nav-icon" aria-hidden="true"><FilePlus2 size={14} /></span>
                  <span className="sidebar-action-label">{translate(language, "新建资料库")}</span>
                </button>
              </div>
              <nav className="workspace-nav" aria-label={translate(language, "工作区")}>
                {workspaceViews.map(({ id, label, icon: Icon }) => {
                  const title = translate(language, label);
                  const current = activeView === id;
                  return (
                    <button key={id} className={current ? "active" : ""}
                      title={title} aria-label={title} aria-current={current ? "page" : undefined}
                      onClick={() => openWorkspaceView(id)}>
                      <span className="sidebar-nav-icon" aria-hidden="true"><Icon size={15} /></span>
                      <span className="sidebar-action-label sidebar-label">{title}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="sidebar-details" inert={!sidebarOpen}>
              <div className="sidebar-section-heading">
                <span>{language === "en" ? "Entry Types" : "词条分类"}</span>
                <div className="category-actions">
                  {state.project && (
                    <button
                      className="icon-button compact"
                    title={translate(language, "新建词条类型")}
                      disabled={!state.writable}
                      onClick={createType}
                    >
                      <Plus size={15} />
                    </button>
                  )}
                  <button
                    className="icon-button compact"
                    title={translate(language, "显示全部词条")}
                    onClick={() => {
                      setActiveTypeId("");
                      setOpenTypeIds(
                        Object.fromEntries(
                          state.types.map((type) => [type.id, true]),
                        ),
                      );
                    }}
                  >
                    <ChevronsUpDown size={14} />
                  </button>
                </div>
              </div>
              <ElasticScroll className="type-list">
                <LayoutGroup id="entity-navigation">
                  {state.types.map((type) => {
                    const entries = state.entities.filter(
                      (entity) => entity.type_id === type.id,
                    );
                    return (
                      <section className="type-section" key={type.id}>
                        <div
                          className={`type-heading ${activeTypeId === type.id ? "active-type" : ""}`}
                        >
                          <button
                            aria-expanded={openTypeIds[type.id] !== false}
                            title={displayTypeName(language, type)}
                            onClick={() => {
                              setActiveTypeId(type.id);
                              setOpenTypeIds((current) => ({
                                ...current,
                                [type.id]: current[type.id] === false,
                              }));
                            }}
                            onContextMenu={(event) =>
                              openContextMenu(event, "type", type.id)
                            }
                          >
                            <span className="sidebar-nav-icon" aria-hidden="true"><TypeIcon type={type} size={14} /></span>
                            <span className="sidebar-action-label">{displayTypeName(language, type)}</span>
                            <span className="type-count">
                              {
                                state.entities.filter(
                                  (entity) => entity.type_id === type.id,
                                ).length
                              }
                            </span>
                            <ChevronRight
                              className="category-chevron"
                              size={12}
                            />
                          </button>
                          <button
                            className="add-type-entry"
                            disabled={changingReadOnly || (!state.writable && !state.read_only)}
                          title={`${translate(language, "新建")}${displayTypeName(language, type)}`}
                            onClick={() => void createEntity(type)}
                          >
                            <Plus size={14} />
                          </button>
                          <button
                            className="type-more-button"
                            title={`${displayTypeName(language, type)} ${translate(language, "选项")}`}
                            onClick={(event) =>
                              openContextMenu(event, "type", type.id)
                            }
                          >
                            <Ellipsis size={15} />
                          </button>
                        </div>
                        <AnimatePresence initial={false}>
                          {openTypeIds[type.id] !== false &&
                            entries.length > 0 && (
                              <motion.div
                                className="entry-list"
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{
                                  type: "spring",
                                  stiffness: 360,
                                  damping: 35,
                                }}
                              >
                                {entries.map((entity) => (
                                  <button
                                    key={entity.id}
                                    className={`entry-nav ${sidebarSelectedId === entity.id ? "selected" : ""}`}
                                    title={entity.name}
                                    onClick={() => {
                                      if (activeView === "graph") openRelatedGraph(entity.id);
                                      else void selectEntity(entity);
                                    }}
                                    onContextMenu={(event) =>
                                      openContextMenu(
                                        event,
                                        "entity",
                                        entity.id,
                                      )
                                    }
                                  >
                                    {sidebarSelectedId === entity.id && (
                                      <motion.span
                                        className="entry-active-bg"
                                        layoutId="entry-active-bg"
                                        transition={{
                                          type: "spring",
                                          stiffness: 480,
                                          damping: 38,
                                        }}
                                      />
                                    )}
                                    {selectedId === entity.id && (
                                      <motion.span
                                        className="entry-active-bar"
                                        layoutId="entry-active-bar"
                                        transition={{
                                          type: "spring",
                                          stiffness: 480,
                                          damping: 38,
                                        }}
                                      />
                                    )}
                                    <span
                                      className="entity-dot"
                                      style={{ background: entity.color, "--node-color": entity.color } as React.CSSProperties}
                                    />
                                    <span className="entry-name">
                                      {entity.name}
                                    </span>
                                    <span
                                      className="entry-more-button"
                                      title={`${entity.name} ${translate(language, "选项")}`}
                                      onClick={(event) =>
                                        openContextMenu(
                                          event,
                                          "entity",
                                          entity.id,
                                        )
                                      }
                                    >
                                      <Ellipsis size={14} />
                                    </span>
                                  </button>
                                ))}
                              </motion.div>
                            )}
                        </AnimatePresence>
                      </section>
                    );
                  })}
                </LayoutGroup>
                {!state.types.length && (
                  <div className="sidebar-empty">
                    {translate(language, "打开或新建资料库以浏览词条")}
                  </div>
                )}
              </ElasticScroll>

              <div className="sidebar-bottom">
                <div className="library-count">
                  <span className="status-square" />
                  {state.entities.length} {translate(language, "词条")}
                <span className="bottom-separator">·</span>{translate(language, "本地数据库")}
                </div>
                <div className="profile-row">
                  <div className="profile-avatar">
                    {state.project?.author?.slice(0, 1) || "A"}
                  </div>
                  <div className="profile-copy">
                    <strong>{state.project?.author || "Aethercod"}</strong>
                    <span>
                      {state.project ? state.project.era_name : translate(language, "个人工作区")}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        )}

        <AnimatePresence key={state.project?.path} mode="wait" initial={false}>
        <ViewFade as="main" key={activeView} className="main-panel" motionEnabled={motionEnabled}
          animation={pageFade}>
          {state.project && activeView !== "graph" && activeView !== "timeline" && <div className="toolbar">
            <Glass className="optical-surface optical-toolbar" aria-hidden="true" />
            <div className="breadcrumb">
              <button
                className="icon-button"
                title={translate(language, sidebarOpen ? "收起侧栏" : "展开侧栏")}
                aria-expanded={sidebarOpen}
                aria-controls="workspace-sidebar"
                onClick={() => setSidebarOpen((open) => !open)}
              >
                {sidebarOpen ? (
                  <ChevronLeft size={16} />
                ) : (
                  <ChevronRight size={16} />
                )}
              </button>
                    <span className="crumb-muted">
                      {activeView === "favorites"
                            ? translate(language, "收藏夹")
                            : activeView === "settings"
                              ? translate(language, "资料库设置")
                              : (draft?.type ? displayTypeName(language, draft.type) : (language === "en" ? "Library" : "典籍"))}
                    </span>
              {activeView === "entries" && draft && (
                <>
                  <ChevronRight size={13} className="quiet-icon" />
                  <span className="crumb-current">{draft.name}</span>
                </>
              )}
            </div>
            <div className="toolbar-right">
              {activeView === "entries" &&
                state.project &&
                draft &&
                state.writable && (
                  <button
                    className="icon-button"
                    title={translate(language, "删除词条")}
                    onClick={() => void deleteEntity()}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              {activeView === "entries" && draft && (
                <button
                  className="icon-button"
                  title={translate(language, "查看全库时间线")}
                  onClick={() => void navigateTo("timeline")}
                >
                  <CalendarDays size={15} />
                </button>
              )}
              {activeView === "entries" && draft && (
                <motion.button
                  className={`favorite-toggle ${draft.is_favorite ? "active" : ""}`}
                  title={translate(language, draft.is_favorite ? "取消收藏（Ctrl+D）" : "加入收藏（Ctrl+D）")}
                  aria-label={draft.is_favorite ? "取消收藏" : "加入收藏"}
                  aria-pressed={Boolean(draft.is_favorite)}
                  disabled={!state.writable}
                  whileHover={motionEnabled ? { scale: 1.08 } : undefined}
                  whileTap={motionEnabled ? { scale: 0.9 } : undefined}
                  onClick={toggleFavorite}
                >
                  <Star size={16} fill={draft.is_favorite ? "currentColor" : "none"} />
                </motion.button>
              )}
              {activeView === "entries" && draft && (
                <motion.button
                  className="icon-button entry-graph-action"
                  title={translate(language, "查看当前词条及其直接关联图谱")}
                  aria-label={translate(language, "查看当前词条及其直接关联图谱")}
                  whileHover={motionEnabled ? { scale: 1.08 } : undefined}
                  whileTap={motionEnabled ? { scale: 0.9 } : undefined}
                  onClick={openCurrentRelatedGraph}
                >
                  <Network size={14} />
                </motion.button>
              )}
              {activeView === "entries" && (
                <button
                  className="icon-button"
                  title={translate(language, inspectorOpen ? "收起检视栏" : "展开检视栏")}
                  onClick={() => setInspectorOpen((open) => !open)}
                >
                  {inspectorOpen ? (
                    <PanelRightClose size={16} />
                  ) : (
                    <PanelRightOpen size={16} />
                  )}
                </button>
              )}
            </div>
          </div>}

          {error && (
            <div className="error-banner">
              <CircleHelp size={15} />
              <span>{error}</span>
              <button title={translate(language, "关闭提示")} onClick={() => setError("")}>
                <X size={14} />
              </button>
            </div>
          )}

          {activeView === "settings" && state.project ? (
            <SettingsView
              key={`${state.project.path}-${settingsTab}-${settingsTypeId}`}
              state={state}
              motionEnabled={motionEnabled}
              initialTab={settingsTab}
              initialTypeId={settingsTypeId}
              onProjectUpdated={syncState}
              onChanged={refreshProject}
              onDirtyChange={onSettingsDirtyChange}
              language={language}
              onLanguageChange={onLanguageChange}
              onError={reportError}
              transitionsEnabled={transitionsEnabled}
              onTransitionsChange={onTransitionsChange}
              timelineMode={timelineMode}
              onTimelineModeChange={onTimelineModeChange}
            />
          ) : activeView === "timeline" && state.project ? (
            <TimelineView
              events={globalTimeline}
              types={state.types}
              era={state.project.era_name}
              projectPath={state.project.path}
              entities={state.entities}
              language={language}
              mode={timelineMode}
              onModeChange={onTimelineModeChange}
              motionEnabled={motionEnabled}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((open) => !open)}
              onSelect={selectById}
              onRelatedGraph={openRelatedGraph}
            />
          ) : activeView === "graph" && state.project ? (
            <GraphView
              graph={graph}
              language={language}
              types={state.types}
              entities={state.entities.map((entity) =>
                pendingDrafts.current.get(entity.id)?.entity ?? entity,
              )}
              selectedIds={graphFilterIds}
              relatedEntityId={graphCenterId}
              lockedCenter={Boolean(relatedGraphId)}
              onFilterChange={setGraphFilterIds}
              onRelatedGraph={openRelatedGraph}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((open) => !open)}
              onShowFullGraph={() => {
                setRelatedGraphId("");
                setGraphFilterIds([]);
              }}
              motionEnabled={motionEnabled}
              writable={state.writable}
              onSelect={selectById}
              onDelete={(id, name) => void deleteGraphNode(id, name)}
              onError={reportError}
            />
          ) : activeView === "favorites" && state.project ? (
            <ElasticScroll className="favorites-page-scroll">
              <section className="favorites-page">
                <header className="view-header">
                  <div>
                    <h1>{translate(language, "收藏夹")}</h1>
                  </div>
                  <span className="heading-count">
                    {state.entities.filter((entity) => entity.is_favorite).length}
                  </span>
                </header>
                <div className="favorites-list" data-motion={motionEnabled}>
                  {state.entities.filter((entity) => entity.is_favorite).map((entity) => (
                    <article
                      className="favorite-card"
                      key={entity.id}
                      style={{ "--favorite-color": entity.color } as React.CSSProperties}
                      onMouseMove={(event) => {
                        if (!motionEnabled) return;
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const nx = Math.max(-1, Math.min(1, 2 * (event.clientX - bounds.left) / bounds.width - 1));
                        const ny = Math.max(-1, Math.min(1, 2 * (event.clientY - bounds.top) / bounds.height - 1));
                        event.currentTarget.style.setProperty("--favorite-tilt-x", String(-ny * 4) + "deg");
                        event.currentTarget.style.setProperty("--favorite-tilt-y", String(nx * 4) + "deg");
                        event.currentTarget.style.setProperty("--favorite-glare-x", String((nx + 1) * 50) + "%");
                        event.currentTarget.style.setProperty("--favorite-glare-y", String((ny + 1) * 50) + "%");
                      }}
                      onMouseLeave={(event) => {
                        event.currentTarget.style.removeProperty("--favorite-tilt-x");
                        event.currentTarget.style.removeProperty("--favorite-tilt-y");
                      }}
                    >
                      <span className="favorite-card-glare" aria-hidden="true" />
                      <header className="favorite-card-header">
                        <span className="favorite-type-badge">
                          <span className="entity-dot" style={{ background: entity.color }} />
                          {typeById(entity.type_id) ? displayTypeName(language, typeById(entity.type_id)!) : translate(language, "词条")}
                        </span>
                        <button type="button" className="favorite-card-remove icon-button compact"
                          title={translate(language, "移出收藏夹")} aria-label={translate(language, "移出收藏夹")}
                          disabled={!state.writable}
                          onClick={(event) => { event.stopPropagation(); void removeFavorite(entity.id); }}>
                          <Star size={15} fill="currentColor" />
                        </button>
                      </header>
                      <button type="button" className="favorite-card-open" onClick={() => void selectEntity(entity)}>
                        <strong>{entity.name}</strong>
                        {entity.summary && <span>{entity.summary}</span>}
                        <ChevronRight size={15} />
                      </button>
                    </article>
                  ))}
                </div>
                {!state.entities.some((entity) => entity.is_favorite) && (
                  <div className="empty-view favorites-empty">
                    <Star size={22} />
                    <strong>{translate(language, "收藏夹为空")}</strong>
                  </div>
                )}
              </section>
            </ElasticScroll>
          ) : !state.project ? (
            <section className="welcome-state startup-welcome">
              <Glass className="startup-mark" ref={setWelcomeLens} variant="clear" aria-hidden="true">
                <img src={brandMark} alt="" />
              </Glass>
              <WeightWave text="AETHERCOD" motionEnabled={motionEnabled} />
              <p>{translate(language, "从本地资料库继续构建你的世界观。")}</p>
              <div className="welcome-actions">
                <Glass className="startup-action optical-card" variant="regular"
                  tint="#6366f1" interactive>
                  <button type="button" onClick={() => void openProject()}>
                    <FolderOpen size={16} />{translate(language, "打开资料库")}
                  </button>
                </Glass>
                <Glass className="startup-action optical-card" variant="clear" interactive>
                  <button type="button" onClick={() => setCreateOpen(true)}>
                    <Plus size={16} />{translate(language, "新建资料库")}
                  </button>
                </Glass>
              </div>
              {recentLibraries.length > 0 && (
                <section className="startup-recents" aria-labelledby="recent-libraries-title">
                <h2 id="recent-libraries-title">{translate(language, "最近打开")}</h2>
                <ul className="recent-libraries">
                  {recentLibraries.map((library) => (
                    <li className="recent-library" key={library.path}>
                      <Glass className="recent-library-glass optical-card" variant="clear" interactive>
                        <button type="button" className="recent-open" title={library.path} onClick={() => void openProject(library.path)}>
                          <span className="recent-badge" aria-hidden="true"><BookOpen size={17} /></span>
                          <span className="recent-copy">
                            <strong>{library.name}</strong>
                            <span>{library.path.split(/[\\/]/).at(-1)}</span>
                          </span>
                        </button>
                        <button type="button" className="recent-remove"
                          aria-label={`${translate(language, "移除最近打开记录")} ${library.name}`}
                          title={translate(language, "移除最近打开记录")}
                          onClick={() => setRecentLibraries((current) => current.filter(({ path }) => path !== library.path))}>
                          <X size={13} aria-hidden="true" />
                        </button>
                      </Glass>
                    </li>
                  ))}
                </ul>
                </section>
              )}
            </section>
          ) : (
          <div className="entry-view" key={state.project.path}>
            <div className="entry-page" hidden={!draft && !loadingEntry} aria-busy={loadingEntry}>
              <ElasticScroll className="document-scroll">
                <article className={state.writable ? "document is-editing" : "document is-reading"}>
                  <div className="document-content">
                    <div className="entry-document-heading" ref={entryHeading}>
                    <AnimatePresence initial={false} mode="wait">
                    {draft && <ViewFade key={draft.id} motionEnabled={motionEnabled} animation={entryAnimation}>
                    <div className="document-eyebrow">
                      <span
                        className="type-badge"
                      >
                        <TypeIcon
                          type={
                            draft.type ?? {
                              id: "",
                              name: "",
                              icon: "",
                              is_builtin: true,
                            }
                          }
                          size={13}
                        />
                        {draft.type ? displayTypeName(language, draft.type) : ""}
                      </span>
                      {(state.writable || draft.tags.length > 0) && <span className="eyebrow-dot" aria-hidden="true">·</span>}
                      {categoryEditing && state.writable ? (
                        <input
                          className="category-input"
                          autoFocus
                          aria-label={translate(language, "词条分类")}
                          value={categoryDraft}
                          placeholder={translate(language, "添加分类")}
                          onChange={(event) =>
                            setCategoryDraft(event.target.value)
                          }
                          onBlur={() => {
                            setCategoryEditing(false);
                            const tags = categoryDraft
                              .split(/[，,]/)
                              .map((item) => item.trim())
                              .filter(Boolean);
                            if (tags.join("\0") !== draft.tags.join("\0"))
                              updateDraft((current) => ({ ...current, tags }));
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter")
                              event.currentTarget.blur();
                            if (event.key === "Escape") {
                              setCategoryDraft(draft.tags.join("，"));
                              event.currentTarget.blur();
                            }
                          }}
                        />
                      ) : state.writable ? (
                        <button
                          className={`category-label ${draft.tags.length ? "" : "empty"}`}
                          title={translate(language, state.writable ? "编辑分类" : "词条分类")}
                          onClick={() => {
                            if (!state.writable) return;
                            setCategoryDraft(draft.tags.join("，"));
                            setCategoryEditing(true);
                          }}
                        >
                          {draft.tags.join(" · ") || translate(language, "添加分类")}
                        </button>
                      ) : draft.tags.length > 0 ? (
                        <span className="category-label">{draft.tags.join(" · ")}</span>
                      ) : null}
                    </div>
                    <EditableText
                      key={`${draft.id}-name`}
                      language={language}
                      kind="title"
                      value={draft.name}
                      placeholder={translate(language, "词条名称")}
                      disabled={!state.writable}
                      onChange={(value) =>
                        updateDraft((current) => ({ ...current, name: value }))
                      }
                    />
                    <EditableText
                      key={`${draft.id}-summary`}
                      language={language}
                      kind="summary"
                      value={draft.summary}
                      placeholder={translate(language, "添加别名、称号或简短介绍")}
                      disabled={!state.writable}
                      onChange={(value) =>
                        updateDraft((current) => ({
                          ...current,
                          summary: value,
                        }))
                      }
                    />

                    </ViewFade>}
                    </AnimatePresence>
                    {!draft && loadingEntry && (
                      <div className="entry-loading-message" role="status"
                        style={{ minHeight: propertyPlaceholder.current.heading }}>
                        {translate(language, "正在加载")}
                      </div>
                    )}
                    </div>

                    <section className="document-section properties-section"
                      hidden={!visibleProperties.length && !(loadingEntry && propertyPlaceholder.current.panel)}>
                      <div className="section-heading">
                        <h2>{translate(language, "属性")}</h2>
                      </div>
                      <div ref={propertiesPanel} className="properties-panel relative"
                        style={loadingEntry ? { minHeight: propertyPlaceholder.current.panel } : undefined}>
                        <AnimatePresence initial={false} mode="wait">
                          {draft && visibleProperties.length > 0 && (
                            <ViewFade key={draft.id} className="property-grid" motionEnabled={motionEnabled} animation={entryAnimation}>
                              {visibleProperties.map(renderProperty)}
                            </ViewFade>
                          )}
                        </AnimatePresence>
                      </div>
                    </section>

                    <div className="relative">
                    <AnimatePresence initial={false} mode="wait">
                    {draft && <ViewFade key={draft.id} motionEnabled={motionEnabled} animation={entryAnimation}>
                    {(state.writable || draft.notes.trim()) && <section className="document-section prose-section">
                      <div className="section-heading">
                        <h2>{translate(language, "正文")}</h2>
                      </div>
                      <EditableText
                        key={`${draft.id}-notes`}
                        language={language}
                        kind="notes"
                        value={draft.notes}
                        placeholder={translate(language, "在这里书写这个词条的故事…… 支持 Markdown 与 [[词条引用]]。")}
                        disabled={!state.writable}
                        onChange={(value) =>
                          updateDraft((current) => ({
                            ...current,
                            notes: value,
                          }))
                        }
                        suggestions={state.entities}
                        onResolve={async (value) => {
                          const target =
                            await desktopApi()?.resolve_entity(value);
                          if (target) await selectEntity(target);
                        }}
                      />
                    </section>}

                    <div className="lower-grid">
                      <section className="document-section relation-section">
                        <div className="section-heading">
                          <h2>{translate(language, "关联词条")}</h2>
                          {state.writable && <button
                            className="icon-button compact"
                            title={translate(language, "添加关联")}
                            aria-expanded={showRelationForm}
                            onClick={() => setShowRelationForm((open) => !open)}
                          >
                            <Plus size={15} />
                          </button>}
                        </div>
                        <div className="relation-pills">
                          {draft.relations?.map((relation) => {
                            const target = state.entities.find(
                              (item) => item.id === normalizeEntryId(relation.other_id),
                            );
                            const targetType = target
                              ? typeById(target.type_id)
                              : undefined;
                            return (
                              <motion.button
                                key={relation.id}
                                className="relation-pill"
                                style={{ "--relation-color": target?.color ?? draft.color } as React.CSSProperties}
                                whileHover={{ y: -1 }}
                                onPointerEnter={(event) => {
                                  if (event.pointerType === "touch") return;
                                  const bounds = event.currentTarget.getBoundingClientRect();
                                  setRelationPreview({
                                    entityId: draft.id,
                                    name: relation.other_name,
                                    summary: target?.summary ||
                                      (targetType ? displayTypeName(language, targetType) : translate(language, "词条")),
                                    left: Math.min(bounds.left, window.innerWidth - 248),
                                    bottom: window.innerHeight - bounds.top + 7,
                                  });
                                }}
                                onPointerLeave={() => setRelationPreview(null)}
                                onClick={() => void loadEntity(relation.other_id)}
                              >
                                <span
                                  className="entity-dot"
                                  style={{
                                    background: target?.color ?? "#7C3AED",
                                  }}
                                />
                                <span>{relation.other_name}</span>
                                <span className="relation-label">
                                  {relation.display_label}
                                </span>
                                {state.writable && (
                                  <span
                                    className="pill-remove"
                                    role="button"
                                    title={translate(language, "删除关联")}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void removeRelation(relation.id);
                                    }}
                                  >
                                    <X size={12} />
                                  </span>
                                )}
                              </motion.button>
                            );
                          })}
                          {!draft.relations?.length && (
                            <span className="empty-inline">{translate(language, "尚无关联")}</span>
                          )}
                        </div>
                        <AnimatePresence initial={false}>
                          {showRelationForm && state.writable && (
                            <motion.form
                              className="relation-form"
                              onSubmit={(event) => void addRelation(event)}
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: "auto" }}
                              exit={{ opacity: 0, height: 0 }}
                            >
                              <Dropdown
                                label={translate(language, "关联词条")}
                                placeholder={translate(language, "选择关联词条")}
                                value={relationValues.target_id}
                                options={state.entities
                                  .filter((entity) => entity.id !== draft.id)
                                  .map((entity) => ({
                                    value: entity.id,
                                    label: entity.name,
                                  }))}
                                onChange={(target_id) =>
                                  setRelationValues((value) => ({
                                    ...value,
                                    target_id,
                                  }))
                                }
                                disabled={!state.writable}
                              />
                              <div className="relation-form-row">
                                <input
                                  value={relationValues.label}
                                  onChange={(event) =>
                                    setRelationValues((value) => ({
                                      ...value,
                                      label: event.target.value,
                                    }))
                                  }
                                  placeholder={translate(language, "关系名称")}
                                  required
                                  disabled={!state.writable}
                                />
                                <input
                                  value={relationValues.reverse_label}
                                  onChange={(event) =>
                                    setRelationValues((value) => ({
                                      ...value,
                                      reverse_label: event.target.value,
                                    }))
                                  }
                                  placeholder={translate(language, "反向名称")}
                                  disabled={!state.writable}
                                />
                              </div>
                              <button
                                className="small-submit"
                                type="submit"
                                disabled={
                                  !relationValues.label.trim() ||
                                  !state.entities.some((entity) =>
                                    entity.id === relationValues.target_id && entity.id !== draft.id,
                                  )
                                }
                              >
                                {translate(language, "保存关联")}
                              </button>
                            </motion.form>
                          )}
                        </AnimatePresence>
                      </section>

                      <section className="document-section timeline-section">
                        <div className="section-heading">
                          <h2>
                            {translate(language, "时间线")}
                            {state.project.era_name.trim() && <span className="entry-era-label">{state.project.era_name}</span>}
                          </h2>
                        </div>
                        <div className="timeline-list">
                          {draft.dates.map((date, index) => (
                            <div className="timeline-item timeline-editor-item" key={date.id ?? index}>
                              <span className="timeline-node" />
                              {state.writable ? <div className="timeline-date-edit-grid">
                                <input
                                  aria-label={translate(language, "事件名称")}
                                  value={date.label ?? ""}
                                  placeholder={translate(language, "事件名称")}
                                  disabled={!state.writable}
                                  onChange={(event) =>
                                    updateDraft((current) => ({
                                      ...current,
                                      dates: current.dates.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? { ...item, label: event.target.value }
                                          : item,
                                      ),
                                    }))
                                  }
                                />
                                <DatePrecisionEditor
                                  value={date}
                                  language={language}
                                  disabled={!state.writable}
                                  onIssue={showIssueToast}
                                  onChange={(value) =>
                                    updateDraft((current) => ({
                                      ...current,
                                      dates: current.dates.map((item, itemIndex) =>
                                        itemIndex === index ? { ...item, ...value } : item,
                                      ),
                                    }))
                                  }
                                />
                                  <button
                                    className="icon-button compact"
                                    title={translate(language, "删除时间节点")}
                                    onClick={() =>
                                      updateDraft((current) => ({
                                        ...current,
                                        dates: current.dates.filter(
                                          (_, itemIndex) => itemIndex !== index,
                                        ),
                                      }))
                                    }
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                <textarea
                                  className="timeline-description-input"
                                  aria-label={translate(language, "事件具体说明")}
                                  value={date.description ?? ""}
                                  placeholder={translate(language, "事件具体说明")}
                                  rows={2}
                                  disabled={!state.writable}
                                  onChange={(event) =>
                                    updateDraft((current) => ({
                                      ...current,
                                      dates: current.dates.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? { ...item, description: event.target.value }
                                          : item,
                                      ),
                                    }))
                                  }
                                />
                              </div> : (
                                <div className="entry-date-reading">
                                  <span>{formatWorldDate(date, "", language)}</span>
                                  <strong>{date.label?.trim() || translate(language, "历史节点")}</strong>
                                  {date.description?.trim() && <p>{date.description}</p>}
                                </div>
                              )}
                            </div>
                          ))}
                          {!draft.dates.length && (
                            <span className="empty-inline">{translate(language, "暂无纪年节点")}</span>
                          )}
                        </div>
                        {state.writable && !showDateForm && (
                          <button type="button" className="entry-add-date-trigger" aria-expanded={false}
                            onClick={() => setShowDateForm(true)}>
                            <Plus size={14} />{translate(language, "添加时间节点")}
                          </button>
                        )}
                        <AnimatePresence initial={false}>
                        {state.writable && showDateForm && (
                          <motion.form className="date-entry timeline-date-edit-grid"
                            initial={motionEnabled ? { height: 0, opacity: 0 } : false}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={motionEnabled ? { height: 0, opacity: 0, pointerEvents: "none" } : { opacity: 0 }}
                            transition={{ duration: motionEnabled ? 0.2 : 0, ease: [0.22, 1, 0.36, 1] }}
                            onKeyDown={(event) => {
                              if (event.key !== "Escape") return;
                              event.stopPropagation();
                              cancelDate();
                            }}
                            onSubmit={(event) => { event.preventDefault(); addDate(); }}>
                            <div className="timeline-new-date-heading">
                              <input
                                autoFocus
                                value={newDate.label}
                                aria-label={translate(language, "节点名称")}
                                onChange={(event) =>
                                  setNewDate((value) => ({
                                    ...value,
                                    label: event.target.value,
                                  }))
                                }
                                placeholder={translate(language, "节点名称")}
                              />
                            </div>
                            <DatePrecisionEditor
                              value={{
                                year: newDate.year ? Number(newDate.year) : null,
                                date_value: newDate.date_value,
                                precision: newDate.precision,
                              }}
                              language={language}
                              disabled={!state.writable}
                              onIssue={showIssueToast}
                              onChange={(value) =>
                                setNewDate((current) => ({
                                  ...current,
                                  year: value.year == null ? "" : String(value.year),
                                  date_value: value.date_value ?? null,
                                  precision: value.precision ?? "year",
                                }))
                              }
                            />
                            <textarea
                              className="new-date-description timeline-new-date-description"
                              aria-label={translate(language, "事件具体说明")}
                              value={newDate.description}
                              onChange={(event) =>
                                setNewDate((value) => ({
                                  ...value,
                                  description: event.target.value,
                                }))
                              }
                              placeholder={translate(language, "事件具体说明")}
                              rows={2}
                            />
                            <div className="entry-date-actions">
                              <button type="button" className="secondary-button" onClick={cancelDate}>
                                {translate(language, "取消")}
                              </button>
                              <button type="submit" className="primary-button" disabled={!newDate.year}>
                                {translate(language, "确认添加")}
                              </button>
                            </div>
                          </motion.form>
                        )}
                        </AnimatePresence>
                      </section>
                    </div>

                    </ViewFade>}
                    </AnimatePresence>
                    </div>
                  </div>
                </article>
              </ElasticScroll>
            </div>
            {!draft && !loadingEntry && (selectedId ? (
              <section className="entry-status welcome-state compact-welcome">
                <h1>{translate(language, "无法打开此词条")}</h1>
                <p>{translate(language, "词条可能已被删除，或暂时无法加载。")}</p>
                <button className="secondary-button" onClick={() => void loadEntity(selectedId)}>
                  {translate(language, "重试")}
                </button>
              </section>
            ) : (
              <section className="entry-status welcome-state compact-welcome">
                <div className="welcome-glyph">
                  <BookOpen size={23} />
                </div>
                <h1>{translate(language, "选择一个词条")}</h1>
                <p>{translate(language, "从左侧分类中打开一条设定，或创建新词条。")}</p>
              </section>
            ))}
          </div>
          )}
        </ViewFade>
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {inspectorOpen &&
            activeView === "entries" &&
            state.project &&
            (draft || loadingEntry) && (
              <motion.aside
                className="inspector"
                aria-busy={loadingEntry}
                initial={{ width: 0 }}
                animate={{ width: 254 }}
                exit={{ width: 0 }}
                transition={{ type: "spring", stiffness: 340, damping: 38 }}
              >
                <div className="inspector-header">
                  <span>{translate(language, "检视器")}</span>
                  <div className="flex items-center gap-1">
                    <button
                      className="icon-button compact"
                      title={translate(language, "关闭检视栏")}
                      onClick={() => setInspectorOpen(false)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
                {draft && <>
                <section className="inspector-section">
                  <div className="inspector-heading">
                    <Link2 size={14} />
                    <span>{translate(language, "反向引用")}</span>
                    <span className="count-badge">
                      {draft.backlinks?.length ?? 0}
                    </span>
                  </div>
                  <div className="backlink-list">
                    {draft.backlinks?.map((item) => (
                      <button
                        className="backlink-row"
                        key={item.id}
                        onClick={() => {
                          const entity = state.entities.find(
                            (value) => value.id === item.id,
                          );
                          if (entity) void selectEntity(entity);
                        }}
                      >
                        <span
                          className="entity-dot"
                          style={{ background: item.color }}
                        />
                        {item.name}
                        <ChevronRight size={13} />
                      </button>
                    ))}
                    {!draft.backlinks?.length && (
                      <p className="inspector-empty">{translate(language, "没有词条引用此处")}</p>
                    )}
                  </div>
                </section>
                <section className="inspector-section history-section">
                  <button
                    className="inspector-heading history-heading"
                    aria-expanded={historyOpen}
                    onClick={() => setHistoryOpen((open) => !open)}
                  >
                    <History size={14} />
                    <span>{translate(language, "编辑历史")}</span>
                    <span className="count-badge">{history.length}</span>
                    <ChevronDown size={13} />
                  </button>
                  <AnimatePresence initial={false}>
                    {historyOpen && (
                      <motion.div
                        className="history-list"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 340, damping: 34 }}
                      >
                        {history.map((entry) => (
                          <button
                            className="history-entry"
                            key={entry.id}
                            disabled={!state.writable}
                            title={
                              state.writable
                                ? `${translate(language, "回退到版本")} ${entry.version}`
                                : translate(language, "只读模式下无法回退历史版本")
                            }
                            onClick={() => void restoreVersion(entry.version)}
                          >
                            <span className="history-entry-top">
                              <strong>{translate(language, "版本")} {entry.version}</strong>
                              <time>{formatTimestamp(entry.changed_at)}</time>
                            </span>
                            <span className="history-description">
                              {entry.description || entry.change_type}
                            </span>
                          </button>
                        ))}
                        {!history.length && (
                          <p className="inspector-empty">{translate(language, "暂无编辑记录")}</p>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
                <section className="inspector-section entity-info">
                  <div className="inspector-heading">
                    <Sparkles size={14} />
                    <span>{translate(language, "词条信息")}</span>
                  </div>
                  <div className="info-row">
                    <span>{translate(language, "类型")}</span>
                    <span>{draft.type ? displayTypeName(language, draft.type) : ""}</span>
                  </div>
                  <div className="info-row">
                    <span>{translate(language, "颜色")}</span>
                    <ColorPicker
                      language={language}
                      value={draft.color}
                      disabled={!state.writable}
                      onChange={(color) =>
                        updateDraft((current) => ({ ...current, color }))
                      }
                    />
                  </div>
                  <div className="info-row">
                    <span>{translate(language, "属性数")}</span>
                    <span>{populatedProperties}</span>
                  </div>
                  <dl className="inspector-metadata">
                    <div><dt>UUID</dt><dd><code>{formatUuid(draft.id)}</code></dd></div>
                    <div><dt>{translate(language, "创建于")}</dt><dd>{draft.created_at
                      ? <time dateTime={draft.created_at}>{formatTimestamp(draft.created_at)}</time> : "—"}</dd></div>
                    <div><dt>{translate(language, "更新于")}</dt><dd>{draft.updated_at
                      ? <time dateTime={draft.updated_at}>{formatTimestamp(draft.updated_at)}</time> : "—"}</dd></div>
                  </dl>
                </section>
                </>}
                <div className="inspector-bottom">
                  <span className="inspector-status-dot" />
                  {translate(language, "本地 SQLite 资料库")}
                </div>
              </motion.aside>
            )}
        </AnimatePresence>
      </div>

      {!sidebarOpen && <LibraryGooMenu trigger={libraryTrigger} point={gooPoint}
        close={closeGooMenu} actions={libraryActions} motionEnabled={motionEnabled}
        label={translate(language, "资料库菜单")} />}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            className={`context-menu glass-menu${contextMenu.kind === "library" ? " dynamic-library-menu" : ""}`}
            role={contextMenu.kind === "library" ? "menu" : undefined}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            {...(contextMenu.kind === "library"
              ? menuReveal(motionEnabled)
              : { ...glassSlide(3), transition: { duration: 0.14 } })}
            onClick={(event) => {
              event.stopPropagation();
              if ((event.target as Element).closest("button"))
                setContextMenu(null);
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            {contextMenu.kind === "library" ? (
              libraryActions.map(({ icon: Icon, label, run, disabled }) => (
                <motion.button key={label} type="button" role="menuitem" disabled={disabled}
                  whileHover={motionEnabled ? { x: 2 } : undefined}
                  transition={{ type: "spring", stiffness: 500, damping: 31 }} onClick={run}>
                  <Icon size={14} />
                  {label}
                </motion.button>
              ))
            ) : contextMenu.kind === "type" ? (
              (() => {
                const type = state.types.find(
                  (item) => item.id === contextMenu.id,
                );
                if (!type) return null;
                return (
                  <>
                    <button
                      disabled={changingReadOnly || (!state.writable && !state.read_only)}
                      onClick={() => void createEntity(type)}
                    >
                      <Plus size={14} />
                      {translate(language, "新建词条")}
                    </button>
                    <button
                      onClick={() => {
                        setSettingsTab("types");
                        setSettingsTypeId(type.id);
                        setContextMenu(null);
                        void navigateTo("settings");
                      }}
                    >
                      <Settings2 size={14} />
                      {translate(language, "管理类型与字段")}
                    </button>
                    <button
                      disabled={!state.writable || type.is_builtin}
                      onClick={() => void renameType(type.id)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      {translate(language, "重命名类型")}
                    </button>
                    <button
                      className="danger-menu-item"
                      disabled={!state.writable || type.is_builtin}
                      onClick={() => void deleteType(type.id)}
                    >
                      <Trash2 size={14} />
                      {translate(language, "删除类型")}
                    </button>
                  </>
                );
              })()
            ) : (
              (() => {
                const entity = state.entities.find(
                  (item) => item.id === contextMenu.id,
                );
                if (!entity) return null;
                return (
                  <>
                    <button onClick={() => void selectEntity(entity)}>
                      <BookOpen size={14} />
                      {translate(language, "打开词条")}
                    </button>
                    <button
                      disabled={!state.writable}
                      onClick={() => void renameEntity(entity.id)}
                    >
                      <Pencil size={14} />
                      {translate(language, "重命名词条")}
                    </button>
                    <button
                      className="danger-menu-item"
                      disabled={!state.writable}
                      onClick={() => void removeEntity(entity.id, entity.name)}
                    >
                      <Trash2 size={14} />
                      {translate(language, "删除词条")}
                    </button>
                  </>
                );
              })()
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {paletteOpen && (
          <motion.div
            className="modal-scrim"
            initial={{ ...glassFade.initial, opacity: 0 }}
            animate={{ ...glassFade.animate, opacity: 1 }}
            exit={{ ...glassFade.exit, opacity: 0 }}
            transition={{ duration: 0.05, ease: [0.22, 1, 0.36, 1] }}
            onMouseDown={() => setPaletteOpen(false)}
          >
            <motion.div
              {...paletteModal}
              aria-label={translate(language, "搜索词条")}
              className="command-palette"
              {...glassSlide(8)}
              exit={{
                ...glassFade.exit,
                opacity: 0,
                scale: 0.985,
                borderColor: "transparent",
                boxShadow: "none",
                marginTop: 0,
                marginBottom: 0,
              }}
              transition={{ duration: 0.05, ease: [0.22, 1, 0.36, 1] }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              {paletteOpen && <Glass className="optical-surface optical-overlay" aria-hidden="true" />}
              <div className="palette-search">
                <Search size={18} />
                <input
                  data-initial-focus
                  aria-label={translate(language, "搜索词条")}
                  value={paletteQuery}
                  onChange={(event) => {
                    setPaletteQuery(event.target.value);
                    setPaletteIndex(0);
                    setPaletteNoMatch(false);
                  }}
                  onKeyDown={onPaletteKeyDown}
                  placeholder={translate(language, "搜索词条或跳转到…")}
                />
                <kbd>ESC</kbd>
              </div>
              <div className="palette-label">
                {translate(language, "词条")} <span>{paletteItems.length > visibleItems.length ? visibleItems.length + " / " : ""}{paletteItems.length}</span>
              </div>
              <div ref={paletteList} className="palette-results">
                {visibleItems.map((entity, index) => {
                  const type = typeById(entity.type_id);
                  return (
                    <button
                      key={entity.id}
                      className={`palette-result ${activeIndex === index ? "highlighted" : ""}`}
                      onPointerMove={() => setPaletteIndex(index)}
                      onFocus={() => setPaletteIndex(index)}
                      onClick={() => {
                        void selectEntity(entity);
                        setPaletteOpen(false);
                      }}
                    >
                      <span
                        className="palette-type-icon"
                        style={{ color: entity.color }}
                      >
                        {type && <TypeIcon type={type} size={16} />}
                      </span>
                      <span className="palette-result-copy">
                        <strong>{entity.name}</strong>
                        <small>{entity.summary || (type ? displayTypeName(language, type) : "")}</small>
                      </span>
                      <span className="result-category">{type ? displayTypeName(language, type) : ""}</span>
                    </button>
                  );
                })}
                {!paletteItems.length && (
                  <div
                    className={`palette-empty ${paletteNoMatch ? "palette-no-match" : ""}`}
                    role={paletteNoMatch ? "alert" : undefined}
                  >
                    {translate(language, paletteNoMatch ? "未找到匹配内容" : "没有匹配的词条")}
                  </div>
                )}
              </div>
              <div className="palette-footer">
                <span>
                  <kbd>↑</kbd>
                  <kbd>↓</kbd>{translate(language, "选择")}
                </span>
                <span>
                  <kbd>↵</kbd>{translate(language, "打开")}
                </span>
                <span>
                  <kbd>ESC</kbd>{translate(language, "关闭")}
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {typeCreateOpen && (
          <div
            className="modal-scrim"
            onMouseDown={closeTypeCreate}
          >
            <motion.form
              className="create-dialog"
              {...typeModal}
              aria-label={translate(language, "新建词条类型")}
              onSubmit={(event) => void submitCreateType(event)}
              initial={glassSlide(8).initial}
              animate={glassSlide(8).animate}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <Glass className="optical-surface optical-overlay" aria-hidden="true" />
              <div className="dialog-heading">
                <div>
                  <span className="section-kicker">{translate(language, "词条结构")}</span>
                  <h2>{translate(language, "新建词条类型")}</h2>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  title={translate(language, "关闭")}
                  onClick={closeTypeCreate}
                >
                  <X size={16} />
                </button>
              </div>
              <label>
                {translate(language, "类型名称")}
                <input
                  data-initial-focus
                  value={typeCreateValues.name}
                  onChange={(event) =>
                    setTypeCreateValues((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder={translate(language, "例如：魔法体系")}
                  required
                />
              </label>
              <label className="type-create-icon-field">
                {translate(language, "类型图标")}
                <TypeIconPicker
                  value={typeCreateValues.icon}
                  language={language}
                  onChange={(icon) =>
                    setTypeCreateValues((current) => ({ ...current, icon }))
                  }
                />
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeTypeCreate}
                >
                  {translate(language, "取消")}
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={typeCreateSubmitting}
                >
                  <Plus size={15} />
                {translate(language, typeCreateSubmitting ? "创建中" : "创建类型")}
                </button>
              </div>
            </motion.form>
          </div>
      )}

      <AnimatePresence>
        {createOpen && (
          <motion.div
            className="modal-scrim"
            {...glassFade}
            onMouseDown={() => setCreateOpen(false)}
          >
            <motion.form
              className="create-dialog"
              {...projectModal}
              aria-labelledby="create-project-title"
              onSubmit={(event) => void createProject(event)}
              {...glassSlide(8)}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <Glass className="optical-surface optical-overlay" aria-hidden="true" />
              <div className="dialog-heading">
                <div>
                  <span className="section-kicker">{translate(language, "本地资料库")}</span>
                  <h2 id="create-project-title">{language === "en" ? "Create a New World" : "新建世界"}</h2>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  title={translate(language, "关闭")}
                  onClick={() => setCreateOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <label>
                {translate(language, "资料库名称")}
                <input
                  data-initial-focus
                  value={createValues.name}
                  onChange={(event) =>
                    setCreateValues((value) => ({
                      ...value,
                      name: event.target.value,
                    }))
                  }
                  placeholder={translate(language, "例如：星环纪事")}
                  required
                />
              </label>
              <label>
                {language === "en" ? "Calendar Era" : "纪年法名称"}
                <input
                  value={createValues.era_name}
                  placeholder={language === "en" ? "e.g. Era of the First Dawn" : "例如：泰拉纪元"}
                  onChange={(event) =>
                    setCreateValues((value) => ({
                      ...value,
                      era_name: event.target.value,
                    }))
                  }
                  required
                />
              </label>
              <label>
                {translate(language, "作者")}
                <input
                  value={createValues.author}
                  onChange={(event) =>
                    setCreateValues((value) => ({
                      ...value,
                      author: event.target.value,
                    }))
                  }
                  placeholder={translate(language, "可选")}
                />
              </label>
              <label>
                {translate(language, "说明")}
                <textarea
                  value={createValues.description}
                  onChange={(event) =>
                    setCreateValues((value) => ({
                      ...value,
                      description: event.target.value,
                    }))
                  }
                  placeholder={translate(language, "可选")}
                  rows={2}
                />
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setCreateOpen(false)}
                >
                  {translate(language, "取消")}
                </button>
                <button type="submit" className="primary-button">
                  <Plus size={15} />
                  {translate(language, "选择位置并创建")}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {relationPreview && activeView === "entries" && relationPreview.entityId === draft?.id && (
          <motion.div className="relation-preview" {...glassSlide(3)}
            transition={{ duration: 0.14 }}
            style={{ left: relationPreview.left, bottom: relationPreview.bottom }}
          >
            <strong>{relationPreview.name}</strong>
            <small>{relationPreview.summary}</small>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {statusToast && (
          <motion.div
            key={statusToast.key}
            className={`status-toast glass-menu ${statusToast.kind}`}
            role="status"
            {...glassSlide(18)}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {statusToast.kind === "success" ? (
                <motion.path
                  d="m5 12.5 4.5 4.5L19 7"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.34, ease: "easeOut" }}
                />
              ) : (
                <motion.path
                  d="m7 7 10 10M17 7 7 17"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.24, ease: "easeOut" }}
                />
              )}
            </svg>
            <span>{statusToast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type DateParts = {
  year?: number | null;
  date_value?: string | null;
  precision?: string;
};

function readDateParts(value: DateParts | string | null | undefined): DateParts {
  const stored = typeof value === "string" ? value : value?.date_value ?? "";
  const match = stored.match(/^([+-]?\d{1,6})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  const fallbackYear = typeof value === "object" && value ? value.year : null;
  if (!match)
    return {
      year: fallbackYear ?? null,
      date_value: null,
      precision: "year",
    };
  const year = Number(match[1]);
  const month = match[2];
  const day = match[3];
  return {
    year,
    date_value: month ? `${match[1]}-${month}${day ? `-${day}` : ""}` : null,
    precision: day ? "day" : month ? "month" : "year",
  };
}

function dateYearText(year: number) {
  const digits = String(Math.abs(year)).padStart(4, "0");
  return year < 0 ? `-${digits}` : digits;
}

function dateValue(year: number | null, month: number | null, day: number | null) {
  if (year === null) return { year: null, date_value: null, precision: "year" };
  const yearText = dateYearText(year);
  if (month === null) return { year, date_value: null, precision: "year" };
  const monthText = String(month).padStart(2, "0");
  if (day === null)
    return { year, date_value: `${yearText}-${monthText}`, precision: "month" };
  return {
    year,
    date_value: `${yearText}-${monthText}-${String(day).padStart(2, "0")}`,
    precision: "day",
  };
}

function daysInWorldMonth(year: number, month: number) {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function DatePrecisionEditor({
  value,
  disabled,
  language,
  onChange,
  onIssue,
}: {
  value: DateParts;
  disabled: boolean;
  language: Language;
  onChange: (value: DateParts) => void;
  onIssue: (message: string) => void;
}) {
  const parsed = readDateParts(value);
  const year = parsed.year ?? null;
  const components = parsed.date_value?.match(/^[+-]?\d{1,6}-(\d{2})(?:-(\d{2}))?$/);
  const month = components ? Number(components[1]) : null;
  const day = components?.[2] ? Number(components[2]) : null;
  const days = year !== null && month !== null
    ? daysInWorldMonth(year, month)
    : 31;

  const write = (year: number | null, nextMonth: number | null, nextDay: number | null) =>
    onChange(dateValue(year, nextMonth, nextDay));

  return (
    <div className="world-date-editor" role="group" aria-label={translate(language, "日期精度")}>
      <input
        aria-label={translate(language, "年份")}
        type="number"
        inputMode="numeric"
        min={-999999}
        max={999999}
        value={year ?? ""}
        placeholder={translate(language, "年")}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value;
          if (!raw) {
            write(null, null, null);
            return;
          }
          const year = Number(raw);
          if (!Number.isInteger(year) || Math.abs(year) > 999999) {
            onIssue("年份需为 -999999 至 999999 之间的整数");
            return;
          }
          let nextDay = day;
          if (month !== null && day !== null && day > daysInWorldMonth(year, month)) {
            nextDay = null;
            onIssue("该年份的公历日期无效，已清除日字段");
          }
          write(year, month, nextDay);
        }}
      />
      <select
        aria-label={translate(language, "月份")}
        value={month ?? ""}
        disabled={disabled}
        onChange={(event) => {
          if (year === null) {
            onIssue("请先填写年份，再选择月份");
            return;
          }
          const nextMonth = event.target.value ? Number(event.target.value) : null;
          let nextDay = nextMonth === month ? day : null;
          if (nextMonth !== null && day !== null && day > daysInWorldMonth(year, nextMonth)) {
            nextDay = null;
            onIssue("该月份没有这一天，已清除日字段");
          }
          write(year, nextMonth, nextDay);
        }}
      >
        <option value="">{translate(language, "月")}</option>
        {Array.from({ length: 12 }, (_, index) => index + 1).map((item) => (
          <option value={item} key={item}>{item} {translate(language, "月")}</option>
        ))}
      </select>
      <select
        aria-label={translate(language, "日")}
        value={day ?? ""}
        disabled={disabled}
        onChange={(event) => {
          if (year === null || month === null) {
            onIssue(year === null ? "请先填写年份，再选择日期" : "请先填写月份，再选择日期");
            return;
          }
          const nextDay = event.target.value ? Number(event.target.value) : null;
          if (nextDay !== null && (nextDay < 1 || nextDay > daysInWorldMonth(year, month))) {
            onIssue("该日期不符合公历大小月或闰年规则");
            return;
          }
          write(year, month, nextDay);
        }}
      >
        <option value="">{translate(language, "日")}</option>
        {Array.from({ length: days }, (_, index) => index + 1).map((item) => (
          <option value={item} key={item}>{item} {translate(language, "日")}</option>
        ))}
      </select>
    </div>
  );
}

function WorldDateInput({
  value,
  disabled,
  language,
  onChange,
  onIssue,
}: {
  value: unknown;
  disabled: boolean;
  language: Language;
  onChange: (value: unknown) => void;
  onIssue: (message: string) => void;
}) {
  const parsed = readDateParts(typeof value === "string" ? value : value as DateParts | null);
  return (
    <DatePrecisionEditor
      value={parsed}
      disabled={disabled}
      language={language}
      onIssue={onIssue}
      onChange={(next) =>
        onChange(next.date_value ?? (next.year == null ? "" : dateYearText(next.year)))
      }
    />
  );
}

function PropertyEditor({
  field,
  value,
  language,
  disabled,
  entities,
  onIssue,
  allowEmpty = true,
  onChange,
}: {
  field: FieldDefinition;
  value: unknown;
  language: Language;
  disabled: boolean;
  entities: EntitySummary[];
  onIssue: (message: string) => void;
  allowEmpty?: boolean;
  onChange: (value: unknown) => void;
}) {
  const textValue = value === null || value === undefined ? "" : String(value);
  const label = displayFieldName(language, field);
  const fieldType = field.field_type;
  const entityReference = ["entity", "entity_ref", "entity_reference", "entity_refs", "entity_list", "multi_entity"].includes(fieldType);
  const isChoice = ["choice", "select", "multiselect"].includes(fieldType);
  const isBoolean = ["boolean", "bool"].includes(fieldType);
  let control: React.ReactNode;
  if (disabled) {
    const format = (item: unknown): string => {
      if (entityReference) return entities.find((entity) => entity.id === normalizeEntryId(String(item)))?.name ?? String(item);
      if (isBoolean) return translate(language, item ? "是" : "否");
      if (fieldType === "date" && typeof item === "string") {
        return formatWorldDate({ date_kind: "custom", date_value: item }, "", language);
      }
      if (isChoice) return String(displayFieldValue(language, field, item));
      return typeof item === "object" ? JSON.stringify(item) : String(item);
    };
    control = <div className="property-reading-value">{Array.isArray(value) ? value.map(format).join(" · ") : format(value)}</div>;
  } else if (["choice", "select"].includes(field.field_type)) {
    control = (
      <Dropdown
        label={displayFieldName(language, field)}
        placeholder={translate(language, allowEmpty ? "未设置" : "请选择地点类别")}
        value={textValue}
        onChange={(value) => onChange(value || undefined)}
        disabled={disabled}
        options={[
          ...(allowEmpty ? [{ value: "", label: translate(language, "未设置") }] : []),
          ...field.options.map((option) => ({ value: option, label: field.protected ? displayFieldValue(language, field, option) as string : option })),
        ]}
      />
    );
  } else if (field.field_type === "boolean" || field.field_type === "bool") {
    control = (
      <label className="toggle-control">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
        />
        <span>{translate(language, value ? "是" : "否")}</span>
      </label>
    );
  } else if (field.field_type === "date") {
    control = (
      <WorldDateInput
        value={value}
        disabled={disabled}
        language={language}
        onIssue={onIssue}
        onChange={onChange}
      />
    );
  } else if (
    ["entity_refs", "entity_list", "multi_entity", "multiselect"].includes(
      field.field_type,
    )
  ) {
    const options =
      field.field_type === "multiselect"
        ? field.options.map((option) => ({ label: option, value: option }))
        : entities.map((entity) => ({ label: entity.name, value: entity.id }));
    control = (
      <Dropdown
        multiple
        label={displayFieldName(language, field)}
        value={Array.isArray(value) ? value.map(String) : []}
        onChange={onChange}
        options={options}
        disabled={disabled}
      />
    );
  } else if (
    ["entity", "entity_ref", "entity_reference"].includes(field.field_type)
  ) {
    control = (
      <Dropdown
        label={displayFieldName(language, field)}
        value={textValue}
        onChange={(value) => onChange(value || undefined)}
        options={[
          { label: translate(language, "未设置"), value: "" },
          ...entities.map((entity) => ({
            label: entity.name,
            value: entity.id,
          })),
        ]}
        disabled={disabled}
      />
    );
  } else if (field.field_type === "textarea" || field.field_type === "json") {
    control = (
      <textarea
        aria-label={label}
        value={textValue}
        onChange={(event) => onChange(event.target.value)}
        placeholder={translate(language, "未设置")}
        disabled={disabled}
        rows={1}
      />
    );
  } else {
    const integer =
      field.field_type === "integer" || field.field_type === "int";
    const numeric =
      integer || field.field_type === "number" || field.field_type === "float";
    control = (
      <input
        aria-label={label}
        type={numeric ? "number" : "text"}
        step={integer ? "1" : "any"}
        value={textValue}
        onChange={(event) =>
          onChange(
            numeric && event.target.value
              ? Number(event.target.value)
              : event.target.value,
          )
        }
        placeholder={translate(language, "未设置")}
        disabled={disabled}
      />
    );
  }
  return (
    <div className="property-cell">
      <span className="property-key">
        <span title={label}>{label}{!disabled && field.required && <i className="required-mark">*</i>}</span>
      </span>
      {control}
    </div>
  );
}

function EditableText({
  kind,
  language,
  value,
  placeholder,
  disabled,
  onChange,
  onResolve,
  suggestions = [],
}: {
  kind: "title" | "summary" | "notes";
  language: Language;
  value: string;
  placeholder: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onResolve?: (value: string) => Promise<void>;
  suggestions?: EntitySummary[];
}) {
  const [editing, setEditing] = useState(false);
  const [completion, setCompletion] = useState<{
    start: number;
    cursor: number;
    query: string;
    index: number;
    x: number;
    y: number;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (disabled) setEditing(false);
  }, [disabled]);
  const isMultiline = kind === "notes";
  const editClass =
    kind === "title"
      ? "title-input"
      : kind === "summary"
        ? "summary-input"
        : "notes-editor";
  const Component = kind === "title" ? "h1" : kind === "summary" ? "p" : "div";
  if (kind !== "title" && disabled && !value.trim()) return null;
  const candidates = completion
    ? suggestions
        .filter((entity) =>
          `${entity.name} ${entity.summary}`
            .toLocaleLowerCase()
            .includes(completion.query.toLocaleLowerCase()),
        )
        .slice(0, 7)
    : [];

  const updateCompletion = (
    textarea: HTMLTextAreaElement,
    text: string,
    cursor: number,
  ) => {
    if (kind !== "notes" || disabled) return setCompletion(null);
    const match = text.slice(0, cursor).match(/(\[\[|@)([^\s\[\]]*)$/);
    if (!match) return setCompletion(null);
    const caret = getTextareaCaret(textarea, cursor);
    setCompletion((current) => ({
      start: cursor - match[0].length,
      cursor,
      query: match[2],
      index: current?.query === match[2] ? current.index : 0,
      x: Math.max(8, Math.min(caret.x, window.innerWidth - 250)),
      y: Math.max(8, Math.min(caret.y + 18, window.innerHeight - 238)),
    }));
  };

  const insertCandidate = (candidate: EntitySummary) => {
    if (!completion) return;
    const insertion = `[[${candidate.name}]]`;
    const next =
      value.slice(0, completion.start) +
      insertion +
      value.slice(completion.cursor);
    const nextCursor = completion.start + insertion.length;
    setCompletion(null);
    onChange(next);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  if (editing && !disabled) {
    const common = {
      autoFocus: true,
      className: editClass,
      value,
      placeholder,
      disabled,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => onChange(event.target.value),
      onBlur: () => setEditing(false),
      onKeyDown: (
        event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        if (
          event.key === "Escape" ||
          (kind !== "notes" && event.key === "Enter")
        ) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      },
    };
    if (isMultiline) {
      const shell = document.querySelector(".app-shell");
      return (
        <>
          <textarea
            {...common}
            ref={textareaRef}
            rows={8}
            onChange={(event) => {
              onChange(event.target.value);
              updateCompletion(
                event.currentTarget,
                event.target.value,
                event.currentTarget.selectionStart,
              );
            }}
            onBlur={() => {
              setCompletion(null);
              setEditing(false);
            }}
            onClick={(event) =>
              updateCompletion(
                event.currentTarget,
                event.currentTarget.value,
                event.currentTarget.selectionStart,
              )
            }
            onKeyUp={(event) => {
              if (!completion || !event.key.startsWith("Arrow"))
                updateCompletion(
                  event.currentTarget,
                  event.currentTarget.value,
                  event.currentTarget.selectionStart,
                );
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (completion && candidates.length) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setCompletion((current) =>
                    current
                      ? {
                          ...current,
                          index:
                            (current.index +
                              (event.key === "ArrowDown" ? 1 : -1) +
                              candidates.length) %
                            candidates.length,
                        }
                      : null,
                  );
                  return;
                }
                if (event.key === "Tab" || event.key === "Enter") {
                  event.preventDefault();
                  insertCandidate(candidates[completion.index]);
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setCompletion(null);
                  return;
                }
              }
              if (event.key === "Escape") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
          {shell && completion && candidates.length > 0 &&
            createPortal(
              <motion.div
                className="mention-suggestions glass-menu"
                role="listbox"
                aria-label={translate(language, "词条引用候选")}
                style={{ left: completion.x, top: completion.y }}
                {...glassSlide(4)}
                transition={{ duration: 0.14 }}
                onMouseDown={(event) => event.preventDefault()}
              >
                {candidates.map((candidate, index) => (
                  <button
                    key={candidate.id}
                    type="button"
                    role="option"
                    aria-selected={completion.index === index}
                    onMouseEnter={() =>
                      setCompletion((current) =>
                        current ? { ...current, index } : null,
                      )
                    }
                    onClick={() => insertCandidate(candidate)}
                  >
                    <span className="entity-dot" style={{ background: candidate.color }} />
                    <span>{candidate.name}</span>
                    <small>{candidate.summary}</small>
                  </button>
                ))}
              </motion.div>,
              shell,
            )}
        </>
      );
    }
    return (
      <input {...common} />
    );
  }

  return (
    <Component
      className={`editable-view ${kind}-view`}
      onClick={(event: React.MouseEvent<HTMLElement>) => {
        const clickedLink = (event.target as HTMLElement).closest("a");
        if (!disabled && !clickedLink) setEditing(true);
      }}
    >
      {kind === "notes" && value ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          disallowedElements={["img"]}
          components={{
            a: ({ href, children }) => (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  if (href?.startsWith("#entry:"))
                    void onResolve?.(decodeURIComponent(href.slice(7)));
                }}
              >
                {children}
              </a>
            ),
          }}
        >
          {value.replace(
            /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
            (_, target: string, label: string | undefined) =>
              `[${label || target}](#entry:${encodeURIComponent(target.trim())})`,
          )}
        </ReactMarkdown>
      ) : (
        value || <span className="editable-placeholder">{placeholder}</span>
      )}
    </Component>
  );
}

function getTextareaCaret(textarea: HTMLTextAreaElement, cursor: number) {
  const bounds = textarea.getBoundingClientRect();
  const computed = window.getComputedStyle(textarea);
  const mirror = document.createElement("div");
  const marker = document.createElement("span");
  const copiedProperties = [
    "boxSizing",
    "fontFamily",
    "fontSize",
    "fontWeight",
    "fontStyle",
    "letterSpacing",
    "lineHeight",
    "textAlign",
    "textIndent",
    "textTransform",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
    "borderTopWidth",
    "borderRightWidth",
    "borderBottomWidth",
    "borderLeftWidth",
  ] as const;
  mirror.style.position = "fixed";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "break-word";
  mirror.style.width = `${bounds.width}px`;
  for (const property of copiedProperties)
    mirror.style[property] = computed[property];
  mirror.textContent = textarea.value.slice(0, cursor);
  marker.textContent = "\u200b";
  mirror.append(marker);
  document.body.append(mirror);
  const markerBounds = marker.getBoundingClientRect();
  const caret = {
    x: bounds.left + markerBounds.left - textarea.scrollLeft,
    y: bounds.top + markerBounds.top - textarea.scrollTop,
  };
  mirror.remove();
  return caret;
}

function formatUuid(id: string) {
  return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

function normalizeEntryId(id: string) {
  const value = id.trim().toLowerCase();
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
    ? value.replaceAll("-", "")
    : value;
}

function formatTimestamp(value: string) {
  return value.replace("T", " ").replace(/\+00:00$/, " UTC");
}

export default App;
