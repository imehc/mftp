import { Trans, useLingui } from "@lingui/react/macro";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import type { TodoNoteDraft, TodoNoteSaveInput } from "~/bindings";
import CandidateInput from "~/components/CandidateInput";
import { AnimatedHeight } from "~/components/motion";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { InlineErrorBanner } from "~/components/workbench";
import { MaterialInput } from "~/components/workbench/MaterialInput";
import { describeError } from "~/lib/errors";
import { firstFormError } from "~/lib/form-errors";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { TodoItem } from "~/types";

import { useTodoEditor } from "./hooks/use-todo-editor";
import type {
  NoteEditorHandle,
  NoteEditorStatus,
} from "./notes/TodoNoteEditor";
import { useNoteDraft } from "./notes/use-note-draft";
import TodoSchedulePicker from "./TodoSchedulePicker";

const TodoNoteEditor = lazy(() => import("./notes/TodoNoteEditor"));

interface TodoItemDialogProps {
  liquid: boolean;
  open: boolean;
  busy: boolean;
  item: TodoItem | null;
  categories: string[];
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: TodoNoteSaveInput) => Promise<void>;
}

export default function TodoItemDialog(props: TodoItemDialogProps) {
  const closeHandlerRef = useRef<(open: boolean) => void>(props.onOpenChange);
  const [discard, setDiscard] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      closeHandlerRef.current(false);
      return;
    }
    props.onOpenChange(true);
  }

  return (
    <>
      <Dialog open={props.open} onOpenChange={handleOpenChange}>
        <DialogLayoutContent
          placement="responsive-sheet"
          className="md:max-w-xl"
          aria-describedby={undefined}
          showCloseButton={false}
        >
          {props.open ? (
            <TodoItemSession
              key={props.item?.id ?? "new"}
              {...props}
              closeHandlerRef={closeHandlerRef}
              onRequestDiscard={() => setDiscard(true)}
            />
          ) : null}
        </DialogLayoutContent>
      </Dialog>
      <AlertDialog open={discard} onOpenChange={setDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>放弃未保存的修改？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>未保存的文字和图片将被丢弃，已保存的备注不受影响。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>继续编辑</Trans>
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                setDiscard(false);
                props.onOpenChange(false);
              }}
            >
              <Trans>放弃修改</Trans>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TodoItemSession({
  closeHandlerRef,
  onRequestDiscard,
  ...props
}: TodoItemDialogProps & {
  closeHandlerRef: React.RefObject<(open: boolean) => void>;
  onRequestDiscard: () => void;
}) {
  const { t } = useLingui();
  const { draft, error, retry } = useNoteDraft(props.item?.id ?? null);
  useEffect(() => {
    if (!draft) {
      closeHandlerRef.current = props.onOpenChange;
    }
  }, [draft, closeHandlerRef, props.onOpenChange]);
  if (draft) {
    return (
      <TodoItemForm
        {...props}
        draft={draft}
        closeHandlerRef={closeHandlerRef}
        onRequestDiscard={onRequestDiscard}
      />
    );
  }
  return (
    <>
      <DialogLayoutHeader showCloseButton>
        <DialogTitle>
          {props.item ? <Trans>编辑待办</Trans> : <Trans>新建待办</Trans>}
        </DialogTitle>
      </DialogLayoutHeader>
      <DialogLayoutBody>
        {error ? (
          <InlineErrorBanner
            action={
              <Button type="button" variant="outline" size="xs" onClick={retry}>
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(error, t)}
          </InlineErrorBanner>
        ) : (
          <div
            className="text-muted-foreground flex items-center gap-2 py-6 text-xs"
            role="status"
          >
            <Spinner className="size-3.5" />
            <Trans>正在读取备注</Trans>
          </div>
        )}
      </DialogLayoutBody>
      <DialogLayoutFooter>
        <Button variant="outline" onClick={() => props.onOpenChange(false)}>
          <Trans>取消</Trans>
        </Button>
      </DialogLayoutFooter>
    </>
  );
}

