import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Archive, ArrowDown, ArrowUp, Calendar, CalendarClock, Check, ChevronDown, ChevronRight, Clock3, Download, ExternalLink,
  Flag, FolderOpen, GripVertical, History, Image, Link2, Menu, MessageCircle, MessageSquare, MoreHorizontal, Palette, Pencil, Plus, RotateCcw, Search, Settings, Trash2, Upload, Users, X,
} from "lucide-react";
import type { AppInfo, ContextType, ListMetaField, Note, NoteComment, NoteEvent, NoteInput, NoteLink, SearchScope, SearchStatus, Section } from "./types";
import { completionCountdownSeconds, contextLabels, DEFAULT_LIST_META_ORDER, extractImageSources, filterPeopleSuggestions, formatDate, groupNotesBySection, isOverdue, normalizeContactPeople, normalizeListMetaOrder, sanitizeHtml, toDateTimeInput, UNSECTIONED_ID } from "./lib";
import dittoIcon from "../build/icon-ui.png";
import { Changelog } from "./Changelog";

type Filter = "open" | "overdue" | "completed" | "all" | "flagged" | "trash";
type NewNoteTarget = "main" | "external";
type CompletionDelay = 0 | 3 | 5 | 10;
type PendingCompletion = { deadline: number; finalizing: boolean; childCount: number; includeChildren: boolean };

const storedCompletionDelay = (): CompletionDelay => {
  const stored = localStorage.getItem("ditto-completion-delay");
  if (stored === null) return 5;
  const value = Number(stored);
  return value === 0 || value === 3 || value === 5 || value === 10 ? value : 5;
};

const storedListMetaOrder = (): ListMetaField[] => {
  try { return normalizeListMetaOrder(JSON.parse(localStorage.getItem("ditto-list-meta-order") ?? "null")); }
  catch { return [...DEFAULT_LIST_META_ORDER]; }
};

const themes = [
  { id: "arctic", name: "Arctic Blue", description: "Klar och produktiv", colors: ["#2563EB", "#EFF6FF", "#F8FAFC", "#172033"] },
  { id: "sage", name: "Modern Sage", description: "Lugn och mänsklig", colors: ["#16856B", "#E7F5F0", "#F7F9F6", "#1D2B27"] },
  { id: "coral", name: "Warm Coral", description: "Energisk och varm", colors: ["#E45745", "#FFF0EC", "#FAF8F5", "#2D2523"] },
  { id: "midnight", name: "Midnight Violet", description: "Mörk och fokuserad", colors: ["#A78BFA", "#27233A", "#161521", "#F4F2FF"] },
  { id: "coolors-fiery-ocean", name: "Fiery Ocean", description: "Havsblått och vinrött", colors: ["#780000", "#C1121F", "#FDF0D5", "#003049", "#669BBC"] },
  { id: "coolors-black-gold", name: "Black & Gold Elegance", description: "Midnattsblått och guld", colors: ["#000000", "#14213D", "#FCA311", "#E5E5E5", "#FFFFFF"] },
  { id: "coolors-earthy-forest", name: "Earthy Forest Hues", description: "Skogsgrönt och stenbeige", colors: ["#DAD7CD", "#A3B18A", "#588157", "#3A5A40", "#344E41"] },
  { id: "coolors-fresh-greens", name: "Fresh Greens", description: "Lövgrönt och krämvitt", colors: ["#386641", "#6A994E", "#A7C957", "#F2E8CF", "#BC4749"] },
  { id: "coolors-olive-garden", name: "Olive Garden Feast", description: "Olivgrönt och koppar", colors: ["#606C38", "#283618", "#FEFAE0", "#DDA15E", "#BC6C25"] },
  { id: "coolors-ocean-blue", name: "Ocean Blue Serenity", description: "Isblått och marinblått", colors: ["#03045E", "#023E8A", "#0077B6", "#0096C7", "#00B4D8", "#48CAE4", "#90E0EF", "#ADE8F4", "#CAF0F8"] },
  { id: "coolors-sunny-beach", name: "Sunny Beach Day", description: "Turkost och solgult", colors: ["#264653", "#2A9D8F", "#E9C46A", "#F4A261", "#E76F51"] },
  { id: "coolors-summer-ocean", name: "Summer Ocean Breeze", description: "Havsblått och korallrött", colors: ["#E63946", "#F1FAEE", "#A8DADC", "#457B9D", "#1D3557"] },
  { id: "coolors-golden-fields", name: "Golden Summer Fields", description: "Sandbeige och dämpat grönt", colors: ["#CCD5AE", "#E9EDC9", "#FEFAE0", "#FAEDCD", "#D4A373"] },
  { id: "coolors-dark-sunset", name: "Dark Sunset", description: "Vinrött och bärnsten", colors: ["#335C67", "#FFF3B0", "#E09F3E", "#9E2A2B", "#540B0E"] },
  { id: "coolors-ocean-breeze", name: "Ocean Breeze", description: "Djupblått och cyantoner", colors: ["#03045E", "#0077B6", "#00B4D8", "#90E0EF", "#CAF0F8"] },
  { id: "coolors-rose-petal", name: "Rose Petal", description: "Rosenrosa och ljusblått", colors: ["#880D1E", "#DD2D4A", "#F26A8D", "#F49CBB", "#CBEEF3"] },
  { id: "coolors-fiery-red", name: "Fiery Red Sunset", description: "Midnattsblått och eldorange", colors: ["#03071E", "#370617", "#6A040F", "#9D0208", "#D00000", "#DC2F02", "#E85D04", "#F48C06", "#FAA307", "#FFBA08"] },
  { id: "coolors-bold-berry", name: "Bold Berry", description: "Bärtoner och persika", colors: ["#F9DBBD", "#FFA5AB", "#DA627D", "#A53860", "#450920"] },
  { id: "coolors-cherry-bloom", name: "Cherry Blossom Bloom", description: "Körsbärsrött och puderrosa", colors: ["#590D22", "#800F2F", "#A4133C", "#C9184A", "#FF4D6D", "#FF758F", "#FF8FA3", "#FFB3C1", "#FFCCD5", "#FFF0F3"] },
  { id: "coolors-ocean-sunset-gold", name: "Ocean Sunset", description: "Djup turkos och guld", colors: ["#177E89", "#084C61", "#DB3A34", "#FFC857", "#323031"] },
  { id: "coolors-refreshing-summer", name: "Refreshing Summer Fun", description: "Himmelsblått och apelsin", colors: ["#8ECAE6", "#219EBC", "#023047", "#FFB703", "#FB8500"] },
  { id: "coolors-mystic-garden", name: "Mystic Garden", description: "Aubergine och silvergrönt", colors: ["#BFC3BA", "#A9ACA9", "#60495A", "#3F3244", "#2F2235"] },
  { id: "coolors-bold-hues", name: "Bold Hues", description: "Indigo, magenta och cyan", colors: ["#F72585", "#7209B7", "#3A0CA3", "#4361EE", "#4CC9F0"] },
  { id: "coolors-ocean-sunset-peach", name: "Ocean Sunset", description: "Skifferblått och persika", colors: ["#355070", "#6D597A", "#B56576", "#E56B6F", "#EAAC8B"] },
  { id: "coolors-neutral-earth", name: "Neutral Earth Tones", description: "Jordbrunt och blågrått", colors: ["#0A0908", "#22333B", "#EAE0D5", "#C6AC8F", "#5E503F"] },
  { id: "coolors-beach-sunset", name: "Beach Sunset", description: "Havsblått och mint", colors: ["#BEE9E8", "#62B6CB", "#1B4965", "#CAE9FF", "#5FA8D3"] },
  { id: "coolors-soft-sand", name: "Soft Sand", description: "Sand och varm greige", colors: ["#EDEDE9", "#D6CCC2", "#F5EBE0", "#E3D5CA", "#D5BDAF"] },
  { id: "coolors-earthy-tones", name: "Earthy Tones", description: "Olivgrönt och varm ockra", colors: ["#F0EAD2", "#DDE5B6", "#ADC178", "#A98467", "#6C584C"] },
] as const;

type ThemeId = typeof themes[number]["id"];

const emptyDraft = (): NoteInput => ({ title: "", bodyHtml: "", dueAt: null, context: null, contactPeople: [], parentId: null, sectionId: null, draftStartedAt: new Date().toISOString() });
function storedCollapsedSections() {
  try { return new Set<string>(JSON.parse(localStorage.getItem("ditto-collapsed-sections") ?? "[]")); }
  catch { return new Set<string>(); }
}

