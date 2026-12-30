import {
  MAX_ACCOUNTS,
  parseUsernames,
  type SearchResponse,
  usernameKey,
} from "@follower-history/core";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useState,
} from "react";
import { searchAccounts } from "./api";
import { Avatar } from "./avatar";
import { Icon } from "./icons";
import { inputText } from "./messages";

/** The part being typed when the field holds a list. */
const lastPart = (text: string) => /[^\s,]*$/.exec(text)?.[0].replace(/^@/, "") ?? "";

export function Search({
  usernames,
  onAdd,
  inputRef,
}: {
  usernames: string[];
  onAdd: (usernames: string[]) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<SearchResponse["results"]>([]);
  const [active, setActive] = useState(-1);
  const isHome = usernames.length === 0;
  const query = lastPart(text);

  useEffect(() => {
    setActive(-1);
    if (!/^\w{2,15}$/.test(query)) {
      setResults([]);
      return;
    }
    // Aborting the previous request also means answers cannot arrive out of order.
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchAccounts(query, controller.signal).then(setResults, () => {
        // Suggestions are optional: typing a full name always works.
        if (!controller.signal.aborted) setResults([]);
      });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const shown = new Set(usernames.map(usernameKey));
  const options = results.filter((result) => !shown.has(usernameKey(result.username)));

  /** Adds everything or, with a reason, nothing: what was typed stays to be corrected. */
  function add(input: string) {
    const parsed = parseUsernames(input);
    const [bad] = parsed.invalid;
    const added = parsed.usernames.filter((name) => !shown.has(usernameKey(name)));
    let problem = "";
    if (bad !== undefined) {
      problem = inputText.invalid(input.includes(",") ? bad : input.trim());
    } else if (parsed.usernames.length === 0) {
      problem = inputText.empty;
    } else if (added.length === 0) {
      problem = inputText.shown(parsed.usernames);
    } else if (usernames.length + added.length > MAX_ACCOUNTS) {
      problem = inputText.full(usernames.length, added.length);
    }
    setMessage(problem);
    setResults([]);
    inputRef.current?.focus();
    if (problem) return;
    onAdd(added);
    setText("");
  }

  const choose = (username: string) =>
    add(`${text.slice(0, text.length - query.length).replace(/@$/, "")}${username}`);

  function onKeyDown(event: KeyboardEvent) {
    if (options.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // One extra position, -1, means "what I typed".
      const count = options.length + 1;
      setActive(((active + 1 + step + count) % count) - 1);
    } else if (event.key === "Escape") {
      setResults([]);
    }
  }

  /** A one-line field drops line breaks, which would run a pasted list together. */
  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text");
    if (!/[\r\n]/.test(pasted.trim())) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    const list = pasted.trim().replace(/\s*[\r\n]+\s*/g, ", ");
    setText(
      text.slice(0, selectionStart ?? undefined) + list + text.slice(selectionEnd ?? text.length),
    );
    setMessage("");
  }

  const activeOption = options[active];
  return (
    <search className="search-area">
      <form
        className="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (activeOption) choose(activeOption.username);
          else add(text);
        }}
      >
        <label className="sr-only" htmlFor={`${id}-input`}>
          X usernames, separated by commas
        </label>
        <span className="at" aria-hidden="true">
          @
        </span>
        <input
          id={`${id}-input`}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? `${id}-${active}` : undefined}
          aria-describedby={`${id}-message`}
          aria-invalid={message !== ""}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={isHome ? "username, username" : "Add an account"}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setMessage("");
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => setResults([])}
        />
        <button type="submit" className="btn primary">
          {isHome ? "Show history" : "Add"}
        </button>
      </form>
      <div
        id={`${id}-list`}
        className="suggestions"
        role="listbox"
        aria-label="Accounts already tracked"
        hidden={options.length === 0}
      >
        {options.map((option, i) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the input handles the keys of a combobox
          <div
            key={option.id}
            id={`${id}-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === active}
            // Keeps focus in the input, so its blur does not close the list first.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(option.username)}
          >
            <Avatar size={20} name={option.displayName || option.username} url={option.avatarUrl} />
            <bdi>{option.displayName}</bdi>
            <span className="muted">@{option.username}</span>
          </div>
        ))}
      </div>
      <div id={`${id}-message`} role="alert">
        {message && (
          <p className="message">
            <Icon name="warning" />
            {message}
          </p>
        )}
      </div>
    </search>
  );
}
