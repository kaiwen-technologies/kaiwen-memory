import type { CommandDefinition } from '../../state/commands';
import { useCommands } from '../../state/command-provider';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { PROTOTYPE_SCREENS } from '../routes';

/**
 * Registers one navigation command per screen with the shared command registry (Ctrl/Cmd+K). The commands live
 * only while the prototype layout is mounted. Navigation goes through the router, so the unsaved-changes guard
 * applies to it as well.
 */
export function PrototypeCommands() {
  const navigate = useNavigate();
  const commands = React.useMemo<CommandDefinition[]>(
    () =>
      PROTOTYPE_SCREENS.map((s) => ({
        id: `proto.go.${s.id}`,
        labelKey: s.titleKey,
        groupKey: 'palette.groupNavigate',
        keywords: [s.id, s.path],
        run: () => void navigate(s.path),
      })),
    [navigate],
  );
  useCommands(commands);
  return null;
}