export default function App() {
  const externalMode = useMemo(() => new URLSearchParams(window.location.search).get("external") === "1", []);
  const externalNoteId = useMemo(() => new URLSearchParams(window.location.search).get("noteId"), []);
  const externalDraftToken = useMemo(() => new URLSearchParams(window.location.search).get("draftToken"), []);
  const [notes, setNotes] = useState<Note[]>([]);
  const [trashNotes, setTrashNotes] = useState<Note[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [searchResults, setSearchResults] = useState<Note[]>([]);
  const [search, setSearch] = useState("");
  const [searchScope, setSearchScope] = useState<SearchScope>("all");
  const [searchStatus, setSearchStatus] = useState<SearchStatus>("all");
  const [personSuggestions, setPersonSuggestions] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("open");
  const [draft, setDraft] = useState<NoteInput | null>(null);
  const [selected, setSelected] = useState<Note | null>(null);
  const [events, setEvents] = useState<NoteEvent[] | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(storedCollapsedSections);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gallery, setGallery] = useState<{ images: string[]; index: number; title: string } | null>(null);
  const [linkNoteId, setLinkNoteId] = useState<string | null>(null);
  const [commentDialog, setCommentDialog] = useState<Note | null>(null);
  const [parentNote, setParentNote] = useState<Note | null>(null);
  const [theme, setTheme] = useState<ThemeId>(() => {
    const savedTheme = localStorage.getItem("ditto-theme");
    return themes.find(option => option.id === savedTheme)?.id ?? "midnight";
  });
  const [newNoteTarget, setNewNoteTarget] = useState<NewNoteTarget>(() => (localStorage.getItem("ditto-new-note-target") as NewNoteTarget) || "main");
  const [completionDelay, setCompletionDelay] = useState<CompletionDelay>(storedCompletionDelay);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [cleanupCounts, setCleanupCounts] = useState<{ olderThan30: number; olderThan10: number; all: number } | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<Note | "all" | null>(null);
  const [completionChoice, setCompletionChoice] = useState<{ note: Note; openChildCount: number } | null>(null);
  const [showListDescription, setShowListDescription] = useState(() => localStorage.getItem("ditto-list-description") !== "false");
  const [showListImages, setShowListImages] = useState(() => localStorage.getItem("ditto-list-images") !== "false");
  const [showListContacts, setShowListContacts] = useState(() => localStorage.getItem("ditto-list-contacts") !== "false");
  const [listMetaOrder, setListMetaOrder] = useState<ListMetaField[]>(storedListMetaOrder);
  const [pendingCompletions, setPendingCompletions] = useState<Record<string, PendingCompletion>>({});
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
  const completionTimers = useRef<Map<string, number>>(new Map());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterBeforeSearch = useRef<Filter>("open");
  const hasPendingCompletions = Object.keys(pendingCompletions).length > 0;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("ditto-theme", theme);
  }, [theme]);

  useEffect(() => localStorage.setItem("ditto-new-note-target", newNoteTarget), [newNoteTarget]);
  useEffect(() => localStorage.setItem("ditto-completion-delay", String(completionDelay)), [completionDelay]);
  useEffect(() => { void window.ditto.getAppInfo().then(setAppInfo); }, []);
  useEffect(() => localStorage.setItem("ditto-list-description", String(showListDescription)), [showListDescription]);
  useEffect(() => localStorage.setItem("ditto-list-images", String(showListImages)), [showListImages]);
  useEffect(() => localStorage.setItem("ditto-list-contacts", String(showListContacts)), [showListContacts]);
  useEffect(() => localStorage.setItem("ditto-list-meta-order", JSON.stringify(listMetaOrder)), [listMetaOrder]);
  useEffect(() => localStorage.setItem("ditto-collapsed-sections", JSON.stringify([...collapsedSections])), [collapsedSections]);
  useEffect(() => {
    if (!hasPendingCompletions) return;
    setCountdownNow(Date.now());
    const interval = window.setInterval(() => setCountdownNow(Date.now()), 200);
    return () => window.clearInterval(interval);
  }, [hasPendingCompletions]);
  useEffect(() => () => {
    completionTimers.current.forEach(timer => window.clearTimeout(timer));
    completionTimers.current.clear();
  }, []);

  useEffect(() => {
    if (!externalMode) return;
    if (!externalNoteId && externalDraftToken) {
      void window.ditto.takeWindowDraft(externalDraftToken).then(draft => draft ? setDraft(draft) : window.ditto.closeWindow());
      return;
    }
    if (externalNoteId) void Promise.all([
      window.ditto.getNote(externalNoteId),
      externalDraftToken ? window.ditto.takeWindowDraft(externalDraftToken) : Promise.resolve(null),
    ]).then(([note, draft]) => note ? setSelected(draft ? { ...note, ...draft } : note) : window.ditto.closeWindow());
  }, [externalMode, externalNoteId, externalDraftToken]);

  useEffect(() => {
    const parentId = (draft ?? selected)?.parentId;
    if (!parentId) { setParentNote(null); return; }
    let active = true;
    void window.ditto.getNote(parentId).then(note => { if (active) setParentNote(note); });
    return () => { active = false; };
  }, [draft?.parentId, selected?.parentId]);

  const loadSearch = async (term = search, scope = searchScope, status = searchStatus) => {
    const exact = scope !== "all" && personSuggestions.some(person => person.localeCompare(term.trim(), "sv-SE", { sensitivity: "accent" }) === 0);
    setSearchResults(term.trim() ? await window.ditto.listNotes(term, scope, status, exact) : []);
  };
  const load = async () => {
    const requests: Promise<unknown>[] = [window.ditto.listNotes("", "all", "all").then(setNotes), window.ditto.listTrash().then(setTrashNotes), window.ditto.listSections().then(setSections)];
    if (search.trim()) requests.push(loadSearch());
    if (searchScope !== "all") requests.push(window.ditto.listPeople(searchScope).then(setPersonSuggestions));
    await Promise.all(requests);
  };
  useEffect(() => { void Promise.all([window.ditto.listNotes("", "all", "all").then(setNotes), window.ditto.listTrash().then(setTrashNotes), window.ditto.listSections().then(setSections)]); }, []);
  useEffect(() => {
    if (!search.trim()) { setSearchResults([]); return; }
    const timer = window.setTimeout(() => void loadSearch(search, searchScope, searchStatus), 180);
    return () => window.clearTimeout(timer);
  }, [search, searchScope, searchStatus, personSuggestions]);
  useEffect(() => window.ditto.onNotesChanged(() => { void load(); }), [search, searchScope, searchStatus, personSuggestions]);
  useEffect(() => {
    if (searchScope === "all") { setPersonSuggestions([]); return; }
    void window.ditto.listPeople(searchScope).then(setPersonSuggestions);
  }, [searchScope]);

  const roots = useMemo(() => notes.filter((note) => !note.parentId), [notes]);
  const linkNote = notes.find(note => note.id === linkNoteId);
  const children = useMemo(() => {
    const map = new Map<string, Note[]>();
    notes.filter((note) => note.parentId).forEach((note) => map.set(note.parentId!, [...(map.get(note.parentId!) ?? []), note]));
    return map;
  }, [notes]);
  const trashIds = useMemo(() => new Set(trashNotes.map(note => note.id)), [trashNotes]);
  const trashRoots = useMemo(() => trashNotes.filter(note => !note.parentId || !trashIds.has(note.parentId)), [trashNotes, trashIds]);
  const trashChildren = useMemo(() => {
    const map = new Map<string, Note[]>();
    trashNotes.filter(note => note.parentId && trashIds.has(note.parentId)).forEach(note => map.set(note.parentId!, [...(map.get(note.parentId!) ?? []), note]));
    return map;
  }, [trashNotes, trashIds]);
  const purgeCount = useMemo(() => {
    if (!purgeTarget) return 0;
    if (purgeTarget === "all") return trashNotes.length;
    const countTree = (id: string): number => 1 + (trashChildren.get(id) ?? []).reduce((total, child) => total + countTree(child.id), 0);
    return countTree(purgeTarget.id);
  }, [purgeTarget, trashChildren, trashNotes.length]);
  const emptyChildren = useMemo(() => new Map<string, Note[]>(), []);
  const searching = Boolean(search.trim());
  const searchScopeLabel = searchScope === "contact-people" ? "FÖLJ UPP MED" : searchScope === "context-people" ? "PERSON I SAMMANHANG" : "ALLA FÄLT";
  const searchStatusLabel = searchStatus === "open" ? "ÖPPNA" : searchStatus === "completed" ? "KLARA" : "ALLA";
  const visible = (searching ? searchResults : filter === "trash" ? trashRoots : filter === "flagged" ? notes.filter(note => note.flagged) : roots).filter((note) => {
    if (searching) return true;
    if (filter === "trash") return true;
    if (filter === "flagged") return true;
    if (filter === "all") return true;
    if (filter === "completed") return note.status === "completed";
    if (filter === "overdue") return isOverdue(note);
    return note.status === "open";
  });
  const sectionGroups = useMemo(() => groupNotesBySection(visible, sections), [visible, sections]);

  const toggleSection = (id: string) => setCollapsedSections(previous => {
    const next = new Set(previous);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const clearSearch = (restoreFilter = true) => {
    setSearch("");
    setSearchResults([]);
    setSearchScope("all");
    setSearchStatus("all");
    if (restoreFilter) setFilter(filterBeforeSearch.current);
  };
  const updateSearch = (value: string) => {
    if (!searching && value.trim()) filterBeforeSearch.current = filter;
    if (searching && !value.trim()) { clearSearch(true); return; }
    setSearch(value);
  };
  const selectFilter = (nextFilter: Filter) => {
    filterBeforeSearch.current = nextFilter;
    setFilter(nextFilter);
    clearSearch(false);
  };
  const searchForPerson = (person: string, scope: Exclude<SearchScope, "all">) => {
    if (!searching) filterBeforeSearch.current = filter;
    setSearchScope(scope);
    setSearchStatus("open");
    setSearch(person);
  };

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  };

  const createNewNote = () => {
    const note = emptyDraft();
    if (newNoteTarget === "external") void window.ditto.openNoteWindow(null, note);
    else setDraft(note);
  };

  const save = async (input: NoteInput) => {
    setBusy(true);
    try {
      await window.ditto.saveNote(input);
      if (externalMode) { await window.ditto.closeWindow(); return; }
      setDraft(null);
      setSelected(null);
      await load();
      notify(input.id ? "Anteckningen uppdaterades" : "Anteckningen skapades");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Anteckningen kunde inte sparas");
    } finally { setBusy(false); }
  };

  const removePendingCompletion = (id: string) => {
    setPendingCompletions(previous => {
      if (!previous[id]) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  const finalizeCompletion = async (id: string, includeChildren: boolean) => {
    completionTimers.current.delete(id);
    setPendingCompletions(previous => previous[id]
      ? { ...previous, [id]: { ...previous[id], finalizing: true } }
      : previous);
    try {
      await window.ditto.completeNote(id, includeChildren);
      await load();
    } catch {
      notify("Anteckningen kunde inte markeras som klar");
    } finally {
      removePendingCompletion(id);
    }
  };

  const startCompletion = async (note: Note, includeChildren: boolean, childCount: number) => {
    if (completionTimers.current.has(note.id)) return;
    if (completionDelay === 0) {
      try {
        await window.ditto.completeNote(note.id, includeChildren);
        await load();
      } catch {
        notify("Anteckningen kunde inte markeras som klar");
      }
      return;
    }
    const delayMilliseconds = completionDelay * 1_000;
    const deadline = Date.now() + delayMilliseconds;
    setCountdownNow(Date.now());
    setPendingCompletions(previous => ({ ...previous, [note.id]: { deadline, finalizing: false, childCount, includeChildren } }));
    const timer = window.setTimeout(() => void finalizeCompletion(note.id, includeChildren), delayMilliseconds);
    completionTimers.current.set(note.id, timer);
  };

  const undoCompletion = (id: string) => {
    const timer = completionTimers.current.get(id);
    if (timer !== undefined) window.clearTimeout(timer);
    completionTimers.current.delete(id);
    removePendingCompletion(id);
  };

  const toggle = async (note: Note) => {
    if (note.status === "completed") {
      await window.ditto.toggleNote(note.id);
      await load();
      return;
    }
    if (!note.parentId) {
      const openChildCount = await window.ditto.getOpenDescendantCount(note.id);
      if (openChildCount > 0) {
        setCompletionChoice({ note, openChildCount });
        return;
      }
    }
    await startCompletion(note, false, 0);
  };

  const toggleFlag = async (note: Note) => {
    await window.ditto.toggleFlag(note.id);
    await load();
    notify(note.flagged ? "Flaggan togs bort" : "Anteckningen flaggades");
  };

  const promote = async (note: Note) => {
    await window.ditto.promoteNote(note.id);
    setSelected(null);
    await load();
    notify("Underanteckningen är nu en huvudanteckning");
  };

  const remove = async (note: Note) => {
    if (!confirm(`Flytta ”${note.title}”${children.has(note.id) ? " och dess underanteckningar" : ""} till papperskorgen?`)) return;
    const result = await window.ditto.trashNote(note.id);
    if (externalMode) { await window.ditto.closeWindow(); return; }
    setSelected(null);
    await load();
    notify(result.count === 1 ? "Anteckningen flyttades till papperskorgen" : `${result.count} anteckningar flyttades till papperskorgen`);
  };

  const restore = async (note: Note) => {
    const result = await window.ditto.restoreNote(note.id);
    await load();
    notify(result.count === 1 ? "Anteckningen återställdes" : `${result.count} anteckningar återställdes`);
  };

  const showHistory = async (note: Note) => {
    setSelected(note);
    setEvents(await window.ditto.getEvents(note.id));
  };

  const exportData = async () => {
    const result = await window.ditto.exportData();
    if (!result.canceled) notify("Backupen exporterades");
  };

  const importData = async () => {
    const replace = confirm("Klicka OK för att ersätta all data. Klicka Avbryt för att slå ihop backupen med befintliga anteckningar.");
    const result = await window.ditto.importData(replace);
    if (!result.canceled) { await load(); notify(replace ? "Backupen återställdes" : "Backupen importerades"); }
  };

  const openCompletedCleanup = async () => setCleanupCounts(await window.ditto.getCompletedCleanupCounts());
  const trashCompleted = async (olderThanDays: 30 | 10 | null) => {
    setBusy(true);
    try {
      const result = await window.ditto.trashCompleted(olderThanDays);
      setCleanupCounts(null);
      await load();
      notify(`${result.count} ${result.count === 1 ? "avklarad anteckning flyttades" : "avklarade anteckningar flyttades"} till papperskorgen`);
    } finally { setBusy(false); }
  };
  const purgeTrash = async () => {
    if (!purgeTarget) return;
    setBusy(true);
    try {
      const result = purgeTarget === "all" ? await window.ditto.purgeDeleted() : await window.ditto.purgeNote(purgeTarget.id);
      setPurgeTarget(null);
      await load();
      notify(`${result.count} ${result.count === 1 ? "anteckning raderades permanent" : "anteckningar raderades permanent"}`);
    } finally { setBusy(false); }
  };

  return <div className={externalMode ? "app-shell external-mode" : "app-shell"}>
    <aside className="sidebar">
      <div className="brand"><img className="brand-mark" src={dittoIcon} alt="" /><span>Ditto</span></div>
      <nav>
        <NavButton active={!searching && filter === "open"} icon={<Archive />} label="Öppna" count={roots.filter(n => n.status === "open").length} onClick={() => selectFilter("open")} />
        <NavButton active={!searching && filter === "overdue"} icon={<Clock3 />} label="Försenade" count={roots.filter(n => isOverdue(n)).length} onClick={() => selectFilter("overdue")} />
        <NavButton active={!searching && filter === "flagged"} icon={<Flag />} label="Flaggade" count={notes.filter(n => n.flagged).length} onClick={() => selectFilter("flagged")} />
        <NavButton active={!searching && filter === "completed"} icon={<Check />} label="Klara" count={roots.filter(n => n.status === "completed").length} onClick={() => selectFilter("completed")} />
        <NavButton active={!searching && filter === "all"} icon={<Menu />} label="Alla" count={roots.length} onClick={() => selectFilter("all")} />
        <NavButton active={!searching && filter === "trash"} icon={<Trash2 />} label="Papperskorg" count={trashNotes.length} onClick={() => selectFilter("trash")} />
        {searching && <NavButton active icon={<Search />} label="Sökning" count={searchResults.length} onClick={() => searchInputRef.current?.focus()} />}
      </nav>
      <div className="sidebar-bottom">
        <button onClick={() => setSettingsOpen(true)}><Settings /> Inställningar</button>
        <button onClick={exportData}><Download /> Exportera data</button>
        <button onClick={importData}><Upload /> Importera data</button>
      </div>
    </aside>

    <main>
      <header className="topbar">
        <div className="search">
          <Search />
          <select className="search-scope" aria-label="Sök i" value={searchScope} onChange={(event) => { const scope = event.target.value as SearchScope; setSearchScope(scope); setSearchStatus(scope === "all" ? "all" : "open"); }}>
            <option value="all">Alla fält</option>
            <option value="contact-people">Följ upp med</option>
            <option value="context-people">Person i sammanhang</option>
          </select>
          <input ref={searchInputRef} aria-label="Sök" list={searchScope === "all" ? undefined : "person-suggestions"} placeholder={searchScope === "all" ? "Sök anteckningar eller personer…" : "Skriv eller välj ett namn…"} value={search} onChange={(e) => updateSearch(e.target.value)} onKeyDown={(event) => { if (event.key === "Escape" && searching) { event.preventDefault(); clearSearch(true); } }} />
          {searching && <button type="button" className="clear-search" aria-label="Rensa sökning" title="Rensa sökning (Esc)" onClick={() => clearSearch(true)}><X /></button>}
          {searchScope !== "all" && <select className="search-status" aria-label="Status" value={searchStatus} onChange={(event) => setSearchStatus(event.target.value as SearchStatus)}><option value="open">Öppna</option><option value="all">Alla</option><option value="completed">Klara</option></select>}
          {searchScope !== "all" && <datalist id="person-suggestions">{personSuggestions.map(person => <option key={person} value={person} />)}</datalist>}
        </div>
        <button className="primary" onClick={createNewNote}><Plus /> Ny anteckning</button>
      </header>

      <section className="content">
        <div className="heading-row">
          <div>{searching && <p className="eyebrow">{`SÖKER I ${searchScopeLabel}${searchScope === "all" ? "" : ` · ${searchStatusLabel}`}`}</p>}<h1>{searching ? `Sökresultat för ”${search.trim()}”` : filter === "open" ? "Öppna anteckningar" : filter === "overdue" ? "Försenade" : filter === "completed" ? "Klara" : filter === "flagged" ? "Flaggade" : filter === "trash" ? "Papperskorg" : "Alla anteckningar"}</h1></div>
          <div className="heading-actions"><span>{filter === "trash" && !searching ? trashNotes.length : visible.length} {(filter === "trash" && !searching ? trashNotes.length : visible.length) === 1 ? "anteckning" : "anteckningar"}</span>{filter === "completed" && !searching && <button className="cleanup-button" onClick={openCompletedCleanup}><Trash2 /> Flytta avklarade till papperskorgen</button>}{filter === "trash" && !searching && <button className="cleanup-button empty-trash-button" disabled={!trashNotes.length} onClick={() => setPurgeTarget("all")}><Trash2 /> Töm papperskorgen</button>}</div>
        </div>
        {filter !== "trash" && <QuickCapture onCreate={(title) => setDraft({ ...emptyDraft(), title })} />}

        <div className="note-list">
          {filter === "trash" && !searching ? <>
            {trashRoots.map(note => <TrashCard key={note.id} note={note} childMap={trashChildren} onRestore={restore} onPurge={setPurgeTarget} />)}
            {!trashNotes.length && <div className="empty trash-empty"><div className="empty-check"><Trash2 /></div><h2>Papperskorgen är tom</h2><p>Anteckningar som flyttas hit kan återställas innan de raderas permanent.</p></div>}
          </> : <>{sectionGroups.map(group => <section className="note-section" key={group.id}>
            <button type="button" className="note-section-header" aria-expanded={!collapsedSections.has(group.id)} onClick={() => toggleSection(group.id)}>
              {collapsedSections.has(group.id) ? <ChevronRight /> : <ChevronDown />}<FolderOpen /><strong>{group.name}</strong><span>{group.notes.length}</span>
            </button>
            {!collapsedSections.has(group.id) && <div className="note-section-items">{group.notes.map((note) => <NoteCard key={note.id} note={note} childMap={searching ? emptyChildren : children}
            expandedIds={expanded} onExpand={(id) => setExpanded(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; })}
            showDescription={showListDescription} showImages={showListImages} showContacts={showListContacts} metaOrder={listMetaOrder}
            pendingCompletions={pendingCompletions} countdownNow={countdownNow} onUndoCompletion={undoCompletion}
            onSearchPerson={searchForPerson}
            onToggle={toggle} onFlag={toggleFlag} onPromote={promote} onEdit={(item) => { setSelected(item); setEvents(null); }} onHistory={showHistory} onComments={setCommentDialog}
            onDelete={remove} onSubnote={(parent) => setDraft({ ...emptyDraft(), parentId: parent.id })}
            onImages={(images, title) => setGallery({ images, index: 0, title })} onLinks={setLinkNoteId} onOpenWindow={(item) => void window.ditto.openNoteWindow(item.id)} />)}</div>}
          </section>)}
          {!visible.length && <div className="empty"><div className="empty-check"><Check /></div><h2>Allt är klart</h2><p>Det finns inga anteckningar i den här vyn.</p><button className="primary" onClick={createNewNote}><Plus /> Skapa en anteckning</button></div>}
          </>}
        </div>
      </section>
    </main>

    {(draft || selected) && <EditorPanel key={(draft ?? selected)?.id ?? "new"} initial={draft ?? selected!} parentNote={parentNote} sections={sections} events={events} busy={busy}
      onClose={() => { if (externalMode) void window.ditto.closeWindow(); else { setDraft(null); setSelected(null); setEvents(null); } }} onSave={save} onHistory={selected ? () => showHistory(selected) : undefined}
      onDelete={selected ? () => remove(selected) : undefined}
      onOpenParent={parentNote ? () => { setDraft(null); setSelected(parentNote); setEvents(null); } : undefined}
      onOpenWindow={selected && !externalMode ? (input) => {
        void window.ditto.openNoteWindow(selected.id, input).then(() => {
          setSelected(null);
          setEvents(null);
          setParentNote(null);
        });
      } : undefined} />}
    {settingsOpen && <SettingsPanel sections={sections} onSections={setSections} theme={theme} onTheme={setTheme} newNoteTarget={newNoteTarget} onNewNoteTarget={setNewNoteTarget} completionDelay={completionDelay} onCompletionDelay={setCompletionDelay} showListDescription={showListDescription} onShowListDescription={setShowListDescription} showListImages={showListImages} onShowListImages={setShowListImages} showListContacts={showListContacts} onShowListContacts={setShowListContacts} listMetaOrder={listMetaOrder} onListMetaOrder={setListMetaOrder} appInfo={appInfo} onClose={() => setSettingsOpen(false)} />}
    {completionChoice && <CompletionChoiceDialog note={completionChoice.note} openChildCount={completionChoice.openChildCount} onAll={() => { const choice = completionChoice; setCompletionChoice(null); void startCompletion(choice.note, true, choice.openChildCount); }} onOnlyParent={() => { const choice = completionChoice; setCompletionChoice(null); void startCompletion(choice.note, false, 0); }} onClose={() => setCompletionChoice(null)} />}
    {cleanupCounts && <CompletedCleanupDialog counts={cleanupCounts} busy={busy} onDelete={trashCompleted} onClose={() => setCleanupCounts(null)} />}
    {purgeTarget && <PermanentDeleteDialog count={purgeCount} noteTitle={purgeTarget === "all" ? undefined : purgeTarget.title} busy={busy} onConfirm={purgeTrash} onClose={() => setPurgeTarget(null)} />}
    {gallery && <ImageGallery title={gallery.title} images={gallery.images} index={gallery.index} onIndex={(index) => setGallery({ ...gallery, index })} onClose={() => setGallery(null)} />}
    {linkNote && <LinkListDialog title={linkNote.title} links={linkNote.links} onClose={() => setLinkNoteId(null)} />}
    {commentDialog && notes.some(n => n.id === commentDialog.id) && <CommentsDialog note={notes.find(n => n.id === commentDialog.id)!} onClose={() => setCommentDialog(null)} />}
    {toast && <div className="toast"><Check />{toast}</div>}
  </div>;
}

function NavButton({ active, icon, label, count, onClick }: { active: boolean; icon: React.ReactNode; label: string; count: number; onClick(): void }) {
  return <button className={active ? "active" : ""} onClick={onClick}>{icon}<span>{label}</span><b>{count}</b></button>;
}

function TrashCard({ note, childMap, onRestore, onPurge, nested = false }: { note: Note; childMap: Map<string, Note[]>; onRestore(note: Note): void; onPurge(note: Note): void; nested?: boolean }) {
  const children = childMap.get(note.id) ?? [];
  return <article className="trash-card">
    <div className="trash-card-main">
      <div className="trash-card-icon"><Trash2 /></div>
      <div className="trash-card-copy">
        <h3>{note.title}</h3>
        {note.bodyHtml && <div className="preview" onClick={openRichTextLink} dangerouslySetInnerHTML={{ __html: sanitizeHtml(note.bodyHtml) }} />}
        <div className="trash-card-meta"><span>{note.status === "completed" ? "Klar" : "Öppen"}</span>{note.deletedAt && <span>Flyttad {formatDate(note.deletedAt, true)}</span>}{children.length > 0 && <span>{children.length} {children.length === 1 ? "underanteckning" : "underanteckningar"}</span>}</div>
      </div>
      <div className="trash-card-actions">
        {!nested && <button type="button" className="restore-button" onClick={() => onRestore(note)}><RotateCcw /> Återställ{children.length > 0 ? " alla" : ""}</button>}
        <button type="button" className="purge-note-button" onClick={() => onPurge(note)}><Trash2 /> Radera permanent</button>
      </div>
    </div>
    {children.length > 0 && <div className="trash-children">{children.map(child => <TrashCard key={child.id} note={child} childMap={childMap} onRestore={onRestore} onPurge={onPurge} nested />)}</div>}
  </article>;
}

function QuickCapture({ onCreate }: { onCreate(title: string): void }) {
  const [title, setTitle] = useState("");
  const submit = (event: React.FormEvent) => { event.preventDefault(); if (title.trim()) { onCreate(title.trim()); setTitle(""); } };
  return <form className="quick-capture" onSubmit={submit}><Plus /><input aria-label="Snabb anteckning" autoComplete="off" placeholder="Skriv en snabb anteckning och tryck Enter…" value={title} onChange={(e) => setTitle(e.target.value)} /><kbd>↵</kbd></form>;
}

function CompletionChoiceDialog({ note, openChildCount, onAll, onOnlyParent, onClose }: { note: Note; openChildCount: number; onAll(): void; onOnlyParent(): void; onClose(): void }) {
  return <div className="scrim cleanup-scrim" role="dialog" aria-modal="true" aria-labelledby="completion-choice-title" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="cleanup-dialog completion-choice-dialog">
      <div className="completion-choice-icon"><Check /></div>
      <h2 id="completion-choice-title">Markera som klar?</h2>
      <p>”{note.title}” har {openChildCount} {openChildCount === 1 ? "öppen underanteckning" : "öppna underanteckningar"}.</p>
      <div className="completion-choice-options">
        <button className="complete-all" onClick={onAll}><span><strong>Alla anteckningar</strong><small>Markera huvudanteckningen och {openChildCount} {openChildCount === 1 ? "underanteckning" : "underanteckningar"} som klara</small></span><Check /></button>
        <button onClick={onOnlyParent}><span><strong>Endast huvudanteckningen</strong><small>Låt underanteckningarna förbli öppna</small></span></button>
      </div>
      <button className="secondary cleanup-cancel" onClick={onClose}>Avbryt</button>
    </div>
  </div>;
}

function CompletedCleanupDialog({ counts, busy, onDelete, onClose }: {
  counts: { olderThan30: number; olderThan10: number; all: number };
  busy: boolean;
  onDelete(days: 30 | 10 | null): void;
  onClose(): void;
}) {
  return <div className="scrim cleanup-scrim" role="dialog" aria-modal="true" aria-labelledby="cleanup-title" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="cleanup-dialog">
      <div className="cleanup-icon"><Trash2 /></div>
      <h2 id="cleanup-title">Flytta avklarade till papperskorgen</h2>
      <p>Välj hur gamla anteckningar ska vara, räknat från tidpunkten då de markerades som klara.</p>
      <div className="cleanup-options">
        <button disabled={busy || counts.olderThan30 === 0} onClick={() => onDelete(30)}><span><strong>Äldre än 30 dagar</strong><small>Behåll nyligen avklarade</small></span><b>{counts.olderThan30}</b></button>
        <button disabled={busy || counts.olderThan10 === 0} onClick={() => onDelete(10)}><span><strong>Äldre än 10 dagar</strong><small>Rensa mer aggressivt</small></span><b>{counts.olderThan10}</b></button>
        <button className="delete-all" disabled={busy || counts.all === 0} onClick={() => onDelete(null)}><span><strong>Alla avklarade</strong><small>Flytta oavsett datum</small></span><b>{counts.all}</b></button>
      </div>
      <div className="cleanup-note">Öppna underanteckningar bevaras och flyttas till huvudnivån.</div>
      <button className="secondary cleanup-cancel" disabled={busy} onClick={onClose}>Avbryt</button>
    </div>
  </div>;
}

function PermanentDeleteDialog({ count, noteTitle, busy, onConfirm, onClose }: { count: number; noteTitle?: string; busy: boolean; onConfirm(): void; onClose(): void }) {
  return <div className="scrim cleanup-scrim" role="dialog" aria-modal="true" aria-labelledby="purge-title" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="cleanup-dialog purge-dialog">
      <div className="cleanup-icon"><Trash2 /></div>
      <h2 id="purge-title">{noteTitle ? "Radera permanent?" : "Töm papperskorgen?"}</h2>
      <p>{noteTitle && <>”{noteTitle}”{count > 1 ? ` och dess ${count - 1} ${count === 2 ? "underanteckning" : "underanteckningar"}` : ""} tas bort fullständigt från databasen. </>}{!noteTitle && <>{count} {count === 1 ? "anteckning i papperskorgen tas" : "anteckningar i papperskorgen tas"} bort fullständigt från databasen. </>}Det går inte att ångra.</p>
      <div className="purge-actions"><button className="secondary" disabled={busy} onClick={onClose}>Avbryt</button><button className="purge-confirm" disabled={busy || count === 0} onClick={onConfirm}>{busy ? "Raderar…" : `Radera ${count} permanent`}</button></div>
    </div>
  </div>;
}

function ThemePreview({ theme }: { theme: ThemeId }) {
  return <span className="theme-preview" data-theme={theme} aria-hidden="true">
    <span className="preview-sidebar" />
    <span className="preview-content"><i /><i /><i /></span>
  </span>;
}

function ThemePicker({ theme, onTheme }: { theme: ThemeId; onTheme(theme: ThemeId): void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const active = themes.find(option => option.id === theme);
  const open = () => {
    dialog.current?.showModal();
    selected.current?.focus();
  };
  const close = () => dialog.current?.close();

  return <>
    <div className="theme-summary">
      <ThemePreview theme={theme} />
      <span className="theme-info"><strong>{active?.name}</strong><small>{active?.description}</small></span>
      <button ref={trigger} type="button" className="secondary" aria-haspopup="dialog" onClick={open}>Byt tema</button>
    </div>
    <dialog ref={dialog} className="link-list-dialog theme-dialog" aria-labelledby={titleId}
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <header>
        <div><h2 id={titleId}>Välj färgtema</h2><p>Temat ändras direkt när du väljer det.</p></div>
        <button type="button" aria-label="Stäng temaväljaren" onClick={close}><X /></button>
      </header>
      <div className="theme-grid">
        {themes.map(option => <button key={option.id} ref={theme === option.id ? selected : undefined} type="button"
          className={`theme-option ${theme === option.id ? "selected" : ""}`} onClick={() => onTheme(option.id)} aria-pressed={theme === option.id}>
          <ThemePreview theme={option.id} />
          <span className="theme-info"><strong>{option.name}</strong><small>{option.description}</small></span>
          <span className="theme-swatches" aria-hidden="true">{option.colors.map(color => <i key={color} style={{ background: color }} />)}</span>
          {theme === option.id && <span className="selected-check" aria-hidden="true"><Check /></span>}
        </button>)}
      </div>
      <button type="button" className="secondary link-list-close" onClick={close}>Klar</button>
    </dialog>
  </>;
}

function SettingsPanel({ sections, onSections, theme, onTheme, newNoteTarget, onNewNoteTarget, completionDelay, onCompletionDelay, showListDescription, onShowListDescription, showListImages, onShowListImages, showListContacts, onShowListContacts, listMetaOrder, onListMetaOrder, appInfo, onClose }: { sections: Section[]; onSections(sections: Section[]): void; theme: ThemeId; onTheme(theme: ThemeId): void; newNoteTarget: NewNoteTarget; onNewNoteTarget(target: NewNoteTarget): void; completionDelay: CompletionDelay; onCompletionDelay(delay: CompletionDelay): void; showListDescription: boolean; onShowListDescription(value: boolean): void; showListImages: boolean; onShowListImages(value: boolean): void; showListContacts: boolean; onShowListContacts(value: boolean): void; listMetaOrder: ListMetaField[]; onListMetaOrder(order: ListMetaField[]): void; appInfo: AppInfo | null; onClose(): void }) {
  return <div className="scrim" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <aside className="panel settings-panel">
      <PanelHeader title="Inställningar" onClose={onClose} />
      <div className="settings-content">
        <div className="settings-heading"><Palette /><div><h3>Färgtema</h3></div></div>
        <ThemePicker theme={theme} onTheme={onTheme} />
        <hr />
        <div className="settings-heading"><FolderOpen /><div><h3>Sektioner</h3><p>Skapa sektioner och bestäm i vilken ordning de visas.</p></div></div>
        <SectionSettings sections={sections} onSections={onSections} />
        <hr />
        <div className="settings-heading"><Plus /><div><h3>Nya anteckningar</h3><p>Välj var redigeraren ska öppnas när du klickar på Ny anteckning.</p></div></div>
        <div className="target-options">
          <button className={newNoteTarget === "main" ? "target-option selected" : "target-option"} onClick={() => onNewNoteTarget("main")} aria-pressed={newNoteTarget === "main"}>
            <Menu /><span><strong>Huvudfönstret</strong><small>Öppna redigeringspanelen i Ditto</small></span>{newNoteTarget === "main" && <Check />}
          </button>
          <button className={newNoteTarget === "external" ? "target-option selected" : "target-option"} onClick={() => onNewNoteTarget("external")} aria-pressed={newNoteTarget === "external"}>
            <ExternalLink /><span><strong>Nytt fönster</strong><small>Öppna en fristående redigerare</small></span>{newNoteTarget === "external" && <Check />}
          </button>
        </div>
        <hr />
        <div className="settings-heading"><Clock3 /><div><h3>Nedräkning vid slutförande</h3><p>Välj hur länge en avklarad anteckning kan ångras innan den sparas som klar.</p></div></div>
        <div className="completion-delay-options" role="radiogroup" aria-label="Nedräkning vid slutförande">
          {([0, 3, 5, 10] as CompletionDelay[]).map(delay => <button key={delay} type="button" className={completionDelay === delay ? "selected" : ""} role="radio" aria-checked={completionDelay === delay} onClick={() => onCompletionDelay(delay)}>{delay === 0 ? "Ingen nedräkning" : `${delay} sekunder`}{completionDelay === delay && <Check />}</button>)}
        </div>
        <hr />
        <div className="settings-heading"><Menu /><div><h3>Listvisning</h3><p>Välj vilket innehåll som ska visas på anteckningskorten.</p></div></div>
        <div className="list-preferences">
          <label className="preference-row"><span><strong>Visa beskrivning</strong><small>Visa en förhandsvisning av anteckningens text</small></span><input type="checkbox" checked={showListDescription} onChange={(event) => onShowListDescription(event.target.checked)} /><i aria-hidden="true" /></label>
          <label className="preference-row"><span><strong>Visa bilder</strong><small>Visa den första bilden som miniatyr</small></span><input type="checkbox" checked={showListImages} onChange={(event) => onShowListImages(event.target.checked)} /><i aria-hidden="true" /></label>
          <label className="preference-row"><span><strong>Visa ”Följ upp med”</strong><small>Personer du behöver kontakta, stämma av med eller återkomma till.</small></span><input type="checkbox" checked={showListContacts} onChange={(event) => onShowListContacts(event.target.checked)} /><i aria-hidden="true" /></label>
        </div>
        <div className="metadata-order-heading"><strong>Ordning på information</strong><small>Dra eller använd pilarna för att ändra ordningen på anteckningskorten.</small></div>
        <MetadataOrderSettings order={listMetaOrder} onOrder={onListMetaOrder} />
        <hr />
        {appInfo && <McpSettings info={appInfo} />}
        <div className="about-ditto">
          <img className="about-mark" src={dittoIcon} alt="" />
          <div>
            <h3>Om Ditto</h3>
            <p>{appInfo ? `Ditto ${appInfo.version} (build ${appInfo.buildNumber})` : "Läser versionsinformation…"}</p>
            <Changelog />
            <p className="copyright-notice">Copyright Franz Granlund</p>
          </div>
        </div>
      </div>
    </aside>
  </div>;
}

function McpSettings({ info }: { info: AppInfo }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [client, setClient] = useState<"claude" | "codex">("claude");
  const [copied, setCopied] = useState("");
  useEffect(() => {
    void window.ditto.getMcpEnabled().then(setEnabled).catch(() => setError("MCP-inställningen kunde inte läsas."));
  }, []);
  const changeEnabled = async (value: boolean) => {
    setSaving(true);
    setError("");
    try {
      await window.ditto.setMcpEnabled(value);
      setEnabled(value);
      setCopied("");
    } catch {
      setError("MCP-inställningen kunde inte sparas. Försök igen.");
    } finally {
      setSaving(false);
    }
  };
  return <section className="mcp-settings">
    <div className="settings-heading"><Link2 /><div><h3>MCP-integration</h3><p>Ge en lokal klient åtkomst till dina Ditto-anteckningar.</p></div></div>
    <div className="list-preferences">
      <label className="preference-row">
        <span><strong>Aktivera MCP</strong></span>
        <input type="checkbox" role="switch" checked={enabled === true} disabled={enabled === null || saving}
          onChange={event => void changeEnabled(event.target.checked)} />
        <i aria-hidden="true" />
      </label>
      {error && <p className="mcp-settings-error section-error" role="alert">{error}</p>}
      {enabled && <div className="mcp-config">
        <p>En ansluten klient kan läsa anteckningar, historik och papperskorg. Med skrivåtkomst kan den även redigera anteckningar, kommentarer och sektioner samt flytta anteckningar till papperskorgen.</p>
        <p>Ditto {info.version} (build {info.buildNumber})</p><code>{info.command}</code>
        <label className="mcp-client">MCP-klient
          <select value={client} onChange={event => {
            setClient(event.target.value === "codex" ? "codex" : "claude");
            setCopied("");
          }}>
            <option value="claude">Claude Desktop (JSON)</option>
            <option value="codex">Codex (TOML)</option>
          </select>
        </label>
        {client === "codex" && <p>Lägg till ett av alternativen i <code>~/.codex/config.toml</code>. Om <code>[mcp_servers.ditto]</code> redan finns, ersätt det blocket.</p>}
        {[true, false].map(readonly => {
          const label = readonly ? "Läsåtkomst" : "Läs- och skrivåtkomst";
          const args = [...info.args, "--mcp", ...(readonly ? ["--read-only"] : [])];
          // JSON escapes also work in TOML basic strings. TOML additionally requires escaping DEL.
          const config = client === "codex"
            ? `[mcp_servers.ditto]\ncommand = ${JSON.stringify(info.command)}\nargs = ${JSON.stringify(args)}`.replace(/\x7f/g, "\\u007F")
            : JSON.stringify({ mcpServers: { ditto: { command: info.command, args } } }, null, 2);
          return <details key={label}><summary>{label}</summary><pre>{config}</pre>
            <button type="button" className="secondary" onClick={async () => {
              try { await navigator.clipboard.writeText(config); setCopied(label); }
              catch { setCopied("Markera och kopiera konfigurationen ovan."); }
            }}>Kopiera konfiguration</button></details>;
        })}<small role="status">{copied && (copied.startsWith("Markera") ? copied : copied + " kopierad")}</small>
      </div>}
    </div>
    <hr />
  </section>;
}

const listMetaOptions: Record<ListMetaField, { label: string; icon: React.ReactNode }> = {
  due: { label: "Deadline", icon: <Calendar /> },
  context: { label: "Sammanhang", icon: <MessageSquare /> },
  "context-time": { label: "Tidpunkt", icon: <Clock3 /> },
  contacts: { label: "Följ upp med", icon: <Users /> },
};

function MetadataOrderSettings({ order, onOrder }: { order: ListMetaField[]; onOrder(order: ListMetaField[]): void }) {
  const [draggedField, setDraggedField] = useState<ListMetaField | null>(null);
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    onOrder(next);
  };
  const drop = (target: ListMetaField) => {
    if (!draggedField || draggedField === target) return;
    const next = order.filter(field => field !== draggedField);
    next.splice(next.indexOf(target), 0, draggedField);
    setDraggedField(null);
    onOrder(next);
  };
  return <div className="metadata-order-list">
    {order.map((field, index) => <div className="metadata-order-row" key={field} onDragOver={event => event.preventDefault()} onDrop={() => drop(field)}>
      <span className="section-drag" draggable onDragStart={() => setDraggedField(field)} onDragEnd={() => setDraggedField(null)} title="Dra för att ändra ordning"><GripVertical aria-hidden="true" /></span>
      <span className="metadata-order-label">{listMetaOptions[field].icon}<strong>{listMetaOptions[field].label}</strong></span>
      <button type="button" title="Flytta upp" aria-label={`Flytta ${listMetaOptions[field].label} upp`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></button>
      <button type="button" title="Flytta ned" aria-label={`Flytta ${listMetaOptions[field].label} ned`} disabled={index === order.length - 1} onClick={() => move(index, 1)}><ArrowDown /></button>
    </div>)}
  </div>;
}

function SectionSettings({ sections, onSections }: { sections: Section[]; onSections(sections: Section[]): void }) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const refresh = async () => onSections(await window.ditto.listSections());
  const showError = (reason: unknown) => setError(reason instanceof Error ? reason.message : "Ändringen kunde inte sparas");
  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    try { await window.ditto.createSection(name); setName(""); setError(""); await refresh(); }
    catch (reason) { showError(reason); }
  };
  const rename = async (section: Section) => {
    const nextName = (editing[section.id] ?? section.name).trim();
    if (nextName === section.name) return;
    try { await window.ditto.renameSection(section.id, nextName); setError(""); await refresh(); }
    catch (reason) { setEditing(previous => ({ ...previous, [section.id]: section.name })); showError(reason); }
  };
  const reorder = async (ids: string[]) => {
    try { onSections(await window.ditto.reorderSections(ids)); setError(""); }
    catch (reason) { showError(reason); await refresh(); }
  };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const ids = sections.map(section => section.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void reorder(ids);
  };
  const drop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const ids = sections.map(section => section.id).filter(id => id !== draggedId);
    ids.splice(ids.indexOf(targetId), 0, draggedId);
    setDraggedId(null);
    void reorder(ids);
  };
  const remove = async (section: Section) => {
    if (!confirm(`Radera sektionen ”${section.name}”? Anteckningarna behålls och flyttas till ”Utan sektion”.`)) return;
    try { await window.ditto.deleteSection(section.id); setError(""); await refresh(); }
    catch (reason) { showError(reason); }
  };

  return <div className="section-settings">
    <form className="section-add" onSubmit={add}><input aria-label="Namn på ny sektion" value={name} onChange={event => setName(event.target.value)} placeholder="Ny sektion…" /><button className="primary" disabled={!name.trim()}><Plus /> Lägg till</button></form>
    {error && <p className="section-error" role="alert">{error}</p>}
    <div className="section-settings-list">
      {sections.map((section, index) => <div className="section-setting-row" key={section.id} onDragOver={event => event.preventDefault()} onDrop={() => drop(section.id)}>
        <span className="section-drag" draggable onDragStart={() => setDraggedId(section.id)} onDragEnd={() => setDraggedId(null)} title="Dra för att ändra ordning"><GripVertical aria-hidden="true" /></span>
        <input aria-label={`Namn på sektionen ${section.name}`} value={editing[section.id] ?? section.name} onChange={event => setEditing(previous => ({ ...previous, [section.id]: event.target.value }))} onBlur={() => void rename(section)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
        <button type="button" title="Flytta upp" aria-label={`Flytta ${section.name} upp`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></button>
        <button type="button" title="Flytta ned" aria-label={`Flytta ${section.name} ned`} disabled={index === sections.length - 1} onClick={() => move(index, 1)}><ArrowDown /></button>
        <button type="button" className="section-delete" title="Radera sektion" aria-label={`Radera ${section.name}`} onClick={() => void remove(section)}><Trash2 /></button>
      </div>)}
      {!sections.length && <p className="section-empty">Inga sektioner ännu. Alla anteckningar visas under ”Utan sektion”.</p>}
    </div>
  </div>;
}

function NoteCard({ note, childMap, expandedIds, onExpand, showDescription, showImages, showContacts, metaOrder, pendingCompletions, countdownNow, onUndoCompletion, onSearchPerson, onToggle, onFlag, onPromote, onEdit, onHistory, onComments, onDelete, onSubnote, onImages, onLinks, onOpenWindow }: {
  note: Note; childMap: Map<string, Note[]>; expandedIds: Set<string>; onExpand(id: string): void; showDescription: boolean; showImages: boolean; showContacts: boolean; metaOrder: ListMetaField[]; pendingCompletions: Record<string, PendingCompletion>; countdownNow: number; onUndoCompletion(id: string): void; onSearchPerson(person: string, scope: Exclude<SearchScope, "all">): void; onToggle(n: Note): void; onFlag(n: Note): void; onPromote(n: Note): void; onEdit(n: Note): void; onHistory(n: Note): void; onComments(n: Note): void; onDelete(n: Note): void; onSubnote(n: Note): void; onImages(images: string[], title: string): void; onLinks(noteId: string): void; onOpenWindow(n: Note): void;
}) {
  const images = extractImageSources(note.bodyHtml);
  const children = childMap.get(note.id) ?? [];
  const expanded = expandedIds.has(note.id);
  const pendingCompletion = pendingCompletions[note.id];
  const remainingSeconds = pendingCompletion ? completionCountdownSeconds(pendingCompletion.deadline, countdownNow) : 0;
  const visuallyCompleted = note.status === "completed" || Boolean(pendingCompletion);
  const renderMetadata = (field: ListMetaField) => {
    if (field === "due") return note.dueAt ? <span key={field} className={isOverdue(note) ? "due overdue" : "due"}><CalendarClock />{formatDate(note.dueAt, true)}</span> : null;
    if (field === "context") return note.context ? <span key={field} className="context-meta"><MessageSquare />{contextLabels[note.context.type]}{note.context.people.map(person => <button key={person} type="button" onClick={(event) => { event.stopPropagation(); onSearchPerson(person, "context-people"); }}>{person}</button>)}</span> : null;
    if (field === "context-time") return note.context?.occurredAt ? <span key={field} className="context-time"><Clock3 />{formatDate(note.context.occurredAt, true)}</span> : null;
    return showContacts && note.contactPeople.length > 0 ? <span key={field} className="contact-people-meta"><Users />{note.contactPeople.map(person => <button key={person} type="button" onClick={(event) => { event.stopPropagation(); onSearchPerson(person, "contact-people"); }}>{person}</button>)}</span> : null;
  };
  return <article className={`note-card ${visuallyCompleted ? "completed" : ""} ${pendingCompletion ? "pending-completion" : ""}`}>
    <div className="note-main">
      <button className="check" disabled={Boolean(pendingCompletion)} aria-label={note.status === "completed" ? "Öppna igen" : pendingCompletion ? "Väntar på att markeras som klar" : "Markera klar"} onClick={() => onToggle(note)}>{visuallyCompleted && <Check />}</button>
      <div className="note-copy" onClick={pendingCompletion ? undefined : () => onEdit(note)}>
        <div className="note-title"><h3>{note.title}</h3>{note.flagged && <Flag className="flag-marker" />}</div>
        {showDescription && note.bodyHtml && <div className="preview" onClick={openRichTextLink} dangerouslySetInnerHTML={{ __html: sanitizeHtml(note.bodyHtml) }} />}
        <div className="meta">
          {metaOrder.map(renderMetadata)}
          {note.parentId && <span className="subnote-label">Underanteckning</span>}
          {note.links.length > 0 && <button type="button" className="links-meta" onClick={(event) => { event.stopPropagation(); onLinks(note.id); }}><Link2 />{note.links.length} {note.links.length === 1 ? "länk" : "länkar"}</button>}
          {note.commentCount > 0 && <button type="button" className="comments-meta" onClick={(event) => { event.stopPropagation(); onComments(note); }}><MessageCircle />{note.commentCount} {note.commentCount === 1 ? "kommentar" : "kommentarer"}</button>}
        </div>
      </div>
      {showImages && images.length > 0 && <button className="note-thumbnail" disabled={Boolean(pendingCompletion)} onClick={() => onImages(images, note.title)} aria-label={`Visa ${images.length === 1 ? "bild" : `${images.length} bilder`}`}><img src={images[0]} alt="" />{images.length > 1 && <span><Image />{images.length}</span>}</button>}
      {!pendingCompletion && <div className="note-actions">
        <button className={note.flagged ? "flag-button flagged" : "flag-button"} title={note.flagged ? "Ta bort flagga" : "Flagga"} aria-label={note.flagged ? "Ta bort flagga" : "Flagga"} onClick={() => onFlag(note)}><Flag /></button>
        <button title="Öppna i nytt fönster" aria-label="Öppna i nytt fönster" onClick={() => onOpenWindow(note)}><ExternalLink /></button>
        <button title="Kommentarer" aria-label="Visa eller lägg till kommentarer" onClick={() => onComments(note)}><MessageCircle /></button>
        <button title="Historik" onClick={() => onHistory(note)}><History /></button>
        <button title="Ny underanteckning" onClick={() => onSubnote(note)}><Plus /></button>
        <details><summary><MoreHorizontal /></summary><div className="menu-pop"><button onClick={() => onEdit(note)}>Redigera</button>{note.parentId && <button onClick={() => onPromote(note)}><Menu /> Gör till huvudanteckning</button>}<button className="danger" onClick={() => onDelete(note)}><Trash2 /> Flytta till papperskorgen</button></div></details>
      </div>}
      {pendingCompletion && <div className="completion-overlay" role="status" aria-live="polite">
        <span className="completion-countdown">{pendingCompletion.finalizing ? <Check /> : Math.max(1, remainingSeconds)}</span>
        <strong>{pendingCompletion.childCount > 0
          ? pendingCompletion.finalizing
            ? `Markerar anteckningen och ${pendingCompletion.childCount} ${pendingCompletion.childCount === 1 ? "underanteckning" : "underanteckningar"} som klara…`
            : `Markerar alla ${pendingCompletion.childCount + 1} anteckningar om ${Math.max(1, remainingSeconds)} s`
          : pendingCompletion.finalizing ? "Markerar som klar…" : `Markeras som klar om ${Math.max(1, remainingSeconds)} s`}</strong>
        {!pendingCompletion.finalizing && <button type="button" onClick={() => onUndoCompletion(note.id)}>Ångra</button>}
      </div>}
    </div>
    {children.length > 0 && <>
      <button className="children-toggle" onClick={() => onExpand(note.id)}>{expanded ? <ChevronDown /> : <ChevronRight />}{children.length} underanteckningar</button>
      {expanded && <div className="children full-children">{children.map(child => <NoteCard key={child.id} note={child} childMap={childMap} expandedIds={expandedIds} onExpand={onExpand} showDescription={showDescription} showImages={showImages} showContacts={showContacts} metaOrder={metaOrder} pendingCompletions={pendingCompletions} countdownNow={countdownNow} onUndoCompletion={onUndoCompletion} onSearchPerson={onSearchPerson} onToggle={onToggle} onFlag={onFlag} onPromote={onPromote} onEdit={onEdit} onHistory={onHistory} onComments={onComments} onDelete={onDelete} onSubnote={onSubnote} onImages={onImages} onLinks={onLinks} onOpenWindow={onOpenWindow} />)}</div>}
    </>}
  </article>;
}

function ImageGallery({ title, images, index, onIndex, onClose }: { title: string; images: string[]; index: number; onIndex(index: number): void; onClose(): void }) {
  const previous = () => onIndex((index - 1 + images.length) % images.length);
  const next = () => onIndex((index + 1) % images.length);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft" && images.length > 1) previous();
      if (event.key === "ArrowRight" && images.length > 1) next();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  return <div className="gallery-scrim" role="dialog" aria-modal="true" aria-label={`Bilder för ${title}`} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="gallery">
      <header><div><h2>{title}</h2><span>{index + 1} av {images.length}</span></div><button onClick={onClose} aria-label="Stäng bildvisaren"><X /></button></header>
      <div className="gallery-stage">
        {images.length > 1 && <button className="gallery-arrow previous" onClick={previous} aria-label="Föregående bild"><ChevronRight /></button>}
        <img src={images[index]} alt={`Bild ${index + 1} av ${images.length}`} />
        {images.length > 1 && <button className="gallery-arrow next" onClick={next} aria-label="Nästa bild"><ChevronRight /></button>}
      </div>
      {images.length > 1 && <div className="gallery-strip">{images.map((image, imageIndex) => <button key={`${image.slice(0, 40)}-${imageIndex}`} className={index === imageIndex ? "active" : ""} onClick={() => onIndex(imageIndex)} aria-label={`Visa bild ${imageIndex + 1}`}><img src={image} alt="" /></button>)}</div>}
    </div>
  </div>;
}

function linkHostname(url: string) { try { return new URL(url).hostname || url; } catch { return url; } }

function linkTitle(link: NoteLink) { return link.text?.trim() || linkHostname(link.url); }

function LinkListDialog({ title, links, onClose }: { title: string; links: NoteLink[]; onClose(): void }) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [onClose]);
  return <div className="scrim cleanup-scrim" role="dialog" aria-modal="true" aria-labelledby="link-list-title" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="link-list-dialog">
      <header><div><h2 id="link-list-title">Länkar</h2><p>{title} · {links.length} {links.length === 1 ? "länk" : "länkar"}</p></div><button type="button" onClick={onClose} aria-label="Stäng"><X /></button></header>
      <div className="link-list-items">
        {!links.length && <p>Anteckningen har inga länkar.</p>}
        {links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer"><Link2 /><span><strong>{linkTitle(link)}</strong><small>{link.url}</small></span><b>Öppna i webbläsaren <ExternalLink /></b></a>)}
      </div>
      <button type="button" className="secondary link-list-close" onClick={onClose}>Stäng</button>
    </div>
  </div>;
}

function CommentsDialog({ note, onClose }: { note: Note; onClose(): void }) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [onClose]);
  return <div className="scrim cleanup-scrim" role="dialog" aria-modal="true" aria-labelledby="comments-title" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="comments-dialog">
      <header><div><h2 id="comments-title">Kommentarer</h2><p>{note.title}</p></div><button type="button" onClick={onClose} aria-label="Stäng"><X /></button></header>
      <div className="comments-dialog-content">
        <section className="comment-description"><h3>Beskrivning</h3>{note.bodyHtml ? <div onClick={openRichTextLink} dangerouslySetInnerHTML={{ __html: sanitizeHtml(note.bodyHtml) }} /> : <p>Ingen beskrivning.</p>}</section>
        <CommentThread noteId={note.id} />
      </div>
      <button type="button" className="secondary comments-close" onClick={onClose}>Stäng</button>
    </div>
  </div>;
}

