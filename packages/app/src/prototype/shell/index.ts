// Public surface of the prototype shell for feature pages. Feature code imports from here, not from sibling files.
export { PageHeader, CapabilityBadge, type PageHeaderProps } from './PageHeader';
export { StubPage } from './StubPage';
export { QueryBoundary, type QueryBoundaryProps } from './QueryBoundary';
export { useDemo, DemoProvider, type DemoValue } from './DemoContext';
export {
  useProtoQuery,
  useProtoMutation,
  useIdempotencyKey,
  protoQueryKey,
  asApiError,
  type ProtoCall,
} from './hooks';
export { useKeepInput, useKeptInput } from './kept-input';
export { useUnsavedChangesGuard, NavigationGuardProvider } from './guard';
export { useCurrentScreen, matchScreen, type CurrentScreen } from './current';
export {
  Columns,
  FramedTable,
  Facts,
  FilterBar,
  PANEL,
  SPLIT,
  TABS,
  Section,
  SelectField,
  SettingRow,
  SettingRows,
  Stats,
  Steps,
  useReveal,
  type FactItem,
} from './layout';
export { useRedactionText } from './redaction-text';
export { PROTOTYPE_SENTINEL, AppShell } from './AppShell';
export { AdaptiveTable } from './AdaptiveTable';
