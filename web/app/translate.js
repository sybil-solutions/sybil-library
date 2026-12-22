// The edition supplies English translations in its endnotes. Other short
// glosses are reading aids, never inserted into the book or copied passages.
import { M, esc, icon } from "./core.js";

const languages = { fr: "French", la: "Latin", it: "Italian", oc: "Occitan", grc: "Ancient Greek" };
const phrases = [
  ["la", "Incipit Vita Nova", 4],
  ["la", "Ecce deus fortior me, qui veniens dominabitur mihi.", 6],
  ["la", "Apparuit jam beatitudo vestra.", 7],
  ["la", "Heu miser! quia frequenter impeditus ero deinceps.", 8],
  ["la", "Ego dominus tuus.", 10],
  ["la", "Vide cor tuum", 11],
  ["la", "Fili mi, tempus est ut prætermittantur simulata nostra.", 16],
  ["la", "Ego tanquam centrum circuli, cui simili modo se habent circumferentiæ partes: tu autem non sic.", 17],
  ["la", "Nomina sunt consequentia rerum.", 18],
  ["la", "Ego vox clamantis in deserto: Parate viam Domini.", 22],
  ["la", "Quomodo sedet sola civitas plena populo! facta est quasi vidua domina gentium!", 27],
  ["la", "qui est per omnia sæcula benedictus", 33],
  ["la", "O vos omnes qui transitis per viam, attendite et videte si est dolor sicut dolor meus", "All you who pass by, look and see if there is any sorrow like my sorrow."],
  ["it", "Amore e il cor gentil son una cosa.", "Love and the noble heart are one."],
  ["it", "Purgatorio", "Purgatory"],
  ["la", "Osanna in excelsis", "Hosanna in the highest."],
  ["la", "Æole, namque tibi, etc.", "Aeolus, for to you …"],
  ["la", "Tuus, o regina, quid optes—Explorare labor, mihi jussa capessere fas est.", "Your task, O queen, is to decide what you wish. Mine is to carry out your commands."],
  ["la", "Dardanidæ duri, etc.", "Hardy sons of Dardanus …"],
  ["la", "Multum, Roma, tamen debes civilibus armis.", "Yet you owe much, Rome, to civil war."],
  ["la", "Dic mihi, Musa, virum, etc.", "Tell me, Muse, of the man …"],
  ["la", "De Remediis Amoris", "On the remedies for love"],
  ["la", "Bella mihi, video, bella parantur, ait.", "“War, I see, war is being prepared against me,” he said."],
  ["la", "Quomodo sedet sola civitas! etc.", "How lonely sits the city! …"],
  ["la", "Laus Deo.", "Praise be to God."],
  ["la", "De Monarchiâ", "On monarchy"],
  ["la", "De Vulgari Eloquio", "On eloquence in the vernacular"],
  ["la", "Vera icon", "True image"],
  ["it", "Vita Nuova", "The New Life"],
  ["it", "Divina Commedia", "The Divine Comedy"],
  ["it", "Commedia", "Comedy"],
  ["it", "Inferno", "Hell"],
  ["it", "Convito", "The Banquet"],
  ["it", "Nuovo", "New (masculine)"],
  ["it", "nuova", "New (feminine)"],
  ["it", "Novello", "Young or new (masculine)"],
  ["it", "novella", "Young or new (feminine)"],
  ["it", "Primavera", "Spring"],
  ["it", "prima verrà", "She will come first."],
  ["it", "Gentile.", "Noble."],
  ["it", "in forma vera", "In true form"],
  ["it", "Quella ha nome Amor", "Her name is Love."],
  ["it", "Amor che muove il sole e l’altre stelle", "Love that moves the sun and the other stars."],
  ["it", "sì", "Yes, here referring to the Italian language."],
  ["oc", "oco", "Yes, here referring to the language of Provence."],
  ["it", "Questi fù tal nella sua vita nuova.", "Such was he in his early life."],
  ["it", "La gloriosa donna della mia mente, la quale fù chiamata da molti Beatrice, i quali non sapeano che si chiamare.", "The glorious lady of my mind, whom many called Beatrice without knowing what to call her."],
  ["grc", "Οὐδὲ ἐῴκει Ἀνδρός γε θνητοῦ παῖς ἔμμεναι, ἀλλὰ θεοῖο.", "He seemed the child of a god, not of a mortal man."],
  ["it", "Qual è colui che forse di Croazia Viene a veder la Veronica nostra, Che per l’antica fama non si sazia Ma dice nel pensier fin che si mostra: Signor mio Gesù Cristo, Iddio verace, Or fu sì fatta la sembianza vostra?", "Like someone who comes, perhaps from Croatia, to see our Veronica and, because of its ancient fame, cannot look enough, but thinks while it is displayed, “My Lord Jesus Christ, true God, was this really how you looked?”"]
];
const french = [
  ["fr", "Je haïs ces brigands!", "I hate these bandits!"],
  ["fr", "le phénix de la famille", "The pride of the family"],
  ["fr", "Il faut que la jeunesse se passe.", "Young people must have their fling."],
  ["fr", "les grandpères ont toujours tort", "Grandfathers are always wrong."],
  ["fr", "les animaux domestiques", "Domestic animals"],
  ["fr", "Le bon jugement de la très sainte et gracieuse Vierge Marie", "The wise judgment of the most holy and gracious Virgin Mary"],
  ["fr", "bon jugement", "Sound judgment"],
  ["fr", "comme il faut", "As one should, or socially proper"],
  ["fr", "Comme il faut", "As one should, or socially proper"]
];
const rossettiCount = phrases.length;
phrases.push(...french);
const clean = text => text.replace(/\s+/g, " ").trim();
const byText = new Map(phrases.map(([, text], index) => [text, index]));
const selectionKey = text => clean(text).replace(/[.?!,;:”’]+$/u, "").toLowerCase();
const bySelection = new Map(phrases.map(([, text], index) => [selectionKey(text), index]));