function hasCommentContent(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  return Boolean(document.body.textContent?.trim() || document.body.querySelector("img[src]"));
}

function useRichTextFormatting(editor: React.RefObject<HTMLDivElement>) {
  const savedRange = useRef<Range | null>(null);
  const [linkEditorOpen, setLinkEditorOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const rememberSelection = () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && editor.current?.contains(selection.anchorNode)) savedRange.current = selection.getRangeAt(0).cloneRange();
  };
  const restoreSelection = () => {
    const root = editor.current;
    if (!root) return null;
    let range = savedRange.current?.cloneRange() ?? null;
    if (!range || !root.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
    }
    root.focus();
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return range;
  };
  const command = (name: string, value?: string) => {
    restoreSelection();
    document.execCommand(name, false, value);
    rememberSelection();
  };
  const openLinkEditor = () => {
    rememberSelection();
    const selectedText = savedRange.current?.toString() ?? "";
    setLinkText(selectedText);
    setLinkUrl(/^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(selectedText.trim()) ? selectedText.trim() : "");
    setLinkEditorOpen(true);
  };
  const closeLinkEditor = () => {
    setLinkEditorOpen(false);
    setLinkText("");
    setLinkUrl("");
  };
  const applyLink = () => {
    const enteredUrl = linkUrl.trim();
    if (!enteredUrl) return;
    const url = /^(https?:|mailto:|tel:)/i.test(enteredUrl) ? enteredUrl : `https://${enteredUrl}`;
    const selectedText = savedRange.current?.toString() ?? "";
    const visibleText = linkText.trim() || url;
    const range = restoreSelection();
    if (!range || !editor.current) return;
    const anchor = document.createElement("a");
    anchor.href = url;
    if (selectedText && visibleText === selectedText) anchor.append(range.extractContents());
    else {
      range.deleteContents();
      anchor.textContent = visibleText;
    }
    if (!anchor.textContent) anchor.textContent = visibleText;
    range.insertNode(anchor);
    const nextRange = document.createRange();
    nextRange.setStartAfter(anchor);
    nextRange.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(nextRange);
    savedRange.current = nextRange.cloneRange();
    editor.current.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: visibleText }));
    closeLinkEditor();
  };
  const toolbarMouseDown = (event: React.MouseEvent<HTMLButtonElement>) => {
    rememberSelection();
    event.preventDefault();
  };
  return { command, rememberSelection, toolbarMouseDown, linkEditorOpen, linkText, setLinkText, linkUrl, setLinkUrl, openLinkEditor, closeLinkEditor, applyLink };
}

