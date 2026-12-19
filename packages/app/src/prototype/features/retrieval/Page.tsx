import type { SearchHit } from '@kaiwen-technologies/api-client';
import {
  formatNumber,
  tKey,
  useTranslation,
  type ParseKeys,
  type TFunction,
} from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  FormField,
  Input,
  Progress,
  StatusIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type Status,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { isRedactedMemory, type ProtoIndexSpace } from '../../data';
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from '../../shell';
import { useLocale } from '../../../state/appearance';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);

const CAPABILITIES: {
  id: 'lexical' | 'prefix' | 'hybrid' | 'dense' | 'graph';
  status: 'stable' | 'experimental' | 'planned';
}[] = [
  { id: 'lexical', status: 'stable' },
  { id: 'prefix', status: 'experimental' },
  { id: 'hybrid', status: 'planned' },
  { id: 'dense', status: 'planned' },
  { id: 'graph', status: 'planned' },
];
const TONE: Record<string, Status> = {
  stable: 'success',
  experimental: 'warning',
  planned: 'neutral',
};

function Capabilities() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="ret-cap-title" className="flex flex-col gap-2">
      <h2 id="ret-cap-title" className="text-lg font-semibold">
        {t('product.retrieval.capabilities.title')}
      </h2>
      <Table>
        <TableCaption>{t('product.retrieval.capabilities.caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('product.retrieval.capabilities.name')}</TableHead>
            <TableHead scope="col">{t('product.retrieval.capabilities.status')}</TableHead>
            <TableHead scope="col">{t('product.retrieval.capabilities.summary')}</TableHead>
            <TableHead scope="col">{t('product.retrieval.capabilities.demo')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {CAPABILITIES.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">
                {tk(t, `product.retrieval.capabilities.${c.id}.name`)}
              </TableCell>
              <TableCell>
                <StatusIndicator
                  status={TONE[c.status] ?? 'neutral'}
                  label={tk(t, `product.retrieval.capabilities.statuses.${c.status}`)}
                />
              </TableCell>
              <TableCell className="whitespace-normal">
                {tk(t, `product.retrieval.capabilities.${c.id}.summary`)}
              </TableCell>
              <TableCell className="whitespace-normal">
                {tk(t, `product.retrieval.capabilities.${c.id}.demo`)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

interface IndexingStatus {
  pending: number;
  failed: number;
  stored: number;
}

function Spaces() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const spaces = useProtoQuery<{ items: ProtoIndexSpace[] }>({
    operationId: 'proto.list_index_spaces',
  });
  const status = useProtoQuery<IndexingStatus>({
    operationId: 'indexing_status',
    path: { workspace_id: useDemo().workspaceId },
  });
  return (
    <section aria-labelledby="ret-spaces-title" className="flex flex-col gap-2">
      <h2 id="ret-spaces-title" className="text-lg font-semibold">
        {t('product.retrieval.spaces.title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('product.retrieval.spaces.description')}</p>
      <QueryBoundary
        query={spaces}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <p className="text-sm text-muted-foreground">{t('product.retrieval.spaces.empty')}</p>
        }
      >
        {(d) => (
          <Table>
            <TableCaption>{t('product.retrieval.spaces.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('product.retrieval.spaces.model')}</TableHead>
                <TableHead scope="col">{t('product.retrieval.spaces.dimension')}</TableHead>
                <TableHead scope="col">{t('product.retrieval.spaces.state')}</TableHead>
                <TableHead scope="col">{t('product.retrieval.spaces.progress')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.items.map((s) => {
                const label = t('product.retrieval.spaces.progressLabel', {
                  indexed: formatNumber(locale, s.indexed),
                  expected: formatNumber(locale, s.expected),
                });
                return (
                  <TableRow key={s.id}>
                    <TableCell>{s.model}</TableCell>
                    <TableCell>{formatNumber(locale, s.dimension)}</TableCell>
                    <TableCell>{tk(t, `product.retrieval.spaces.states.${s.state}`)}</TableCell>
                    <TableCell className="min-w-40">
                      <Progress
                        value={s.expected === 0 ? 0 : Math.round((s.indexed / s.expected) * 100)}
                        aria-label={label}
                      />
                      <span className="text-xs text-muted-foreground">{label}</span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </QueryBoundary>
      {status.data ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm sm:max-w-xs">
          <dt className="col-span-2 font-medium">{t('product.retrieval.spaces.status')}</dt>
          <dt className="text-muted-foreground">{t('product.retrieval.spaces.pending')}</dt>
          <dd>{formatNumber(locale, status.data.pending)}</dd>
          <dt className="text-muted-foreground">{t('product.retrieval.spaces.failed')}</dt>
          <dd>{formatNumber(locale, status.data.failed)}</dd>
          <dt className="text-muted-foreground">{t('product.retrieval.spaces.stored')}</dt>
          <dd>{formatNumber(locale, status.data.stored)}</dd>
        </dl>
      ) : null}
    </section>
  );
}

function Results({ query }: { query: string }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const demo = useDemo();
  const result = useProtoQuery<{ items: SearchHit[] }>({
    operationId: 'search',
    path: { workspace_id: demo.workspaceId },
    body: { query, limit: 5 },
  });
  return (
    <QueryBoundary
      query={result}
      isEmpty={(d) => d.items.filter((h) => !isRedactedMemory(h.memory)).length === 0}
      empty={<p className="text-sm text-muted-foreground">{t('product.retrieval.sample.none')}</p>}
    >
      {(d) => (
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">{t('product.retrieval.sample.results')}</h3>
          <Table>
            <TableCaption>{t('product.retrieval.sample.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('product.retrieval.sample.rank')}</TableHead>
                <TableHead scope="col">{t('product.retrieval.sample.memory')}</TableHead>
                <TableHead scope="col">{t('product.retrieval.sample.score')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.items
                .filter((h) => !isRedactedMemory(h.memory))
                .map((h, i) => (
                  <TableRow key={h.memory.id}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell>{h.memory.title}</TableCell>
                    <TableCell>
                      {formatNumber(locale, h.score, { maximumFractionDigits: 3 })}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground">{t('product.retrieval.sample.note')}</p>
        </div>
      )}
    </QueryBoundary>
  );
}

function Sample() {
  const { t } = useTranslation();
  const [draft, setDraft] = React.useState('rounding');
  const [submitted, setSubmitted] = React.useState<string | null>(null);
  const [error, setError] = React.useState(false);
  return (
    <section aria-labelledby="ret-sample-title" className="flex flex-col gap-3">
      <h2 id="ret-sample-title" className="text-lg font-semibold">
        {t('product.retrieval.sample.title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('product.retrieval.sample.description')}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const q = draft.trim();
          setError(q === '');
          setSubmitted(q === '' ? null : q);
        }}
      >
        <FormField
          label={t('product.retrieval.sample.query')}
          error={error ? t('product.retrieval.sample.required') : undefined}
        >
          {(c) => (
            <Input
              {...c}
              value={draft}
              placeholder={t('product.retrieval.sample.placeholder')}
              onChange={(e) => setDraft(e.target.value)}
            />
          )}
        </FormField>
        <Button type="submit">{t('product.retrieval.sample.run')}</Button>
      </form>
      {submitted ? (
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="font-medium">{t('product.retrieval.sample.steps')}</h3>
            <ol className="list-decimal pl-5 text-sm">
              <li>{t('product.retrieval.sample.step1')}</li>
              <li>{t('product.retrieval.sample.step2')}</li>
              <li>{t('product.retrieval.sample.step3')}</li>
              <li>{t('product.retrieval.sample.step4')}</li>
              <li>{t('product.retrieval.sample.step5')}</li>
              <li>{t('product.retrieval.sample.step6')}</li>
            </ol>
          </div>
          <Results key={submitted} query={submitted} />
        </div>
      ) : null}
    </section>
  );
}

export default function Page() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6" data-screen="retrieval">
      <PageHeader screen="retrieval" />
      <Alert>
        <AlertTitle>{t('product.retrieval.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.retrieval.notice.body')}</AlertDescription>
      </Alert>
      <Capabilities />
      <Spaces />
      <Sample />
    </div>
  );
}