// Only mark known phrases. Italics in this edition also indicate English
// commentary. Keep the original markup, punctuation and verse line breaks.
export function markTranslations(html, edition) {
  function mark(original, plain) {
    const id = byText.get(plain);
    if (id === undefined || (edition !== "rossetti" && id < rossettiCount)) return original;
    const [lang] = phrases[id];
    return '<span class="gloss" data-gloss="' + id + '" lang="' + lang +
      '" role="button" tabindex="0" aria-haspopup="dialog" aria-label="Translate ' + esc(plain) +
      '" title="Translate from ' + languages[lang] + '">' + original + '</span>';
  }
  if (edition !== "rossetti") return html.replace(/<i>([^<]+)<\/i>/g, mark);
  return html.replace(/O vos omnes [^,”]+, attendite [^,”]+|Amore e il cor gentil son una cosa\.|Purgatorio|Questi <i>fù tal<\/i> nella sua vita nuova\.|La gloriosa donna[^”]+|Οὐδὲ .*?θεοῖο\.|Qual è colui .*?vostra\?|<i>[^<]+<\/i>/g,
    original => mark(original, clean(original.replace(/<\/?i>/g, "").replace(/<br\/>|&nbsp;/g, " "))))
    .replace(/(<span class="gloss"[^>]*>.*?<\/i>)<\/span>([.’”]{0,2}\[\d+\])/g, "$1$2</span>");
}

function readGloss(id, tr) {
  const [lang, original, meaning] = phrases[id];
  if (typeof meaning === "string") return { original, lang, english: meaning, credit: "Reader translation" };
  const note = M.verseData(tr, "vita-nuova", 4, meaning);
  const quote = note?.[2].match(/^\d+\. “(.+?)”/);
  if (quote) return { original, lang, english: quote[1], credit: "Dante Gabriel Rossetti · Note " + meaning };
}

// The native dialog sits above the page windows without changing their measurements.
function showTranslation(text, tr, anchor, ids) {
  const dialog = document.createElement("dialog");
  dialog.className = "translation";
  dialog.setAttribute("aria-label", "English translation");
  const spread = anchor?.closest(".spread");
  if (spread && spread.querySelectorAll(".leaf:not([hidden])").length === 2) {
    dialog.classList.add(anchor.getBoundingClientRect().left < innerWidth / 2 ? "on-right" : "on-left");
  }
  const matches = ids || [bySelection.get(selectionKey(text))];
  const entries = matches.filter(i => i !== undefined && (tr.id === "rossetti" || i >= rossettiCount))
    .map(i => readGloss(i, tr)).filter(Boolean);
  const [entry] = entries;
  dialog.innerHTML = '<header><span class="eyebrow">' + (entries.length > 1 ? "English translations" : entry ? languages[entry.lang] + " → English" : "Translate to English") +
    '</span><button type="button" class="x" aria-label="Close translation">' + icon("close", 19) + '</button></header>' +
    '<p class="original" dir="auto" lang="' + (entry?.lang || "und") + '">' + esc(entry?.original || text) + '</p>' +
    '<div class="meaning" aria-live="polite"></div><footer></footer>';
  document.body.appendChild(dialog);
  const result = dialog.querySelector(".meaning"), footer = dialog.querySelector("footer");
  const abort = new AbortController();
  dialog.querySelector(".x").onclick = () => dialog.close();
  dialog.onkeydown = event => event.stopPropagation();
  dialog.onclick = event => {
    const r = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
  };
  dialog.onclose = () => { abort.abort(); dialog.remove(); };
  window.addEventListener("popstate", () => dialog.close(), { once: true, signal: abort.signal });
  dialog.showModal();
  if (entry) {
    result.textContent = entry.english;
    footer.textContent = entry.credit;
    for (const other of entries.slice(1)) {
      dialog.insertAdjacentHTML("beforeend", '<p class="original" lang="' + other.lang + '">' + esc(other.original) +
        '</p><div class="meaning">' + esc(other.english) + '</div><footer>' + esc(other.credit) + '</footer>');
    }
    return;
  }
  translateSelection(text, result, footer, abort.signal);
}