function RichTextToolbar({ formatting }: { formatting: ReturnType<typeof useRichTextFormatting> }) {
  return <div className="editor-toolbar">
    <button type="button" aria-label="Fetstil" onMouseDown={formatting.toolbarMouseDown} onClick={() => formatting.command("bold")}><b>B</b></button>
    <button type="button" aria-label="Kursiv" onMouseDown={formatting.toolbarMouseDown} onClick={() => formatting.command("italic")}><i>I</i></button>
    <button type="button" aria-label="Lägg till länk" onMouseDown={formatting.toolbarMouseDown} onClick={formatting.openLinkEditor}><Link2 /></button>
    <span><Image /> Klistra in bilder direkt</span>
    {formatting.linkEditorOpen && <div className="link-editor">
      <label>Text<input autoFocus aria-label="Länktext" value={formatting.linkText} onChange={(event) => formatting.setLinkText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); formatting.applyLink(); } if (event.key === "Escape") formatting.closeLinkEditor(); }} placeholder="Text som ska visas" /></label>
      <label>URL<input aria-label="Länkens adress" value={formatting.linkUrl} onChange={(event) => formatting.setLinkUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); formatting.applyLink(); } if (event.key === "Escape") formatting.closeLinkEditor(); }} placeholder="https://…" /></label>
      <button type="button" className="link-editor-apply" disabled={!formatting.linkUrl.trim()} onClick={formatting.applyLink}>Lägg till</button>
      <button type="button" aria-label="Stäng länkdialog" onClick={formatting.closeLinkEditor}><X /></button>
    </div>}
  </div>;
}

