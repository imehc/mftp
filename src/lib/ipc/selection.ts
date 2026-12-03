import { commands, type SelectionAction } from "~/bindings";
import { unwrapCommand, voidCommand } from "~/lib/ipc-result";

export const selectionStatus = () => unwrapCommand(commands.selectionStatus());
export const selectionCurrent = () =>
  unwrapCommand(commands.selectionCurrent());
export const selectionAction = (action: SelectionAction) =>
  voidCommand(commands.selectionAction(action));
