import { Glass } from "glisse";
import { motionOptions, useMotionPreferences } from "./MotionPreferences";
import SidebarToggle from "./SidebarToggle";
import { useActionDialog } from "./ActionDialog";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import Dropdown from "./Dropdown";
import { TimelineEraPreferences, TimelineModeControl } from "./TimelineModeControl";
import type { TimelineMode } from "./timelinePreferences";
import { viewFadeTransition } from "./glassMotion";
import ViewFade, { sectionFade } from "./ViewFade";
import {
  FolderOpen,
  ListTree,
  CirclePlus,
  Eye,
  EyeOff,
  ExternalLink,
  FileCog,
  Github,
  Plus,
  Clock3,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  desktopApi,
  type EntityType,
  type FieldDefinition,
  type ProjectState,
} from "./api";
import TypeIconPicker, { getTypeIcon } from "./TypeIconPicker";
import { displayFieldName, displayTypeName, translate, type Language } from "./i18n";

const FIELD_TYPES: Record<string, Record<Language, string>> = {
  text: { zh: "单行文本", en: "Text" },
  textarea: { zh: "多行文本", en: "Multiline text" },
  integer: { zh: "整数", en: "Integer" },
  number: { zh: "小数", en: "Decimal" },
  boolean: { zh: "布尔", en: "Yes / No" },
  date: { zh: "日期", en: "Date" },
  choice: { zh: "单选", en: "Single choice" },
  multiselect: { zh: "多选", en: "Multiple choice" },
  json: { zh: "JSON", en: "JSON" },
  entity_ref: { zh: "单词条引用", en: "Entry reference" },
  entity_refs: { zh: "多词条引用", en: "Entry references" },
};

function fieldTypeLabel(language: Language, value: string) {
  return FIELD_TYPES[value]?.[language] ?? value;
}

function SettingReveal({ motionEnabled, children }: { motionEnabled: boolean; children: ReactNode }) {
  const present = useIsPresent();
  const collapsed = { height: 0, opacity: 0 };
  return (
    <motion.div
      className="settings-reveal"
      inert={!present}
      initial={motionEnabled ? collapsed : false}
      animate={{ height: "auto", opacity: 1 }}
      exit={motionEnabled ? collapsed : undefined}
      transition={motionEnabled ? viewFadeTransition : { duration: 0 }}
    >
      {children}
    </motion.div>
  );
}

type FieldDraft = {
  id?: string;
  type_id: string;
  name: string;
  field_type: string;
  required: boolean;
  description: string;
  options: string;
};

const emptyField = (typeId: string): FieldDraft => ({
  type_id: typeId,
  name: "",
  field_type: "text",
  required: false,
  description: "",
  options: "",
});