function openRichTextLink(event: React.MouseEvent<HTMLElement>) {
  const anchor = (event.target as Element).closest("a[href]") as HTMLAnchorElement | null;
  if (!anchor) return;
  event.preventDefault();
  event.stopPropagation();
  window.open(anchor.href, "_blank", "noopener,noreferrer");
}

function CommentEditor({ initialHtml = "", submitLabel, busy, onSave, onCancel }: { initialHtml?: string; submitLabel: string; busy: boolean; onSave(html: string): Promise<boolean>; onCancel?: () => void }) {
  const editor = useRef<HTMLDivElement>(null);
  const formatting = useRichTextFormatting(editor);
  const [content, setContent] = useState(initialHtml);
  useEffect(() => { if (editor.current) editor.current.innerHTML = sanitizeHtml(initialHtml); setContent(initialHtml); }, [initialHtml]);
  const paste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const imageFile = Array.from(event.clipboardData.files).find(file => file.type.startsWith("image/"));
    if (!imageFile) return;
    event.preventDefault();
    const reader = new FileReader();
    reader.onload = () => { document.execCommand("insertImage", false, String(reader.result)); setContent(editor.current?.innerHTML ?? ""); };
    reader.readAsDataURL(imageFile);
  };
  const save = async () => {
    const html = sanitizeHtml(editor.current?.innerHTML ?? "");
    if (!hasCommentContent(html)) return;
    const saved = await onSave(html);
    if (saved && !onCancel && editor.current) { editor.current.innerHTML = ""; setContent(""); }
  };
  return <div className="comment-editor">
    <RichTextToolbar formatting={formatting} />
    <div ref={editor} className="comment-rich-editor" contentEditable suppressContentEditableWarning role="textbox" aria-label="Kommentar" aria-multiline="true" data-placeholder="Skriv en kommentar…" onInput={() => { setContent(editor.current?.innerHTML ?? ""); formatting.rememberSelection(); }} onKeyUp={formatting.rememberSelection} onMouseUp={formatting.rememberSelection} onFocus={formatting.rememberSelection} onPaste={paste} />
    <div className="comment-editor-actions">{onCancel && <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Avbryt</button>}<button type="button" className="primary" disabled={busy || !hasCommentContent(content)} onClick={() => void save()}>{busy ? "Sparar…" : submitLabel}</button></div>
  </div>;
}

