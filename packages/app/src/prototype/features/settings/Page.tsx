import { EXPECTED_CONTRACT_VERSION } from '@kaiwen-technologies/platform';
import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  ConfirmationDialog,
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusIndicator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from '@kaiwen-technologies/ui';
import { useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { Link } from 'react-router';
import { useLocale, useTheme } from '../../../state/appearance';
import { useDaemonConnection } from '../../../state/platform';
import { isThemePreference, THEME_PREFERENCES } from '../../../state/preferences';
import type { ProtoAgent, ProtoSettings } from '../../data';
import {
  PageHeader,
  QueryBoundary,
  asApiError,
  protoQueryKey,
  useDemo,
  useIdempotencyKey,
  useProtoMutation,
  useProtoQuery,
  useKeepInput,
  useKeptInput,
  useUnsavedChangesGuard,
  Facts,
  Section,
  SettingRow,
  SettingRows,
  TABS,
} from '../../shell';

const SETTINGS_CALL = { operationId: 'proto.get_settings' } as const;
const LINK_CLASS =
  'rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

function AppearancePanel() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  return (
    <Section
      id="appearance"
      title={t('product.settings.appearance.title')}
      description={t('product.settings.appearance.description')}
    >
      <SettingRows>
        <SettingRow label={<p className="font-medium">{t('product.settings.appearance.theme')}</p>}>
          <RadioGroup
            value={theme}
            onValueChange={(v) => {
              if (isThemePreference(v)) setTheme(v);
            }}
            aria-label={t('product.settings.appearance.theme')}
            className="flex flex-wrap gap-x-6 gap-y-2"
          >
            {THEME_PREFERENCES.map((id) => (
              <div key={id} className="flex items-center gap-2">
                <RadioGroupItem value={id} id={`settings-theme-${id}`} />
                <Label htmlFor={`settings-theme-${id}`}>{t(`theme.${id}`)}</Label>
              </div>
            ))}
          </RadioGroup>
        </SettingRow>
      </SettingRows>
      <p className="text-sm text-muted-foreground">{t('product.settings.appearance.persisted')}</p>
    </Section>
  );
}

function LanguagePanel() {
  const { t } = useTranslation();
  const { locale, setLocale } = useLocale();
  return (
    <Section
      id="language"
      title={t('product.settings.language.title')}
      description={t('product.settings.language.description')}
    >
      <SettingRows>
        <SettingRow label={<p className="font-medium">{t('product.settings.language.label')}</p>}>
          <RadioGroup
            value={locale}
            onValueChange={(v) => {
              if (v === 'en' || v === 'tr') setLocale(v);
            }}
            aria-label={t('product.settings.language.label')}
            className="flex flex-wrap gap-x-6 gap-y-2"
          >
            {(['en', 'tr'] as const).map((id) => (
              <div key={id} className="flex items-center gap-2">
                <RadioGroupItem value={id} id={`settings-locale-${id}`} />
                <Label htmlFor={`settings-locale-${id}`}>{t(`locale.${id}`)}</Label>
              </div>
            ))}
          </RadioGroup>
        </SettingRow>
      </SettingRows>
      <p className="text-sm text-muted-foreground">{t('product.settings.appearance.persisted')}</p>
    </Section>
  );
}

/** Saves a partial settings change through the simulated handler; the result replaces the cached settings. */
function useSaveSettings(onSaved: () => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  const mutation = useProtoMutation<ProtoSettings, Partial<ProtoSettings>>({
    name: 'settings',
    invalidate: false,
    buildCall: (patch) => ({
      operationId: 'proto.set_settings',
      body: patch,
      idempotencyKey: idem.current(),
    }),
    onSuccess: (data) => {
      idem.renew();
      queryClient.setQueriesData({ queryKey: protoQueryKey(SETTINGS_CALL) }, data);
      onSaved();
    },
  });
  const save = (patch: Partial<ProtoSettings>) =>
    mutation.mutate(patch, {
      onError: (error) =>
        toast.add({
          title: t('product.settings.workspace.saveFailed'),
          description: t('product.settings.workspace.saveFailedBody', {
            code: asApiError(error)?.code ?? 'UNKNOWN',
          }),
        }),
    });
  return { save, pending: mutation.isPending };
}

