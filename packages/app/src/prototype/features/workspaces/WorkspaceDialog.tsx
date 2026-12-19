import { useTranslation } from "@kaiwen-technologies/i18n";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Textarea,
} from "@kaiwen-technologies/ui";
import * as React from "react";
import {
  DESCRIPTION_MAX,
  NAME_MAX,
  NAME_MIN,
  validateName,
  type NameError,
  type SimEdit,
} from "./sim";

export interface WorkspaceDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: SimEdit;
  /** Names of every OTHER workspace (for the uniqueness rule). */
  otherNames: readonly string[];
  onSubmit: (value: SimEdit) => void;
}

/** The SIMULATED create/edit form. Mounted only while open so every opening starts from `initial`. */
export function WorkspaceDialog({
  open,
  onOpenChange,
  ...rest
}: WorkspaceDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("product.workspaces.dialog.close")}>
        <DialogBody {...rest} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function DialogBody({
  mode,
  initial,
  otherNames,
  onSubmit,
  close,
}: Omit<WorkspaceDialogProps, "open" | "onOpenChange"> & {
  close: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = React.useState(initial?.name ?? "");
  const [description, setDescription] = React.useState(
    initial?.description ?? "",
  );
  const [submitted, setSubmitted] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const descRef = React.useRef<HTMLTextAreaElement>(null);

  const nameError: NameError | null = validateName(name, otherNames);
  const descTooLong = description.length > DESCRIPTION_MAX;
  const showName = submitted && nameError !== null;
  const showDesc = submitted && descTooLong;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (nameError) {
      nameRef.current?.focus();
      return;
    }
    if (descTooLong) {
      descRef.current?.focus();
      return;
    }
    onSubmit({ name: name.trim(), description: description.trim() });
    close();
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>
          {mode === "create"
            ? t("product.workspaces.dialog.createTitle")
            : t("product.workspaces.dialog.editTitle")}
        </DialogTitle>
        <DialogDescription>
          {t("product.workspaces.dialog.description")}
        </DialogDescription>
      </DialogHeader>
      <Alert>
        <AlertDescription>
          {t("product.workspaces.dialog.simulatedNote")}
        </AlertDescription>
      </Alert>
      <FormField
        label={t("product.workspaces.dialog.name")}
        description={t("product.workspaces.dialog.nameHint", {
          min: NAME_MIN,
          max: NAME_MAX,
        })}
        required
        requiredLabel={t("product.workspaces.dialog.required")}
        error={
          showName && nameError
            ? t(`product.workspaces.dialog.errors.${nameError}`)
            : undefined
        }
      >
        {(c) => (
          <Input
            {...c}
            ref={nameRef}
            value={name}
            autoComplete="off"
            onChange={(e) => setName(e.currentTarget.value)}
          />
        )}
      </FormField>
      <FormField
        label={t("product.workspaces.dialog.descriptionLabel")}
        description={t("product.workspaces.dialog.descriptionHint", {
          max: DESCRIPTION_MAX,
        })}
        error={
          showDesc
            ? t("product.workspaces.dialog.errors.descriptionTooLong")
            : undefined
        }
      >
        {(c) => (
          <Textarea
            {...c}
            ref={descRef}
            value={description}
            onChange={(e) => setDescription(e.currentTarget.value)}
          />
        )}
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          {t("product.workspaces.dialog.cancel")}
        </Button>
        <Button type="submit">
          {mode === "create"
            ? t("product.workspaces.dialog.create")
            : t("product.workspaces.dialog.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