function CommentThread({ noteId }: { noteId: string }) {
  const [comments, setComments] = useState<NoteComment[]>([]);
  const [editing, setEditing] = useState<NoteComment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loadComments = async () => setComments(await window.ditto.listComments(noteId));
  useEffect(() => {
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      void window.ditto.listComments(noteId).then(rows => {
        if (request === generation) setComments(rows);
      }).catch(() => { if (request === generation) setError("Kommentarerna kunde inte hämtas."); });
    };
    refresh();
    const unsubscribe = window.ditto.onNotesChanged(refresh);
    return () => { ++generation; unsubscribe(); };
  }, [noteId]);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try { await action(); await loadComments(); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Kommentaren kunde inte sparas."); return false; }
    finally { setBusy(false); }
  };
  const add = async (bodyHtml: string) => run(() => window.ditto.addComment(noteId, bodyHtml));
  const update = async (comment: NoteComment, bodyHtml: string) => {
    const saved = await run(() => window.ditto.updateComment(comment.id, bodyHtml, comment.updatedAt));
    if (saved) setEditing(null);
    return saved;
  };
  const remove = async (comment: NoteComment) => {
    if (!confirm("Radera kommentaren permanent? Det går inte att ångra.")) return;
    await run(() => window.ditto.deleteComment(comment.id));
    if (editing?.id === comment.id) setEditing(null);
  };
  return <section className="comment-thread">
    <div className="comment-thread-heading"><div><h3>Kommentarer</h3><span>{comments.length}</span></div><p>Senaste kommentaren visas först.</p></div>
    <CommentEditor submitLabel="Lägg till kommentar" busy={busy} onSave={add} />
    {error && <p className="comment-error" role="alert">{error}</p>}
    <div className="comment-list">
      {comments.map(comment => <article className="comment-item" key={comment.id}>
        {editing?.id === comment.id
          ? <>{editing.updatedAt !== comment.updatedAt && <p role="alert">Kommentaren har ändrats. <button type="button" onClick={() => setEditing(comment)}>Läs in sparad version</button></p>}
            <CommentEditor initialHtml={editing.bodyHtml} submitLabel="Spara kommentar" busy={busy} onSave={(html) => update(editing, html)} onCancel={() => setEditing(null)} /></>
          : <><div className="comment-body" onClick={openRichTextLink} dangerouslySetInnerHTML={{ __html: sanitizeHtml(comment.bodyHtml) }} /><footer><div><time>{formatDate(comment.createdAt, true)}</time>{comment.updatedAt !== comment.createdAt && <span>Redigerad {formatDate(comment.updatedAt, true)}</span>}</div><div><button type="button" disabled={busy} onClick={() => setEditing(comment)}><Pencil /> Redigera</button><button type="button" className="comment-delete" disabled={busy} onClick={() => void remove(comment)}><Trash2 /> Ta bort</button></div></footer></>}
      </article>)}
      {!comments.length && <div className="comment-empty"><MessageCircle /><p>Inga kommentarer ännu.</p></div>}
    </div>
  </section>;
}

