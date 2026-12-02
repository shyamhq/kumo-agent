import { useCallback, useMemo, useState, type ReactElement, type RefObject } from "react";
import type {
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
  TextInputSelectionChangeEventData,
} from "react-native";
import { Autocomplete, type AutocompleteOption } from "@/components/ui/autocomplete";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useAutocomplete } from "@/hooks/use-autocomplete";
import { findActiveMention, replaceMention } from "@/utils/mention-autocomplete";
import { matchPeople, personMention, type MentionPerson } from "@/utils/person-mentions";

const MAX_OPTIONS = 5;

interface MentionPickerInput {
  inputRef: RefObject<EditingTextInputHandle | null>;
  people: readonly MentionPerson[];
  /** The input's text, which the caller keeps; a pick writes the mention into it. */
  text: string;
  onTextChange: (text: string) => void;
}

export interface MentionPicker {
  onSelectionChange: (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => void;
  onKeyPress: (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => void;
  /** The people matching the `@` being typed, to render by the input; null when there is none. */
  list: ReactElement | null;
}

/**
 * `@` people in a plain text input, with the composer's own suggestion list: arrows move, Enter or
 * Tab picks, Escape closes. The input gets `onSelectionChange` and `onKeyPress`; the caller renders
 * `list` next to it.
 */
export function useMentionPicker({
  inputRef,
  people,
  text,
  onTextChange,
}: MentionPickerInput): MentionPicker {
  const [cursor, setCursor] = useState(0);
  // The `@` Escape closed the list for, so it stays closed while that mention is typed.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const mention = findActiveMention({ text, cursorIndex: cursor });
  const query = mention && mention.start !== dismissedAt ? mention.query : null;
  const options = useMemo<AutocompleteOption[]>(
    () =>
      query === null
        ? []
        : matchPeople(people, query)
            .slice(0, MAX_OPTIONS)
            .map((p) => ({ id: p.id, label: p.name, icon: "person" })),
    [people, query],
  );

  const pick = useCallback(
    (option: AutocompleteOption) => {
      if (!mention) return;
      const replacement = `${personMention({ id: option.id, name: option.label })} `;
      const next = replaceMention({ text, mention, replacement });
      const at = mention.start + replacement.length;
      inputRef.current?.replaceText(next, { start: at, end: at });
      setCursor(at);
      onTextChange(next);
    },
    [inputRef, mention, onTextChange, text],
  );
  const dismiss = useCallback(() => setDismissedAt(mention?.start ?? null), [mention]);
  const autocomplete = useAutocomplete({
    isVisible: options.length > 0,
    options,
    query: query ?? "",
    onSelectOption: pick,
    onEscape: dismiss,
  });

  const onSelectionChange = useCallback(
    (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) =>
      setCursor(event.nativeEvent.selection.start),
    [],
  );
  const { onKeyPress: keyPress } = autocomplete;
  const onKeyPress = useCallback(
    (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      keyPress({ key: event.nativeEvent.key, preventDefault: () => event.preventDefault() });
    },
    [keyPress],
  );

  const list =
    options.length > 0 ? (
      <Autocomplete options={options} selectedIndex={autocomplete.selectedIndex} onSelect={pick} />
    ) : null;
  return { onSelectionChange, onKeyPress, list };
}
