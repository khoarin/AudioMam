/**
 * Front-end view-model types for the workspace shell. These are static config/prop shapes that drive
 * the dock and the surrounding chrome — there is no persistence and no server entity here.
 *
 * The live dock layout (groups, tab order, active tab, splits, floating windows) is owned by
 * **Dockview** at runtime and is NOT mirrored into app state (§III single source of truth). The only
 * app-held dock state is a session-only panel-visibility map (see `panelLayoutStore`).
 */

/** The default placement regions used to seed the dock's default arrangement (not enforced at runtime). */
export type RegionId = 'left' | 'center' | 'right' | 'bottom';

/** Ordered list of regions, as arranged in the mockup. */
export const REGION_IDS: readonly RegionId[] = ['left', 'center', 'right', 'bottom'] as const;

/** Stable identity of every registered product panel. */
export type PanelId =
  | 'folderTree'
  | 'clipbin'
  | 'browser'
  | 'editor'
  | 'effects'
  | 'info'
  | 'segment'
  | 'mixer';

/** A registered panel: where it lives by default and (optionally) the flag gating its content. */
export interface PanelDefinition {
  readonly id: PanelId;
  /** i18n key for the panel's display title (`shell.panel.*`). */
  readonly titleKey: string;
  /** Default region placement used only to seed the default arrangement. */
  readonly region: RegionId;
  /** Optional runtime feature flag gating the panel's *content* (only `editor` uses `'Editor'`). */
  readonly flag?: string;
  /** Optional grouping hint for a region rendered as a tab strip (the right-side inspector). */
  readonly group?: string;
  /**
   * Whether the panel can be shown/hidden from the View menu. Every panel is hideable — no panel is
   * pinned/always-present (FR-013); the workspace stays recoverable via the View menu (FR-009).
   */
  readonly hideable: boolean;
}

/** The visual state a panel body shows this sprint. */
export type PlaceholderState = 'not-available' | 'mock';

/**
 * Toolbar & menu customization vocabulary (chrome — outside the dock engine, FR-010).
 *
 * The menu bar and the toolbar catalog draw from a single static `commandRegistry`; the user's toolbar
 * customization lives in the persisted `toolbarStore`. Icon replacement picks from the built-in
 * `iconRegistry` set only.
 */

/** Top-level menu the command is grouped under in the (fixed-structure) menu bar. */
export type MenuGroup = 'file' | 'edit' | 'effects' | 'view' | 'tools';

/** Stable id of every command exposed in the menu bar and/or the toolbar catalog. */
export type CommandId =
  | 'play'
  | 'stop'
  | 'record'
  | 'select'
  | 'cut'
  | 'save'
  | 'export'
  | 'undo'
  | 'redo'
  | 'effectsRack'
  | 'customizeToolbar';

/** Stable, serializable id of an icon in the built-in set (`iconRegistry`) — stored in icon overrides. */
export type IconId =
  | 'play'
  | 'stop'
  | 'record'
  | 'select'
  | 'cut'
  | 'save'
  | 'export'
  | 'undo'
  | 'redo'
  | 'effects'
  | 'settings'
  | 'star'
  | 'bookmark'
  | 'mic'
  | 'volume'
  | 'zoom';

/** A real, UI-mapped action a `kind: 'action'` command performs (placeholders perform none). */
export type CommandAction = 'customize-toolbar';

/**
 * A command in the catalog. `placeholder` commands render **disabled** (no action yet); `action`
 * commands carry a {@link CommandAction} the menu/toolbar maps to a handler. `toolbarDefault`
 * (+ `toolbarOrder`) seed the shipped default toolbar; `toolbarEligible: false` keeps a command out of
 * the toolbar catalog (e.g. the Customize command is menu-only).
 */
export interface Command {
  readonly id: CommandId;
  /** i18n key for the command label (`shell.command.*`). */
  readonly labelKey: string;
  /** Default icon id (resolved via `iconRegistry`). */
  readonly defaultIcon: IconId;
  /** Which top-level menu it lives under. */
  readonly group: MenuGroup;
  /** `placeholder` ⇒ disabled/non-interactive; `action` ⇒ performs `action`. */
  readonly kind: 'placeholder' | 'action';
  /** Present only when `kind === 'action'`. */
  readonly action?: CommandAction;
  /** In the shipped default toolbar set. */
  readonly toolbarDefault?: boolean;
  /** Default left-to-right order seed (when `toolbarDefault`). */
  readonly toolbarOrder?: number;
  /** Whether the command may be placed on the toolbar at all (default true). */
  readonly toolbarEligible?: boolean;
}

/**
 * The user's toolbar customization — the one persisted entity (`toolbarStore`, localStorage key
 * `audiomam-toolbar`). `shown` is the ordered list of command ids on the toolbar; `iconOverrides`
 * replaces a button's icon with another from the built-in set.
 */
export interface ToolbarConfig {
  readonly shown: CommandId[];
  readonly iconOverrides: Partial<Record<CommandId, IconId>>;
}

/** A labeled, static slot in the footer status bar. */
export interface StatusBarSlot {
  readonly id: 'save' | 'selection' | 'dock' | 'format';
  /** i18n key for the slot's accessible label (`shell.status.*.label`). */
  readonly labelKey: string;
  /** i18n key for the slot's sample/static value (`shell.status.*.value`). */
  readonly valueKey: string;
}