function PeopleChipsInput({ label, people, input, suggestions, onInput, onPeople, placeholder, help }: {
  label: string; people: string[]; input: string; suggestions: string[]; onInput(value: string): void; onPeople(people: string[]): void; placeholder: string; help?: string;
}) {
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionListId = useId();
  const filteredSuggestions = useMemo(() => filterPeopleSuggestions(suggestions, people, input), [suggestions, people, input]);
  const addPerson = (name: string) => {
    onPeople(normalizeContactPeople([...people, name]));
    onInput("");
    setActiveSuggestion(-1);
  };
  const commit = () => {
    const entered = input.trim();
    if (!entered) return;
    const existing = suggestions.find(person => person.localeCompare(entered, "sv-SE", { sensitivity: "accent" }) === 0);
    addPerson(existing ?? entered);
  };
  const selectSuggestion = (name: string) => {
    addPerson(name);
    setSuggestionsOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const remove = (index: number) => onPeople(people.filter((_, personIndex) => personIndex !== index));
  return <div className="editor-field contact-people-field">
    <span className="field-label">{label}</span>
    <div className="people-combobox">
      <div className="contact-people-input">
        {people.map((person, index) => <span className="contact-person-chip" key={`${person}-${index}`}>{person}<button type="button" aria-label={`Ta bort ${person}`} onMouseDown={(event) => event.preventDefault()} onClick={() => remove(index)}><X /></button></span>)}
        <input
          ref={inputRef}
          value={input}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestionsOpen && filteredSuggestions.length > 0}
          aria-controls={suggestionListId}
          aria-activedescendant={activeSuggestion >= 0 ? `${suggestionListId}-${activeSuggestion}` : undefined}
          onFocus={() => setSuggestionsOpen(true)}
          onChange={(event) => { onInput(event.target.value); setSuggestionsOpen(true); setActiveSuggestion(-1); }}
          onBlur={() => { commit(); setSuggestionsOpen(false); setActiveSuggestion(-1); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && filteredSuggestions.length > 0) {
              event.preventDefault();
              setSuggestionsOpen(true);
              setActiveSuggestion(current => current < filteredSuggestions.length - 1 ? current + 1 : 0);
            } else if (event.key === "ArrowUp" && filteredSuggestions.length > 0) {
              event.preventDefault();
              setSuggestionsOpen(true);
              setActiveSuggestion(current => current > 0 ? current - 1 : filteredSuggestions.length - 1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (suggestionsOpen && activeSuggestion >= 0 && filteredSuggestions[activeSuggestion]) selectSuggestion(filteredSuggestions[activeSuggestion]);
              else commit();
            } else if (event.key === ",") {
              event.preventDefault();
              commit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              setSuggestionsOpen(false);
              setActiveSuggestion(-1);
            } else if (event.key === "Backspace" && !input && people.length > 0) remove(people.length - 1);
          }}
          placeholder={people.length > 0 ? "Lägg till fler…" : placeholder}
          aria-label={label}
        />
      </div>
      {suggestionsOpen && filteredSuggestions.length > 0 && <div className="people-suggestions" id={suggestionListId} role="listbox" aria-label={`Förslag för ${label}`}>
        {filteredSuggestions.map((person, index) => <button key={person} id={`${suggestionListId}-${index}`} type="button" role="option" aria-selected={activeSuggestion === index} className={activeSuggestion === index ? "active" : ""} onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActiveSuggestion(index)} onClick={() => selectSuggestion(person)}>{person}</button>)}
      </div>}
    </div>
    {help && <small>{help}</small>}
  </div>;
}