// Selected text stays in memory. An external translation requires a separate click.
async function translateSelection(text, result, footer, signal) {
  let detector, translator;
  const monitor = m => m.addEventListener("downloadprogress", event => {
    result.textContent = "Preparing translation on this device… " + Math.round(event.loaded * 100) + "%";
  });
  try {
    if (window.LanguageDetector && window.Translator) {
      result.textContent = "Detecting language…";
      detector = await LanguageDetector.create({ signal, monitor });
      const [best] = await detector.detect(text, { signal });
      if (best && best.detectedLanguage !== "en" && best.detectedLanguage !== "und" && best.confidence >= .5) {
        result.textContent = "Translating…";
        translator = await Translator.create({ sourceLanguage: best.detectedLanguage, targetLanguage: "en", signal, monitor });
        const english = await translator.translate(text, { signal });
        if (english.trim()) {
          result.textContent = english;
          footer.textContent = "Translated on this device";
          return;
        }
      }
    }
  } catch {
    // The browser may lack a language pack or disallow local translation.
  } finally {
    translator?.destroy();
    detector?.destroy();
  }
  if (signal.aborted) return;
  result.textContent = "No local translation available for this selection.";
  footer.innerHTML = '<a class="btn" target="_blank" rel="noopener noreferrer">Open Google Translate ' + icon("external", 16) +
    '</a>Only the selected text will be sent to Google when you open this link.';
  footer.querySelector("a").href = "https://translate.google.com/?sl=auto&tl=en&text=" + encodeURIComponent(text) + "&op=translate";
}

export function translatePassage(text, tr, numbers) {
  const ids = new Set();
  for (const gloss of document.querySelectorAll("#reader .gloss")) {
    if (numbers.includes(+gloss.closest(".v").dataset.v)) ids.add(+gloss.dataset.gloss);
  }
  showTranslation(text, tr, null, ids.size ? [...ids] : undefined);
}

export function enableTranslations(reader, getBook) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "translate-selection";
  button.textContent = "Translate";
  button.hidden = true;
  document.body.appendChild(button);
  let selected = "";
  function update() {
    const sel = getSelection();
    button.hidden = true;
    if (!sel?.rangeCount || sel.isCollapsed || !reader.contains(sel.anchorNode) || !reader.contains(sel.focusNode) ||
        document.querySelector("dialog[open], #layers .sheet")) return;
    const range = sel.getRangeAt(0);
    if (!reader.contains(range.commonAncestorContainer)) return;
    const fragment = range.cloneContents();
    for (const note of fragment.querySelectorAll(".note-ref, .n")) note.remove();
    for (const br of fragment.querySelectorAll("br")) br.replaceWith(" ");
    selected = clean(fragment.textContent);
    if (!selected) return;
    const rect = range.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) return;
    button.hidden = false;
    const left = rect.left + (rect.width - button.offsetWidth) / 2;
    button.style.left = Math.max(8, Math.min(innerWidth - button.offsetWidth - 8, left)) + "px";
    button.style.top = (rect.top > button.offsetHeight + 10 ? rect.top - button.offsetHeight - 8 : Math.min(innerHeight - button.offsetHeight - 8, rect.bottom + 8)) + "px";
  }
  button.onmousedown = event => event.preventDefault();
  button.onclick = () => {
    button.hidden = true;
    getSelection().removeAllRanges();
    showTranslation(selected, getBook());
  };
  document.addEventListener("selectionchange", update);
  window.addEventListener("scroll", update, { passive: true });
  reader.addEventListener("click", event => {
    const gloss = event.target.closest("[data-gloss]");
    if (!gloss || !getSelection().isCollapsed) return;
    event.stopImmediatePropagation();
    showTranslation("", getBook(), gloss, [+gloss.dataset.gloss]);
  });
  reader.addEventListener("keydown", event => {
    const gloss = event.target.closest("[data-gloss]");
    if (!gloss || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showTranslation("", getBook(), gloss, [+gloss.dataset.gloss]);
  });
}