export default function SettingsView({
  state,
  motionEnabled,
  sidebarOpen,
  onToggleSidebar,
  initialTab,
  initialTypeId,
  onProjectUpdated,
  onChanged,
  onDirtyChange,
  language,
  onLanguageChange,
  onError,
  onSaved,
  timelineMode,
  onTimelineModeChange,
}: {
  state: ProjectState;
  motionEnabled: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  initialTab: "library" | "types";
  initialTypeId: string;
  onProjectUpdated: (state: ProjectState) => void;
  onChanged: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onError: (message: string) => void;
  onSaved: () => void;
  timelineMode: TimelineMode;
  onTimelineModeChange: (mode: TimelineMode) => void;
}) {
  const { settings, active, change, reduced } = useMotionPreferences();
  const actionDialog = useActionDialog();
  const [tab, setTab] = useState<"library" | "types">(initialTab);
  const [project, setProject] = useState(state.project);
  const [types, setTypes] = useState(state.types);
  const [selectedTypeId, setSelectedTypeId] = useState(
    initialTypeId || state.types[0]?.id || "",
  );
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  const [typeName, setTypeName] = useState("");
  const [typeIcon, setTypeIcon] = useState("✦");
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeIcon, setNewTypeIcon] = useState("✦");
  const [fieldDraft, setFieldDraft] = useState<FieldDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMode, setSaveMode] = useState(state.save_mode);
  const [saveInterval, setSaveInterval] = useState<number | "">(state.save_interval);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const fieldEditor = useRef<HTMLFormElement>(null);

  const visibleTypes = types.filter((type) => !type.hidden);
  const hiddenTypes = types.filter((type) => type.hidden);

  const selectedType = types.find((type) => type.id === selectedTypeId);
  const savedField = fields.find((field) => field.id === fieldDraft?.id);
  const hasFieldChanges = fieldDraft !== null && (
    fieldDraft.name !== (savedField?.name ?? "") ||
    fieldDraft.field_type !== (savedField?.field_type ?? "text") ||
    fieldDraft.required !== (savedField?.required ?? false) ||
    fieldDraft.description !== (savedField?.description ?? "") ||
    fieldDraft.options !== (savedField?.options.join(", ") ?? "")
  );
  const hasTypeChanges = selectedType !== undefined && (typeName !== selectedType.name || typeIcon !== selectedType.icon);
  const hasChanges =
    (project !== null && state.project !== null && (
      project.name !== state.project.name ||
      project.era_name !== state.project.era_name ||
      project.author !== state.project.author ||
      project.description !== state.project.description
    )) ||
    saveMode !== state.save_mode ||
    (saveMode === "interval" && saveInterval !== state.save_interval) ||
    hasTypeChanges || newTypeName !== "" || hasFieldChanges;
  useLayoutEffect(() => {
    onDirtyChange(hasChanges);
    return () => onDirtyChange(false);
  }, [hasChanges, onDirtyChange]);

  // Saving a different form returns a fresh copy of the entire ProjectState.
  // Object identity alone must not reset other, still unsaved forms.
  useEffect(() => {
    setProject(state.project);
  }, [state.project?.path, state.project?.name, state.project?.era_name, state.project?.author, state.project?.description]);

  useEffect(() => {
    setSaveMode(state.save_mode);
    setSaveInterval(state.save_interval);
  }, [state.save_interval, state.save_mode]);

  useEffect(() => {
    setTypes(state.types);
    setSelectedTypeId((current) =>
      state.types.some((type) => type.id === current)
        ? current
        : (state.types[0]?.id ?? ""),
    );
  }, [state.types]);

  useLayoutEffect(() => {
    setTypeName(selectedType?.name ?? "");
    setTypeIcon(selectedType?.icon ?? "✦");
  }, [selectedType?.id, selectedType?.name, selectedType?.icon]);

  useLayoutEffect(() => {
    setFieldDraft(selectedType ? emptyField(selectedType.id) : null);
    setFields([]);
    if (!selectedType) return;
    let current = true;
    desktopApi()
      ?.list_fields(selectedType.id)
      .then((items) => {
        if (current) setFields(items);
      })
      .catch((reason: Error) => {
        if (current) onError(reason.message);
      });
    return () => {
      current = false;
    };
  }, [selectedType?.id, onError]);

  if (!project) return null;

  const confirmDiscard = async (message: string) => (await actionDialog({
    title: translate(language, "是否丢弃修改？"),
    message: translate(language, message),
    confirmLabel: translate(language, "放弃修改"),
    danger: true,
  })) !== null;

  const canSwitchType = () => !(hasTypeChanges || hasFieldChanges) ||
    confirmDiscard("切换类型会丢弃当前类型和字段表单的修改。");

  const saveProject = async (event: FormEvent) => {
    event.preventDefault();
    try {
      setSaving(true);
      const next = await desktopApi()?.update_project(project);
      if (next) {
        // The bridge trims whitespace, even if the stored value is unchanged.
        setProject(next.project);
        onProjectUpdated(next);
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const savePolicy = async (event: FormEvent) => {
    event.preventDefault();
    setSavingPolicy(true);
    try {
      const next = await desktopApi()?.update_save_settings(
        saveMode,
        saveMode === "interval" && saveInterval !== "" ? saveInterval : state.save_interval,
      );
      if (next) {
        onProjectUpdated(next);
        onSaved();
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingPolicy(false);
    }
  };

  const saveType = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedType) return;
    try {
      const updated = await desktopApi()?.update_type(
        selectedType.id,
        typeName,
        typeIcon,
      );
      if (updated) {
        setTypeName(updated.name);
        setTypeIcon(updated.icon);
        setTypes((current) =>
          current.map((type) => (type.id === updated.id ? updated : type)),
        );
        await onChanged();
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const createType = async (event: FormEvent) => {
    event.preventDefault();
    if (!(await canSwitchType())) return;
    try {
      const created = await desktopApi()?.create_type(newTypeName, newTypeIcon);
      if (created) {
        setNewTypeName("");
        setTypes((current) => [...current, created]);
        setSelectedTypeId(created.id);
        await onChanged();
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const deleteType = async (type: EntityType) => {
    if (
      type.is_builtin ||
      (await actionDialog({
        title: translate(language, "删除类型"),
        message: language === "en"
          ? `Delete “${displayTypeName(language, type)}” and its field definitions?`
          : `确定删除类型「${type.name}」及其字段定义吗？`,
        confirmLabel: translate(language, "删除"),
        danger: true,
      })) === null
    )
      return;
    try {
      await desktopApi()?.delete_type(type.id);
      const next = types.filter((item) => item.id !== type.id);
      setTypes(next);
      if (selectedTypeId === type.id) setSelectedTypeId(next[0]?.id ?? "");
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const toggleTypeHidden = async (type: EntityType) => {
    try {
      const next = await desktopApi()?.set_type_hidden(type.id, !type.hidden);
      if (next) {
        setTypes(next.types);
        await onChanged();
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const editField = async (field?: FieldDefinition) => {
    if (hasFieldChanges && !(await confirmDiscard("切换字段会丢弃当前字段表单的修改。"))) return;
    fieldEditor.current?.scrollIntoView({ behavior: motionEnabled ? "smooth" : "instant", block: "start" });
    fieldEditor.current?.querySelector<HTMLInputElement>("input:enabled")?.focus({ preventScroll: true });
    setFieldDraft(
      field
        ? {
            id: field.id,
            type_id: field.type_id,
            name: field.name,
            field_type: field.field_type,
            required: field.required,
            description: field.description,
            options: field.options.join(", "),
          }
        : emptyField(selectedTypeId),
    );
  };

  const saveField = async (event: FormEvent) => {
    event.preventDefault();
    if (!fieldDraft) return;
    try {
      const saved = await desktopApi()?.save_field({
        ...fieldDraft,
        options: fieldDraft.options
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      });
      if (saved) {
        setFields((current) =>
          current.some((item) => item.id === saved.id)
            ? current.map((item) => (item.id === saved.id ? saved : item))
            : [...current, saved],
        );
        setFieldDraft(emptyField(selectedTypeId));
        await onChanged();
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const deleteField = async (field: FieldDefinition) => {
    if (
      (await actionDialog({
        title: translate(language, "删除字段"),
        message: language === "en"
          ? `Delete “${displayFieldName(language, field)}” and all its saved values?`
          : `确定删除字段「${field.name}」及所有词条中保存的对应值吗？`,
        confirmLabel: translate(language, "删除"),
        danger: true,
      })) === null
    )
      return;
    try {
      await desktopApi()?.delete_field(field.id);
      setFields((current) => current.filter((item) => item.id !== field.id));
      if (fieldDraft?.id === field.id)
        setFieldDraft(emptyField(selectedTypeId));
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const renderTypeChoice = (type: EntityType) => {
    const Icon = getTypeIcon(type.icon);
    const name = displayTypeName(language, type);
    return (
      <button
        key={type.id}
        type="button"
        className="taxonomy-choice"
        aria-pressed={selectedTypeId === type.id}
        title={name}
        onClick={async () => {
          if (type.id !== selectedTypeId && await canSwitchType()) setSelectedTypeId(type.id);
        }}
      >
        <span aria-hidden="true">{Icon ? <Icon size={15} /> : type.icon}</span>
        <strong>{name}</strong>
        {!type.hidden && <small>{translate(language, type.is_builtin ? "内置" : "自定义")}</small>}
      </button>
    );
  };

  return (
    <div className="settings-page">
      <header className="toolbar">
        <Glass className="optical-surface optical-toolbar" aria-hidden="true" />
        <div className="breadcrumb">
          <SidebarToggle language={language} open={sidebarOpen} onToggle={onToggleSidebar} />
          <h1>{translate(language, "设置")}</h1>
        </div>
        <nav className="settings-tabs" aria-label={translate(language, "设置分类")}>
          <button
            aria-pressed={tab === "library"}
            onClick={() => setTab("library")}
          >
            <FileCog size={14} />
            {translate(language, "资料库")}
          </button>
          <button
            aria-pressed={tab === "types"}
            onClick={() => setTab("types")}
          >
            <ListTree size={14} />
            {translate(language, "类型与字段")}
          </button>
        </nav>
      </header>

      <AnimatePresence initial={false} mode="wait">
      <ViewFade key={tab} className="settings-tab-content" animation={sectionFade} motionEnabled={motionEnabled}>
      {tab === "library" ? (
        <div className="settings-form">
          <form className="settings-section" onSubmit={(event) => void saveProject(event)}>
            <div className="settings-section-title">
              <h2>{translate(language, "资料库信息")}</h2>
              <button
                type="button"
                className="path-label"
                aria-label={`${translate(language, "在文件管理器中显示资料库")} ${project.path}`}
                title={project.path}
                onClick={() => void desktopApi()?.reveal_project_file().catch((reason: Error) => onError(reason.message))}
              >
                <FolderOpen size={14} aria-hidden="true" />
                <span>{project.path}</span>
              </button>
            </div>
            <fieldset
              className="settings-field-grid"
              disabled={!state.writable || saving}
            >
              <label className="settings-row">
                <span className="settings-label">{translate(language, "资料库名称")}</span>
                <input
                  value={project.name}
                  onChange={(event) =>
                    setProject({ ...project, name: event.target.value })
                  }
                  required
                />
              </label>
              <label className="settings-row">
                <span className="settings-label">{translate(language, "纪年法")}</span>
                <input
                  value={project.era_name}
                  onChange={(event) =>
                    setProject({ ...project, era_name: event.target.value })
                  }
                  required
                />
              </label>
              <label className="settings-row">
                <span className="settings-label">{translate(language, "作者")}</span>
                <input
                  value={project.author}
                  onChange={(event) =>
                    setProject({ ...project, author: event.target.value })
                  }
                />
              </label>
              <label className="settings-row">
                <span className="settings-label">{translate(language, "说明")}</span>
                <textarea
                  rows={4}
                  value={project.description}
                  onChange={(event) =>
                    setProject({ ...project, description: event.target.value })
                  }
                />
              </label>
            </fieldset>
            <div className="settings-form-actions">
              <button
                className="primary-button"
                type="submit"
                disabled={!state.writable || saving}
              >
                <Save size={14} />
                {translate(language, saving ? "正在保存" : "保存资料库设置")}
              </button>
            </div>
          </form>
          <section className="settings-section">
            <div className="settings-row">
              <h2 className="settings-label">{language === "en" ? "Language" : "语言设置"}</h2>
              <div className="settings-control language-options" role="group"
                aria-label={language === "en" ? "Language" : "语言设置"}>
                {([["zh", "中文"], ["en", "English"]] as const).map(([value, label]) => (
                  <button type="button" key={value}
                    aria-pressed={language === value}
                    onClick={() => onLanguageChange(value)}
                  >
                    <span lang={value}>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
          <form className="settings-section" onSubmit={(event) => void savePolicy(event)}>
            <div className="settings-section-title">
              <h2>{translate(language, "编辑保存策略")}</h2>
              <Clock3 size={18} />
            </div>
            <div role="radiogroup" aria-label={translate(language, "保存机制")}>
              {([
                ["manual", translate(language, "手动保存"), translate(language, "仅在点击保存或按 Ctrl+S 时写入资料库")],
                ["interval", translate(language, "定时自动保存"), translate(language, "按设定的分钟间隔保存未提交修改")],
                ["realtime", translate(language, "实时自动保存"), translate(language, "编辑后短暂等待并同步到资料库")],
              ] as const).map(([mode, label, description]) => (
                <label key={mode} className="settings-row save-mode-option">
                  <span className="settings-label">
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                  <input
                    type="radio"
                    name="save-mode"
                    className="save-mode-radio"
                    checked={saveMode === mode}
                    disabled={!state.writable || savingPolicy}
                    onChange={() => setSaveMode(mode)}
                  />
                </label>
              ))}
            </div>
            <AnimatePresence initial={false}>
              {saveMode === "interval" && (
                <SettingReveal motionEnabled={motionEnabled}>
                  <label className="settings-row">
                    <span className="settings-label">{translate(language, "自动保存间隔（分钟）")}</span>
                    <input
                      type="number"
                      className="tabular-nums"
                      min={1}
                      max={1440}
                      step={1}
                      required
                      value={saveInterval}
                      disabled={!state.writable || savingPolicy}
                      onChange={(event) =>
                        setSaveInterval(event.target.value === "" ? "" : event.target.valueAsNumber)
                      }
                    />
                  </label>
                </SettingReveal>
              )}
            </AnimatePresence>
            <div className="settings-form-actions">
              <button
                className="primary-button"
                type="submit"
                formNoValidate={saveMode !== "interval"}
                disabled={!state.writable || savingPolicy}
              >
                <Save size={14} />
                {translate(language, "保存")}
              </button>
            </div>
          </form>
          <section className="settings-section timeline-display-settings">
            <div className="settings-row">
              <h2 className="settings-label">{translate(language, "时间线默认展示方案")}</h2>
              <div className="settings-control">
                <TimelineModeControl mode={timelineMode} onChange={onTimelineModeChange} language={language}
                  label={translate(language, "时间线默认展示方案")} />
              </div>
            </div>
            <TimelineEraPreferences path={project.path} language={language} />
          </section>
          <section className="settings-section motion-preferences" aria-label={translate(language, "界面动效")}>
            <label className="settings-row motion-preference">
              <strong className="settings-label">{translate(language, "界面动效")}</strong>
              <input type="checkbox" role="switch" name="all" checked={settings.all}
                onChange={(event) => change("all", event.target.checked)} />
            </label>
            {motionOptions.map(([option, label]) => (
              <label key={option} className="settings-row motion-preference">
                <span className="settings-label">{translate(language, label)}</span>
                <input type="checkbox" role="switch" name={option} disabled={!settings.all}
                  checked={settings[option]} onChange={event => change(option, event.target.checked)} />
              </label>
            ))}
            {reduced && <p className="settings-description">{translate(language, "系统已开启减少动态效果，当前暂停播放动效。")}</p>}
          </section>
          <section className="settings-section">
            <div className="settings-section-title">
              <h2>
                {translate(language, state.read_only
                  ? "当前状态：只读锁定模式"
                  : state.writable
                    ? "当前状态：正常可编辑（读写模式）"
                    : "当前状态：资料库不可写")}
              </h2>
              <ShieldCheck size={18} />
            </div>
            <p className="settings-description">
              {translate(language, state.read_only
                ? "正文、属性和关联均已锁定，关闭只读模式后可继续编辑。"
                : state.writable
                  ? "词条正文、属性、关联和资料库设置均可写入本地数据库。"
                  : "当前资料库权限不允许写入，设置和词条内容无法保存。")}
            </p>
          </section>
          <section className="settings-section">
            <div className="settings-section-title">
              <h2>{translate(language, "参与 Aethercod")}</h2>
              <Github size={18} />
            </div>
            <div className="settings-row">
              <p className="settings-label settings-description">{translate(language, "欢迎提交问题反馈、功能建议或代码贡献。")}</p>
              <a
                className="settings-control secondary-button github-button"
                href="https://github.com/HanaWind/aethercod"
                target="_blank"
                rel="noreferrer"
                onClick={(event) => {
                  const api = desktopApi();
                  if (!api) return;
                  event.preventDefault();
                  void api
                    .open_external_url("https://github.com/HanaWind/aethercod")
                    .catch((reason: Error) => onError(reason.message));
                }}
              >
                <ExternalLink size={14} />
                {translate(language, "项目 GitHub")}
              </a>
            </div>
          </section>
        </div>
      ) : (
        <div className="taxonomy-settings">
          <aside className="taxonomy-list settings-section">
            <div className="settings-section-title">
              <h2>{translate(language, "类型")}</h2>
            </div>
            <div className="taxonomy-options">
              {visibleTypes.map(renderTypeChoice)}
              {hiddenTypes.length > 0 && (
                <section className="hidden-types-section">
                  <div className="hidden-types-heading">
                    <span>{translate(language, "已隐藏的词条类型")}</span>
                    <span className="tabular-nums">{hiddenTypes.length}</span>
                  </div>
                  {hiddenTypes.map((type) => (
                    <div className="hidden-type-row" key={type.id}>
                      {renderTypeChoice(type)}
                      <button
                        className="icon-button compact"
                        title={`${translate(language, "恢复显示")} ${displayTypeName(language, type)}`}
                        disabled={!state.writable}
                        onClick={() => void toggleTypeHidden(type)}
                      >
                        <Eye size={14} />
                      </button>
                    </div>
                  ))}
                </section>
              )}
            </div>
            <form
              className="add-type-form"
              onSubmit={(event) => void createType(event)}
            >
              <input
                aria-label={translate(language, "新类型名称")}
                value={newTypeName}
                onChange={(event) => setNewTypeName(event.target.value)}
                placeholder={translate(language, "新类型名称")}
                required
                disabled={!state.writable}
              />
              <TypeIconPicker
                value={newTypeIcon}
                language={language}
                onChange={setNewTypeIcon}
                disabled={!state.writable}
              />
              <button
                className="icon-button compact"
                title={translate(language, "创建类型")}
                disabled={!state.writable}
              >
                <Plus size={14} />
              </button>
            </form>
          </aside>
          <section className="fields-settings" key={selectedTypeId}>
            {selectedType && (
              <>
                <form
                  className="settings-section"
                  onSubmit={(event) => void saveType(event)}
                >
                  <div className="settings-section-title">
                    <h2>{displayTypeName(language, selectedType)}</h2>
                    <div className="type-header-actions">
                      <button
                        type="button"
                        className="icon-button"
                        title={translate(language, selectedType.hidden ? "恢复显示类型" : "隐藏类型")}
                        disabled={!state.writable}
                        onClick={() => void toggleTypeHidden(selectedType)}
                      >
                        {selectedType.hidden ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      {!selectedType.is_builtin && (
                        <button
                          type="button"
                          className="icon-button"
                          title={translate(language, "删除类型")}
                          disabled={!state.writable}
                          onClick={() => void deleteType(selectedType)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="settings-row">
                      <span className="settings-label">{translate(language, "名称")}</span>
                      <input
                        value={selectedType.is_builtin ? displayTypeName(language, selectedType) : typeName}
                        disabled={!state.writable || selectedType.is_builtin}
                        onChange={(event) => setTypeName(event.target.value)}
                      />
                    </label>
                    <div className="settings-row">
                      <span className="settings-label">{translate(language, "图标")}</span>
                      <div className="settings-control">
                        <TypeIconPicker
                          value={typeIcon}
                          language={language}
                          onChange={setTypeIcon}
                          disabled={!state.writable}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="settings-form-actions">
                    <button
                      className="secondary-button"
                      disabled={!state.writable}
                    >
                      {translate(language, "保存类型")}
                    </button>
                  </div>
                </form>
                <section className="settings-section">
                  <div className="settings-section-title">
                    <h2>
                      {translate(language, "自定义字段")}{" "}
                      <span className="heading-count tabular-nums">{fields.length}</span>
                    </h2>
                  </div>
                  <div className="field-definitions-list">
                    {fields.map((field) => (
                      <div className="field-definition-row" key={field.id}>
                        <button
                          title={displayFieldName(language, field)}
                          aria-pressed={fieldDraft?.id === field.id}
                          onClick={() => editField(field)}
                        >
                          <strong>{displayFieldName(language, field)}</strong>
                          <span>{fieldTypeLabel(language, field.field_type)}</span>
                          {field.required && <small>{translate(language, "必填")}</small>}
                        </button>
                        <button
                          className="icon-button compact"
                          title={`${translate(language, "删除")} ${displayFieldName(language, field)}`}
                          disabled={!state.writable || field.protected}
                          onClick={() => void deleteField(field)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
                {fieldDraft && (
                  <form
                    ref={fieldEditor}
                    className="settings-section"
                    onSubmit={(event) => void saveField(event)}
                  >
                    <div className="settings-section-title">
                      <h2 key={fieldDraft.id}>
                        {savedField ? displayFieldName(language, savedField) : translate(language, fieldDraft.id ? "编辑定义" : "添加字段")}
                      </h2>
                      <button
                        type="button"
                        className="icon-button compact"
                        title={translate(language, "新建字段")}
                        onClick={() => editField()}
                      >
                        <CirclePlus size={15} />
                      </button>
                    </div>
                    <div>
                      <label className="settings-row">
                        <span className="settings-label">{translate(language, "字段名称")}</span>
                        <input
                          value={fieldDraft.name}
                          onChange={(event) =>
                            setFieldDraft({
                              ...fieldDraft,
                              name: event.target.value,
                            })
                          }
                          required
                          disabled={!state.writable}
                        />
                      </label>
                      <div className="settings-row">
                        <span className="settings-label">{translate(language, "数据类型")}</span>
                        <div className="settings-control">
                          <Dropdown
                            label={translate(language, "数据类型")}
                            value={fieldDraft.field_type}
                            options={[
                              ...new Set([...Object.keys(FIELD_TYPES), fieldDraft.field_type]),
                            ].map((value) => ({ value, label: fieldTypeLabel(language, value) }))}
                            revealMotion={active.menus}
                            onChange={(field_type) =>
                              setFieldDraft({ ...fieldDraft, field_type })
                            }
                            disabled={!state.writable}
                          />
                        </div>
                      </div>
                      <label className="settings-row">
                        <span className="settings-label">{translate(language, "说明")}</span>
                        <input
                          value={fieldDraft.description}
                          onChange={(event) =>
                            setFieldDraft({
                              ...fieldDraft,
                              description: event.target.value,
                            })
                          }
                          disabled={!state.writable}
                        />
                      </label>
                      <AnimatePresence initial={false}>
                        {["choice", "select", "multiselect"].includes(fieldDraft.field_type) && (
                          <SettingReveal motionEnabled={motionEnabled}>
                            <label className="settings-row">
                              <span className="settings-label">{translate(language, "选项")}</span>
                              <input
                                value={fieldDraft.options}
                                onChange={(event) => setFieldDraft({ ...fieldDraft, options: event.target.value })}
                                placeholder={translate(language, "用逗号分隔选项")}
                                disabled={!state.writable}
                              />
                            </label>
                          </SettingReveal>
                        )}
                      </AnimatePresence>
                      <label className="settings-row">
                        <span className="settings-label">{translate(language, "必填字段")}</span>
                        <input
                          type="checkbox"
                          role="switch"
                          checked={fieldDraft.required}
                          onChange={(event) =>
                            setFieldDraft({
                              ...fieldDraft,
                              required: event.target.checked,
                            })
                          }
                          disabled={!state.writable}
                        />
                      </label>
                    </div>
                    <div className="settings-form-actions">
                      <button
                        className="primary-button"
                        disabled={!state.writable}
                      >
                        <Save size={14} />
                        {translate(language, "保存字段")}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}
      </ViewFade>
      </AnimatePresence>
    </div>
  );
}