function EditorPanel({ initial: opened, parentNote, sections, events, busy, onClose, onSave, onHistory, onDelete, onOpenParent, onOpenWindow }: {
  initial: NoteInput | Note; parentNote: Note | null; sections: Section[]; events: NoteEvent[] | null; busy: boolean; onClose(): void; onSave(n: NoteInput): void; onHistory?: () => void; onDelete?: () => void; onOpenParent?: () => void; onOpenWindow?: (note: NoteInput) => void;
}) {
  const [initial, setInitial] = useState(opened);
  const [remote, setRemote] = useState<Note | null | undefined>();
  const dirty = useRef(Boolean("expectedUpdatedAt" in opened && opened.expectedUpdatedAt));
  const [value, setValue] = useState<NoteInput>({ id: initial.id, parentId: initial.parentId, sectionId: initial.sectionId ?? null, draftStartedAt: "draftStartedAt" in initial ? initial.draftStartedAt : undefined, title: initial.title, bodyHtml: initial.bodyHtml, dueAt: initial.dueAt, context: initial.context, contactPeople: initial.contactPeople ?? [] });
  const [contactInput, setContactInput] = useState("");
  const [contextPersonInput, setContextPersonInput] = useState("");
  const [peopleSuggestions, setPeopleSuggestions] = useState<string[]>([]);
  const [showContext, setShowContext] = useState(Boolean(initial.context));
  const editor = useRef<HTMLDivElement>(null);
  const formatting = useRichTextFormatting(editor);
  const accept = (note: Note) => {
    setInitial(note); setValue(note); setShowContext(Boolean(note.context));
    setContactInput(""); setContextPersonInput(""); setRemote(undefined); dirty.current = false;
  };
  const revision = ("expectedUpdatedAt" in initial && initial.expectedUpdatedAt) || ("updatedAt" in initial ? initial.updatedAt : undefined);
  const links = remote?.links ?? ("links" in initial ? initial.links : []);
  useEffect(() => {
    if (!initial.id) return;
    const id = initial.id;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      void window.ditto.getNote(id).then(note => {
        if (request !== current || note?.updatedAt === revision) return;
        if (!note || dirty.current) setRemote(note);
        else accept(note);
      });
    };
    refresh();
    const unsubscribe = window.ditto.onNotesChanged(refresh);
    return () => { ++request; unsubscribe(); };
  }, [initial.id, revision]);
  useEffect(() => { if (editor.current) editor.current.innerHTML = sanitizeHtml(initial.bodyHtml); }, [initial]);
  useEffect(() => {
    let active = true;
    const loadPeople = () => { void window.ditto.listPeople("all").then(people => { if (active) setPeopleSuggestions(people); }); };
    loadPeople();
    const unsubscribe = window.ditto.onNotesChanged(loadPeople);
    return () => { active = false; unsubscribe(); };
  }, []);

  const paste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const imageFile = Array.from(event.clipboardData.files).find(file => file.type.startsWith("image/"));
    if (!imageFile) return;
    event.preventDefault();
    const reader = new FileReader();
    reader.onload = () => document.execCommand("insertImage", false, String(reader.result));
    reader.readAsDataURL(imageFile);
  };
  const currentInput = (): NoteInput => {
    const context = showContext && value.context ? { ...value.context, people: normalizeContactPeople([...(value.context.people ?? []), contextPersonInput]), occurredAt: value.context.occurredAt ? new Date(value.context.occurredAt).toISOString() : undefined } : null;
    const contactPeople = normalizeContactPeople([...(value.contactPeople ?? []), contactInput]);
    return { id:value.id, parentId:value.parentId, sectionId:value.sectionId, title:value.title, expectedUpdatedAt:revision, bodyHtml: sanitizeHtml(editor.current?.innerHTML ?? ""), dueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null, context, contactPeople };
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onSave(currentInput());
  };
  if (events) return <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><aside className="panel history-panel"><PanelHeader title="Ändringshistorik" onClose={onClose} />
    <div className="timeline">{events.map(event => <div className="event" key={event.id}><div className="event-dot" /><div><strong>{event.type === "created" ? "Anteckningen skapades" : event.type === "updated" ? "Anteckningen uppdaterades" : event.type === "completed" ? "Markerades som klar" : event.type === "reopened" ? "Öppnades igen" : event.type === "flagged" ? "Anteckningen flaggades" : event.type === "promoted" ? "Gjordes till huvudanteckning" : event.type === "comment_added" ? "Kommentar lades till" : event.type === "comment_updated" ? "Kommentar redigerades" : event.type === "comment_deleted" ? "Kommentar togs bort" : "Flaggan togs bort"}</strong><time>{formatDate(event.createdAt, true)}</time>{event.type === "updated" && <p>{Object.keys(event.changes).length ? `Ändrat: ${Object.keys(event.changes).join(", ")}` : "Sammanhang eller innehåll uppdaterades"}</p>}</div></div>)}</div>
  </aside></div>;

  return <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><aside className="panel"><PanelHeader title={initial.id ? "Redigera anteckning" : initial.parentId ? "Ny underanteckning" : "Ny anteckning"} onClose={onClose} action={onOpenWindow ? <button type="button" className="move-window" onClick={() => onOpenWindow(currentInput())}><ExternalLink /> Flytta ut</button> : undefined} />
    {initial.parentId && <div className="parent-note-link"><span>Underanteckning till</span>{parentNote && onOpenParent ? <button type="button" onClick={onOpenParent}>{parentNote.title}<ChevronRight /></button> : <strong>Laddar huvudanteckning…</strong>}</div>}
    <form onSubmit={submit} className="editor-form" onInputCapture={() => { dirty.current = true; }} onChangeCapture={() => { dirty.current = true; }} onClickCapture={e => {
      if ((e.target as HTMLElement).closest(".contact-person-chip,.people-suggestions,.editor-toolbar")) dirty.current = true;
    }}>
      {remote !== undefined && <div role="alert">{remote ? <>Anteckningen har ändrats av MCP eller i ett annat fönster. <button type="button" onClick={() => accept(remote)}>Läs in sparad version</button></> :
        <>Anteckningen har tagits bort. <button type="button" onClick={() => onSave({...currentInput(),id:undefined,expectedUpdatedAt:undefined,parentId:null})}>Spara som ny anteckning</button></>}</div>}
      <label>Titel<input autoFocus required value={value.title} onChange={(e) => setValue({ ...value, title: e.target.value })} placeholder="Vad behöver du komma ihåg?" /></label>
      {initial.parentId
        ? <div className="inherited-section"><span>Sektion</span><strong><FolderOpen />{sections.find(section => section.id === (parentNote?.sectionId ?? initial.sectionId))?.name ?? "Utan sektion"}</strong><small>Ärvs automatiskt från huvudanteckningen.</small></div>
        : <label>Sektion<select value={value.sectionId ?? ""} onChange={(event) => setValue({ ...value, sectionId: event.target.value || null })}><option value="">Utan sektion</option>{sections.map(section => <option key={section.id} value={section.id}>{section.name}</option>)}</select></label>}
      <PeopleChipsInput label="Följ upp med" people={value.contactPeople ?? []} input={contactInput} suggestions={peopleSuggestions} onInput={setContactInput} onPeople={(people) => setValue({ ...value, contactPeople: people })} placeholder="Skriv ett namn och tryck Enter…" help="Personer du behöver kontakta, stämma av med eller återkomma till." />
      <label className={`context-toggle ${showContext ? "active" : ""}`}>
        <input
          type="checkbox"
          checked={showContext}
          onChange={(event) => {
            const checked = event.target.checked;
            setShowContext(checked);
            if (checked && !value.context) setValue({ ...value, context: { type: "teams-call", people: [], occurredAt: value.draftStartedAt ?? new Date().toISOString() } });
          }}
        />
        <MessageSquare />
        <span>Lägg till sammanhang</span>
      </label>
      {showContext && <div className="context-grid">
        <label className="span-2">Tidpunkt<input type="datetime-local" value={toDateTimeInput(value.context?.occurredAt ?? null)} onChange={(e) => setValue({ ...value, context: { ...(value.context ?? { type: "other", people: [] }), occurredAt: e.target.value || undefined } })} /></label>
        <label>Typ<select value={value.context?.type ?? "teams-call"} onChange={(e) => setValue({ ...value, context: { ...(value.context ?? { people: [] }), type: e.target.value as ContextType } })}>{Object.entries(contextLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Organisation<input value={value.context?.organization ?? ""} onChange={(e) => setValue({ ...value, context: { ...(value.context ?? { type: "other", people: [] }), organization: e.target.value } })} /></label>
        <div className="span-2"><PeopleChipsInput label="Personer" people={value.context?.people ?? []} input={contextPersonInput} suggestions={peopleSuggestions} onInput={setContextPersonInput} onPeople={(people) => setValue({ ...value, context: { ...(value.context ?? { type: "other" }), people } })} placeholder="Lägg till deltagare…" help="Vilka deltog när anteckningen uppstod?" /></div>
        <label className="span-2">E-post<input type="email" value={value.context?.email ?? ""} onChange={(e) => setValue({ ...value, context: { ...(value.context ?? { type: "other", people: [] }), email: e.target.value } })} /></label>
      </div>}
      <div className="editor-field">
        <span className="field-label">Beskrivning</span>
        <RichTextToolbar formatting={formatting} />
        <div
          className="rich-editor"
          ref={editor}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Beskrivning"
          aria-multiline="true"
          tabIndex={0}
          spellCheck
          onKeyUp={formatting.rememberSelection}
          onMouseUp={formatting.rememberSelection}
          onFocus={formatting.rememberSelection}
          onPaste={paste}
          data-placeholder="Skriv detaljer, klistra in bilder eller länkar…"
        />
      </div>
      {"commentCount" in initial && <CommentThread noteId={initial.id!} />}
      <label>Deadline<input type="datetime-local" value={toDateTimeInput(value.dueAt ?? null)} onChange={(e) => setValue({ ...value, dueAt: e.target.value || null })} /></label>
      {links.length > 0 && <section className="links-section"><h3><Link2 /> Länkar</h3>{links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer"><span><strong>{linkTitle(link)}</strong><small>{link.url}</small></span><ExternalLink /></a>)}</section>}
      {"createdAt" in initial && <div className="timestamps"><span>Skapad {formatDate(initial.createdAt, true)}</span><span>Uppdaterad {formatDate(initial.updatedAt, true)}</span></div>}
      <footer>{onDelete && <button type="button" className="delete" onClick={onDelete}><Trash2 /> Flytta till papperskorgen</button>}<div className="footer-spacer" />{onHistory && <button type="button" className="secondary" onClick={onHistory}><History /> Historik</button>}<button type="button" className="secondary" onClick={onClose}>Avbryt</button><button className="primary" disabled={busy || !value.title.trim()}>{busy ? "Sparar…" : "Spara"}</button></footer>
    </form>
  </aside></div>;
}

function PanelHeader({ title, onClose, action }: { title: string; onClose(): void; action?: React.ReactNode }) { return <header className="panel-header"><h2>{title}</h2><div className="panel-header-actions">{action}<button className="panel-close" onClick={onClose} aria-label="Stäng"><X /></button></div></header>; }