function TodoItemForm({
  liquid,
  busy,
  item,
  draft,
  categories,
  onOpenChange,
  onSubmit,
  closeHandlerRef,
  onRequestDiscard,
}: TodoItemDialogProps & {
  draft: TodoNoteDraft;
  closeHandlerRef: React.RefObject<(open: boolean) => void>;
  onRequestDiscard: () => void;
}) {
  const desktop = useDesktopLayout();
  const TitleInput = isDesktopPlatform() ? MaterialInput : Input;
  const [mobileTab, setMobileTab] = useState<"basic" | "notes">("basic");
  const editorRef = useRef<NoteEditorHandle | null>(null);
  const hasNotes = draft.document.blocks.length > 0;
  const [status, setStatus] = useState<NoteEditorStatus>({
    draftId: draft.id,
    ready: false,
    blocked: true,
  });
  const form = useTodoEditor({
    draft,
    canSubmit: () => !busy && !!editorRef.current?.canSave(),
    onSubmit: (input) => {
      const editor = editorRef.current;
      if (!editor?.canSave()) return Promise.resolve();
      return onSubmit({ ...input, document: editor.document() });
    },
  });

  function requestClose(open: boolean) {
    if (open || busy || form.state.isSubmitting) return;
    if (!form.state.isDefaultValue || editorRef.current?.isDirty())
      onRequestDiscard();
    else onOpenChange(false);
  }

  useEffect(() => {
    closeHandlerRef.current = requestClose;
  });

  return (
    <>
      <DialogLayoutHeader showCloseButton>
        <DialogTitle>
          {item ? <Trans>编辑待办</Trans> : <Trans>新建待办</Trans>}
        </DialogTitle>
      </DialogLayoutHeader>
      <DialogLayoutBody>
        {!desktop ? (
          <Tabs
            value={mobileTab}
            onValueChange={(value) => {
              if (value === "basic" || value === "notes") setMobileTab(value);
            }}
            className="mb-3 gap-0"
          >
            <TabsList
              size={liquid ? "md" : undefined}
              className="grid w-full grid-cols-2"
            >
              <TabsTrigger value="basic">
                <Trans>任务</Trans>
              </TabsTrigger>
              <TabsTrigger value="notes" className="gap-1.5">
                <Trans>备注</Trans>
                {hasNotes ? (
                  <span
                    aria-hidden
                    className="bg-primary size-1.5 rounded-full"
                  />
                ) : null}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
        <form
          id="todo-item-form"
          data-todo-form={liquid ? "" : undefined}
          className="p-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !desktop &&
              mobileTab === "notes" &&
              !form.state.values.title.trim()
            ) {
              setMobileTab("basic");
            }
            void form.handleSubmit();
          }}
        >
          <fieldset disabled={busy}>
            <AnimatedHeight
              transitionKey={desktop ? "desktop" : mobileTab}
              innerClassName={!desktop ? "min-h-72" : undefined}
            >
              <FieldGroup density="compact">
                <div
                  hidden={!desktop && mobileTab !== "basic"}
                  className="flex flex-col gap-3"
                >
                  <form.Field name="title">
                    {(field) => {
                      const error = firstFormError(field.state.meta.errors);
                      return (
                        <Field data-invalid={!!error}>
                          <FieldLabel htmlFor="todo-title">
                            <Trans>标题</Trans>
                          </FieldLabel>
                          <TitleInput
                            id="todo-title"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                            aria-invalid={!!error}
                            aria-describedby={
                              error ? "todo-title-error" : undefined
                            }
                            autoFocus={desktop && !item}
                          />
                          {error ? (
                            <FieldError id="todo-title-error">
                              {error}
                            </FieldError>
                          ) : null}
                        </Field>
                      );
                    }}
                  </form.Field>

                  <FieldGroup
                    density="compact"
                    className="md:grid md:grid-cols-2"
                  >
                    <form.Field name="category">
                      {(field) => (
                        <Field>
                          <FieldLabel htmlFor="todo-category">
                            <Trans>分类</Trans>
                          </FieldLabel>
                          <CandidateInput
                            id="todo-category"
                            candidates={categories}
                            required={false}
                            value={field.state.value}
                            onChange={field.handleChange}
                          />
                        </Field>
                      )}
                    </form.Field>
                    <form.Field name="priority">
                      {(field) => (
                        <Field>
                          <FieldLabel htmlFor="todo-priority">
                            <Trans>优先级</Trans>
                          </FieldLabel>
                          <ToggleGroup
                            type="single"
                            id="todo-priority"
                            variant={liquid ? "segmented" : "outline"}
                            materialSize={liquid ? "md" : undefined}
                            className={
                              liquid
                                ? "w-full *:data-[slot=toggle-group-item]:flex-1"
                                : "w-fit max-w-full"
                            }
                            value={field.state.value}
                            onValueChange={(value) => {
                              if (
                                value === "" ||
                                value === "high" ||
                                value === "medium" ||
                                value === "low"
                              )
                                field.handleChange(value);
                            }}
                          >
                            <ToggleGroupItem value="high">
                              <Trans>高</Trans>
                            </ToggleGroupItem>
                            <ToggleGroupItem value="medium">
                              <Trans>中</Trans>
                            </ToggleGroupItem>
                            <ToggleGroupItem value="low">
                              <Trans>低</Trans>
                            </ToggleGroupItem>
                          </ToggleGroup>
                        </Field>
                      )}
                    </form.Field>
                    <form.Field name="dueDate">
                      {(dateField) => (
                        <form.Field name="dueTime">
                          {(timeField) => {
                            const error = firstFormError(
                              timeField.state.meta.errors,
                            );
                            return (
                              <Field
                                className="md:col-span-2"
                                data-invalid={!!error}
                              >
                                <FieldLabel htmlFor="todo-schedule">
                                  <Trans>计划时间</Trans>
                                </FieldLabel>
                                <TodoSchedulePicker
                                  date={dateField.state.value}
                                  time={timeField.state.value}
                                  error={!!error}
                                  onChange={(date, time) => {
                                    dateField.handleChange(date);
                                    timeField.handleChange(time);
                                  }}
                                />
                                {error ? (
                                  <FieldError id="todo-time-error">
                                    {error}
                                  </FieldError>
                                ) : null}
                              </Field>
                            );
                          }}
                        </form.Field>
                      )}
                    </form.Field>
                  </FieldGroup>
                </div>

                <div hidden={!desktop && mobileTab !== "notes"}>
                  <form.Field name="document">
                    {(field) => (
                      <Field>
                        {desktop ? (
                          <FieldLabel htmlFor="todo-notes">
                            <Trans>备注</Trans>
                          </FieldLabel>
                        ) : null}
                        <Suspense
                          fallback={
                            <div
                              className="flex min-h-36 items-center justify-center"
                              role="status"
                            >
                              <Spinner />
                              <span className="sr-only">
                                <Trans>正在加载编辑器</Trans>
                              </span>
                            </div>
                          }
                        >
                          <TodoNoteEditor
                            liquid={liquid}
                            draft={draft}
                            disabled={busy}
                            onChange={field.handleChange}
                            onStatus={setStatus}
                            onReady={(handle) => {
                              editorRef.current = handle;
                            }}
                          />
                        </Suspense>
                      </Field>
                    )}
                  </form.Field>
                </div>
              </FieldGroup>
            </AnimatedHeight>
          </fieldset>
        </form>
      </DialogLayoutBody>
      <DialogLayoutFooter>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => requestClose(false)}
        >
          <Trans>取消</Trans>
        </Button>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button
              type="submit"
              form="todo-item-form"
              disabled={isSubmitting || busy || !status.ready || status.blocked}
            >
              <Trans>保存</Trans>
            </Button>
          )}
        </form.Subscribe>
      </DialogLayoutFooter>
    </>
  );
}