function SaveBar({
  dirty,
  disabled,
  pending,
  saveLabel,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  disabled: boolean;
  pending: boolean;
  saveLabel: string;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span role="status" className="text-sm text-muted-foreground">
        {dirty ? t('product.settings.workspace.unsaved') : t('product.settings.workspace.clean')}
      </span>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onDiscard} disabled={!dirty || pending}>
          {t('product.settings.workspace.discard')}
        </Button>
        <Button onClick={onSave} disabled={!dirty || disabled || pending}>
          {pending ? t('product.settings.workspace.saving') : saveLabel}
        </Button>
      </div>
    </div>
  );
}

function SimulatedNote({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <Alert>
      <AlertDescription className="flex flex-wrap items-center gap-2">
        <StatusIndicator status="info" label={t('product.settings.simulated')} />
        {text}
      </AlertDescription>
    </Alert>
  );
}

const MIN_DAYS = 1;
const MAX_DAYS = 365;
function parseDays(text: string): number | undefined {
  if (!/^\d{1,3}$/.test(text.trim())) return undefined;
  const n = Number(text);
  return n >= MIN_DAYS && n <= MAX_DAYS ? n : undefined;
}

function WorkspaceForm({ settings }: { settings: ProtoSettings }) {
  const { t } = useTranslation();
  const { kept } = useKeptInput<{
    capture: boolean;
    days: string;
    density: ProtoSettings['density'];
  }>('__settings_workspace');
  const [capture, setCapture] = React.useState(kept?.capture ?? settings.capture.enabled);
  const [days, setDays] = React.useState(kept?.days ?? String(settings.retention.transcriptDays));
  const [density, setDensity] = React.useState(kept?.density ?? settings.density);
  const parsed = parseDays(days);
  const dirty =
    capture !== settings.capture.enabled ||
    days.trim() !== String(settings.retention.transcriptDays) ||
    density !== settings.density;
  useUnsavedChangesGuard(dirty);
  useKeepInput('__settings_workspace', () => (dirty ? { capture, days, density } : null));
  const { save, pending } = useSaveSettings(() =>
    toast.add({ title: t('product.settings.workspace.saved') }),
  );
  const discard = () => {
    setCapture(settings.capture.enabled);
    setDays(String(settings.retention.transcriptDays));
    setDensity(settings.density);
  };
  return (
    <Section
      id="workspace"
      title={t('product.settings.workspace.title')}
      description={t('product.settings.workspace.description')}
    >
      <SimulatedNote text={t('product.settings.workspace.note')} />
      <SettingRows>
        <SettingRow
          label={
            <FieldLabel htmlFor="settings-capture">
              {t('product.settings.workspace.captureLabel')}
            </FieldLabel>
          }
          help={
            <FieldDescription id="settings-capture-help">
              {t('product.settings.workspace.captureHelp')}
            </FieldDescription>
          }
        >
          <Switch
            id="settings-capture"
            checked={capture}
            onCheckedChange={setCapture}
            aria-describedby="settings-capture-help"
          />
        </SettingRow>
        <SettingRow
          label={
            <FieldLabel
              htmlFor="settings-retention"
              className={parsed === undefined ? 'text-destructive' : undefined}
            >
              {t('product.settings.workspace.retentionLabel')}
            </FieldLabel>
          }
          help={
            <FieldDescription id="settings-retention-help">
              {t('product.settings.workspace.retentionHelp')}
            </FieldDescription>
          }
        >
          <Field data-invalid={parsed === undefined ? true : undefined}>
            <Input
              id="settings-retention"
              inputMode="numeric"
              className="max-w-32"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              aria-invalid={parsed === undefined ? true : undefined}
              aria-describedby="settings-retention-help"
            />
            {parsed === undefined ? (
              <FieldError>{t('product.settings.workspace.retentionInvalid')}</FieldError>
            ) : null}
          </Field>
        </SettingRow>
        <SettingRow
          label={<p className="font-medium">{t('product.settings.workspace.densityLabel')}</p>}
          help={
            <p className="text-muted-foreground">{t('product.settings.workspace.densityHelp')}</p>
          }
        >
          <RadioGroup
            value={density}
            onValueChange={(v) => {
              if (v === 'comfortable' || v === 'compact') setDensity(v);
            }}
            aria-label={t('product.settings.workspace.densityLabel')}
            className="flex flex-wrap gap-x-6 gap-y-2"
          >
            {(['comfortable', 'compact'] as const).map((id) => (
              <div key={id} className="flex items-center gap-2">
                <RadioGroupItem value={id} id={`settings-density-${id}`} />
                <Label htmlFor={`settings-density-${id}`}>
                  {t(`product.settings.workspace.density.${id}`)}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </SettingRow>
      </SettingRows>
      <SaveBar
        dirty={dirty}
        disabled={parsed === undefined}
        pending={pending}
        saveLabel={t('product.settings.workspace.save')}
        onDiscard={discard}
        onSave={() => {
          if (parsed === undefined) return;
          save({
            capture: { ...settings.capture, enabled: capture },
            retention: { transcriptDays: parsed },
            density,
          });
        }}
      />
    </Section>
  );
}

function AdvancedForm({ settings }: { settings: ProtoSettings }) {
  const { t } = useTranslation();
  const { kept } = useKeptInput<{ trust: ProtoSettings['capture']['trust']; confirm: boolean }>(
    '__settings_advanced',
  );
  const [trust, setTrust] = React.useState(kept?.trust ?? settings.capture.trust);
  const [confirm, setConfirm] = React.useState(kept?.confirm ?? settings.confirmDestructive);
  const [pendingChange, setPendingChange] = React.useState<'trust' | 'confirm' | null>(null);
  const dirty = trust !== settings.capture.trust || confirm !== settings.confirmDestructive;
  useUnsavedChangesGuard(dirty);
  useKeepInput('__settings_advanced', () => (dirty ? { trust, confirm } : null));
  const { save, pending } = useSaveSettings(() =>
    toast.add({ title: t('product.settings.advanced.saved') }),
  );
  const trustItems = (['external', 'trusted'] as const).map((id) => ({
    value: id,
    label: t(`product.settings.advanced.trust.${id}`),
  }));
  return (
    <Section
      id="advanced"
      title={t('product.settings.advanced.title')}
      description={t('product.settings.advanced.description')}
    >
      <SimulatedNote text={t('product.settings.advanced.note')} />
      <SettingRows>
        <SettingRow
          label={
            <FieldLabel htmlFor="settings-trust">
              {t('product.settings.advanced.trustLabel')}
            </FieldLabel>
          }
          help={<FieldDescription>{t('product.settings.advanced.trustHelp')}</FieldDescription>}
        >
          <Select
            items={trustItems}
            value={trust}
            onValueChange={(v) => {
              if (v === 'external') setTrust(v);
              else if (v === 'trusted') setPendingChange('trust');
            }}
          >
            <SelectTrigger id="settings-trust" className="w-full max-w-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {trustItems.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow
          label={
            <FieldLabel htmlFor="settings-confirm">
              {t('product.settings.advanced.confirmLabel')}
            </FieldLabel>
          }
          help={
            <FieldDescription id="settings-confirm-help">
              {t('product.settings.advanced.confirmHelp')}
            </FieldDescription>
          }
        >
          <Switch
            id="settings-confirm"
            checked={confirm}
            onCheckedChange={(v) => {
              if (v) setConfirm(true);
              else setPendingChange('confirm');
            }}
            aria-describedby="settings-confirm-help"
          />
        </SettingRow>
        <SettingRow
          label={<p className="font-medium">{t('product.settings.advanced.experimental')}</p>}
        >
          <p className="text-muted-foreground">{t('product.settings.advanced.experimentalBody')}</p>
        </SettingRow>
      </SettingRows>
      <SaveBar
        dirty={dirty}
        disabled={false}
        pending={pending}
        saveLabel={t('product.settings.advanced.save')}
        onDiscard={() => {
          setTrust(settings.capture.trust);
          setConfirm(settings.confirmDestructive);
        }}
        onSave={() =>
          save({
            capture: { ...settings.capture, trust },
            confirmDestructive: confirm,
          })
        }
      />
      <ConfirmationDialog
        open={pendingChange !== null}
        onOpenChange={(open) => {
          if (!open) setPendingChange(null);
        }}
        title={t('product.settings.advanced.confirmTitle')}
        description={
          pendingChange === 'trust'
            ? t('product.settings.advanced.confirmTrustBody')
            : t('product.settings.advanced.confirmDestructiveBody')
        }
        confirmLabel={t('product.settings.advanced.confirmAction')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => {
          if (pendingChange === 'trust') setTrust('trusted');
          if (pendingChange === 'confirm') setConfirm(false);
          setPendingChange(null);
        }}
      />
    </Section>
  );
}

function SettingsPanel({ kind }: { kind: 'workspace' | 'advanced' }) {
  const settings = useProtoQuery<ProtoSettings>(SETTINGS_CALL);
  return (
    <QueryBoundary query={settings}>
      {(data) =>
        kind === 'workspace' ? <WorkspaceForm settings={data} /> : <AdvancedForm settings={data} />
      }
    </QueryBoundary>
  );
}

function AgentsPanel() {
  const { t } = useTranslation();
  const agents = useProtoQuery<{ items: ProtoAgent[] }>({
    operationId: 'proto.list_agents',
  });
  return (
    <Section
      id="agents"
      title={t('product.settings.agents.title')}
      description={t('product.settings.agents.description')}
    >
      <p className="text-sm text-muted-foreground">{t('product.settings.agents.cli')}</p>
      <QueryBoundary
        query={agents}
        isEmpty={(d) => d.items.length === 0}
        empty={<p className="text-sm">{t('product.settings.agents.empty')}</p>}
      >
        {(data) => (
          <ul
            aria-label={t('product.settings.agents.listLabel')}
            className="divide-y rounded-lg border"
          >
            {data.items.map((a) => (
              <li key={a.id} className="grid items-center gap-2 px-4 py-3 text-sm sm:grid-cols-3">
                <span className="font-medium">{a.name}</span>
                <StatusIndicator
                  status={a.integration === 'supported' ? 'success' : 'neutral'}
                  label={t(`product.shell.enums.integration.${a.integration}`)}
                />
                <span className="text-muted-foreground">
                  {a.connected
                    ? t('product.settings.agents.connected')
                    : t('product.settings.agents.disconnected')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryBoundary>
      <p className="text-sm text-muted-foreground">{t('product.settings.agents.verified')}</p>
      <p className="text-sm">
        <Link to="/app/agents" className={LINK_CLASS}>
          {t('product.settings.agents.open')}
        </Link>
      </p>
    </Section>
  );
}

function ConnectionPanel() {
  const { t } = useTranslation();
  const connection = useDaemonConnection();
  const state =
    connection.state === 'connected'
      ? t('product.settings.connection.stateConnected')
      : connection.state === 'connecting'
        ? t('product.settings.connection.stateConnecting')
        : t('product.settings.connection.stateUnavailable', {
            reason: t(`product.settings.connection.reasons.${connection.reason}`),
          });
  return (
    <Section
      id="connection"
      title={t('product.settings.connection.title')}
      description={t('product.settings.connection.description')}
    >
      <Facts
        rows
        items={[
          {
            term: t('product.settings.connection.environment'),
            value: t('product.settings.connection.environmentValue'),
          },
          { term: t('product.settings.connection.state'), value: state },
          {
            term: t('product.settings.connection.apiVersion'),
            value:
              connection.state === 'connected'
                ? connection.apiVersion
                : t('product.settings.connection.apiVersionUnknown'),
          },
          {
            term: t('product.settings.connection.expectedContract'),
            value: <code>{EXPECTED_CONTRACT_VERSION}</code>,
            hint: t('product.settings.connection.expectedContractHelp'),
          },
          {
            term: t('product.settings.connection.remoteContract'),
            value: t('product.settings.connection.remoteContractValue'),
          },
        ]}
      />
    </Section>
  );
}

function PrivacyPanel() {
  const { t } = useTranslation();
  return (
    <Section
      id="privacy"
      title={t('product.settings.privacy.title')}
      description={t('product.settings.privacy.description')}
    >
      <p className="text-sm text-muted-foreground">{t('product.settings.privacy.note')}</p>
      <p className="text-sm">
        <Link to="/app/privacy" className={LINK_CLASS}>
          {t('product.settings.privacy.open')}
        </Link>
      </p>
    </Section>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const { generation } = useDemo();
  return (
    <div className="flex flex-col gap-4" data-screen="settings">
      <PageHeader screen="settings" />
      <Tabs defaultValue="appearance" className="gap-4">
        <TabsList aria-label={t('product.settings.tabs.label')} className={TABS}>
          {(
            ['appearance', 'workspace', 'agents', 'connection', 'privacy', 'advanced'] as const
          ).map((id) => (
            <TabsTrigger key={id} value={id}>
              {t(`product.settings.tabs.${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="appearance">
          <div className="flex flex-col gap-4">
            <AppearancePanel />
            <LanguagePanel />
          </div>
        </TabsContent>
        <TabsContent value="workspace" keepMounted>
          <SettingsPanel key={`w${generation}`} kind="workspace" />
        </TabsContent>
        <TabsContent value="agents">
          <AgentsPanel />
        </TabsContent>
        <TabsContent value="connection">
          <ConnectionPanel />
        </TabsContent>
        <TabsContent value="privacy">
          <PrivacyPanel />
        </TabsContent>
        <TabsContent value="advanced" keepMounted>
          <SettingsPanel key={`a${generation}`} kind="advanced" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
