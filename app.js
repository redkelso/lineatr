(function(){
  const STORAGE_KEY = 'bible_app_state_v2';
  const LIVE_CACHE_KEY = 'bible_app_live_variants_v1';
  const state = {
    bookOrder: window.BIBLE_BOOK_ORDER,
    translations: { KJV: window.KJV_BIBLE },
    currentTranslation: 'KJV',
    currentBook: 'John',
    currentChapter: 1,
    currentVerseRef: null,
    searchIndex: null,
    notes: {},
    highlights: {},
    savedVerses: [],
    voices: [],
    speechUnlocked: false,
    liveVariantCache: {},
    liveLoading: false,
    lastRenderedChapterKey: null,
  };

  const els = {};
  const $ = (id) => document.getElementById(id);

  document.addEventListener('DOMContentLoaded', init);

  function init(){
    bindEls();
    loadState();
    populateBookSelect();
    bindEvents();
    refreshChapterSelect();
    syncSelectors();
    renderChapter();
    renderSaved();
    renderNotesTab();
    renderOtto();
    primeVoices();
    registerSW();
  }

  function bindEls(){
    ['bookSelect','chapterSelect','translationSelect','chapterTitle','verseList','searchInput','searchBtn','searchStatus','searchResults','savedVerses','savedHighlights','allNotes','versePanel','panelRef','panelVerse','variantCard','crossRefs','noteInput','saveVerseBtn','saveNoteBtn','deleteNoteBtn','speakVerseBtn','closePanelBtn','prevChapterBtn','nextChapterBtn','speakChapterBtn','stopSpeechBtn','ottoVariantCount','ottoBookCount','ottoCurrentCount','ottoFindings','exportBtn','importInput','clearSpeechBtn'].forEach(id => els[id] = $(id));
    els.tabs = Array.from(document.querySelectorAll('.tab'));
    els.pages = Array.from(document.querySelectorAll('.page'));
    els.highlightBtns = Array.from(document.querySelectorAll('.highlight-btn'));
  }

  function bindEvents(){
    els.bookSelect.addEventListener('change', () => { state.currentBook = els.bookSelect.value; state.currentChapter = 1; refreshChapterSelect(); renderChapter(); });
    els.chapterSelect.addEventListener('change', () => { state.currentChapter = Number(els.chapterSelect.value); renderChapter(); });
    els.translationSelect.addEventListener('change', () => { state.currentTranslation = els.translationSelect.value; renderChapter(); saveState(); });
    els.prevChapterBtn.addEventListener('click', prevChapter);
    els.nextChapterBtn.addEventListener('click', nextChapter);
    els.speakChapterBtn.addEventListener('click', () => speakChapter());
    els.stopSpeechBtn.addEventListener('click', stopSpeech);
    els.searchBtn.addEventListener('click', doSearch);
    els.searchInput.addEventListener('keydown', (e) => { if(e.key === 'Enter') doSearch(); });
    els.closePanelBtn.addEventListener('click', closePanel);
    els.versePanel.addEventListener('click', (e) => { if(e.target === els.versePanel) closePanel(); });
    els.saveVerseBtn.addEventListener('click', toggleSaveCurrentVerse);
    els.saveNoteBtn.addEventListener('click', saveCurrentNote);
    els.deleteNoteBtn.addEventListener('click', deleteCurrentNote);
    els.speakVerseBtn.addEventListener('click', speakCurrentVerse);
    els.exportBtn.addEventListener('click', exportData);
    els.importInput.addEventListener('change', importData);
    els.clearSpeechBtn.addEventListener('click', () => { stopSpeech(); state.voices = []; primeVoices(true); });
    els.highlightBtns.forEach(btn => btn.addEventListener('click', () => setHighlight(btn.dataset.color)));
    els.tabs.forEach(tab => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));
    bindSwipe();
  }

  function populateBookSelect(){
    els.bookSelect.innerHTML = state.bookOrder.map(book => `<option value="${escapeHtml(book)}">${escapeHtml(book)}</option>`).join('');
  }

  function refreshChapterSelect(){
    const chapters = Object.keys(state.translations[state.currentTranslation][state.currentBook] || {}).map(Number).sort((a,b)=>a-b);
    els.chapterSelect.innerHTML = chapters.map(ch => `<option value="${ch}">${ch}</option>`).join('');
    if(!chapters.includes(state.currentChapter)) state.currentChapter = chapters[0] || 1;
    syncSelectors();
  }

  function syncSelectors(){
    els.bookSelect.value = state.currentBook;
    els.chapterSelect.value = String(state.currentChapter);
    els.translationSelect.value = state.currentTranslation;
  }

  function chapterKey(book=state.currentBook, chapter=state.currentChapter){
    return `${book}|${chapter}|${state.currentTranslation}`;
  }

  function getChapterData(book=state.currentBook, chapter=state.currentChapter){
    return state.translations[state.currentTranslation][book]?.[chapter] || state.translations[state.currentTranslation][book]?.[String(chapter)] || {};
  }

  function makeRef(book, chapter, verse){ return `${book} ${chapter}:${verse}`; }

  function getLocalVariantMap(){
    return window.LOCAL_VARIANTS || {};
  }

  function getLiveVariantList(book=state.currentBook, chapter=state.currentChapter){
    return state.liveVariantCache[chapterKey(book, chapter)] || [];
  }

  function getActiveVariantForRef(ref){
    const live = getLiveVariantList().find(v => v.ref === ref);
    return live || getLocalVariantMap()[ref] || null;
  }

  function variantsForCurrentChapter(){
    const chapterRefs = Object.entries(getLocalVariantMap()).filter(([ref]) => ref.startsWith(`${state.currentBook} ${state.currentChapter}:`)).map(([ref, data]) => ({ ref, ...data, sourceMode: 'local' }));
    const live = getLiveVariantList();
    const merged = new Map();
    chapterRefs.forEach(v => merged.set(v.ref, v));
    live.forEach(v => merged.set(v.ref, v));
    return Array.from(merged.values()).sort((a,b) => parseVerseNumber(a.ref) - parseVerseNumber(b.ref));
  }

  function parseVerseNumber(ref){
    const m = ref.match(/:(\d+)$/);
    return m ? Number(m[1]) : 0;
  }

  function renderChapter(){
    syncSelectors();
    const chapter = getChapterData();
    const currentKey = chapterKey();
    state.lastRenderedChapterKey = currentKey;
    els.chapterTitle.innerHTML = `${escapeHtml(state.currentBook)} ${state.currentChapter}<div class="chapter-subtitle">KJV text with manuscript variant markers</div>`;
    const entries = Object.keys(chapter).map(Number).sort((a,b)=>a-b);
    const variantMap = buildChapterVariantMap();
    els.verseList.innerHTML = entries.map(num => renderVerseHtml(num, chapter[num], variantMap[makeRef(state.currentBook, state.currentChapter, num)])).join('');
    els.verseList.querySelectorAll('.verse').forEach(node => node.addEventListener('click', (e) => {
      if(e.target.closest('.variant-chip, .variant-inline, .variant-link-inline')) return;
      openVersePanel(Number(node.dataset.verse));
    }));
    els.verseList.querySelectorAll('.variant-link-inline').forEach(node => node.addEventListener('click', (e) => {
      e.stopPropagation();
      openVersePanel(Number(node.dataset.verse));
    }));
    saveState();
    renderOtto();
    openCurrentPanelIfNeeded();
    fetchLiveVariantsForCurrentChapter();
  }

  function buildChapterVariantMap(){
    const map = {};
    Object.entries(getLocalVariantMap()).forEach(([ref, data]) => {
      if(ref.startsWith(`${state.currentBook} ${state.currentChapter}:`)) map[ref] = data;
    });
    getLiveVariantList().forEach(data => {
      map[data.ref] = data;
    });
    return map;
  }

  function renderVerseHtml(num, text, variant){
    const ref = makeRef(state.currentBook, state.currentChapter, num);
    const hl = state.highlights[ref];
    const classes = ['verse'];
    if(variant) classes.push(`variant-${variant.severity || variant.type || 'yellow'}`);
    if(hl) classes.push(`hl-${hl}`);
    const displayText = variant ? decorateVariantText(text, variant, num) : escapeHtml(text);
    return `<div class="${classes.join(' ')}" data-verse="${num}"><span class="vnum">${num}</span>${displayText}</div>`;
  }

  function decorateVariantText(text, variant, verseNum){
    const sev = escapeHtml(variant.severity || variant.type || 'yellow');
    const phrase = String(variant.phrase || '').trim();
    const safeText = escapeHtml(text);
    const safeBadge = `<button class="variant-link-inline" data-verse="${verseNum}" aria-label="Open variant details">why?</button>`;
    if(!phrase) return `${safeText} <span class="variant-chip ${sev}">${sev.toUpperCase()}</span> ${safeBadge}`;
    const idx = text.toLowerCase().indexOf(phrase.toLowerCase());
    if(idx === -1){
      return `${safeText} <span class="variant-chip ${sev}">${escapeHtml(phrase)}</span> ${safeBadge}`;
    }
    const before = escapeHtml(text.slice(0, idx));
    const match = escapeHtml(text.slice(idx, idx + phrase.length));
    const after = escapeHtml(text.slice(idx + phrase.length));
    return `${before}<span class="variant-inline ${sev}">${match}</span>${after} ${safeBadge}`;
  }

  function openVersePanel(verseNum){
    const ref = makeRef(state.currentBook, state.currentChapter, verseNum);
    state.currentVerseRef = ref;
    const text = getChapterData()[verseNum] || getChapterData()[String(verseNum)] || '';
    els.panelRef.textContent = ref;
    els.panelVerse.textContent = text;
    renderVariantCard(ref);
    renderCrossRefs(ref);
    els.noteInput.value = state.notes[ref] || '';
    els.saveVerseBtn.textContent = state.savedVerses.includes(ref) ? 'Unsave verse' : 'Save verse';
    els.versePanel.classList.add('open');
    els.versePanel.setAttribute('aria-hidden','false');
  }

  function openCurrentPanelIfNeeded(){
    if(!state.currentVerseRef) return;
    const m = state.currentVerseRef.match(/^(.*) (\d+):(\d+)$/);
    if(!m) return;
    if(m[1] !== state.currentBook || Number(m[2]) !== state.currentChapter) return;
    if(els.versePanel.classList.contains('open')) openVersePanel(Number(m[3]));
  }

  function closePanel(){
    els.versePanel.classList.remove('open');
    els.versePanel.setAttribute('aria-hidden','true');
  }

  function renderVariantCard(ref){
    const data = getActiveVariantForRef(ref);
    if(!data){
      els.variantCard.classList.add('hidden');
      els.variantCard.innerHTML = '';
      return;
    }
    els.variantCard.classList.remove('hidden');
    const severity = data.severity || data.type || 'yellow';
    const witnesses = Array.isArray(data.witnesses) ? data.witnesses : [];
    const sourceLinks = buildVariantLinks(data);
    const timeline = buildVariantTimeline(data);
    const sourceMode = data.sourceMode === 'live' ? 'Live web-backed results' : 'Bundled local dataset';
    els.variantCard.innerHTML = `
      <div class="card-title">Textual variant</div>
      <div class="severity ${escapeHtml(severity)}">${escapeHtml(severity.toUpperCase())}</div>
      ${data.phrase ? `<p><strong>Variant phrase:</strong> ${escapeHtml(data.phrase)}</p>` : ''}
      <p><strong>Summary:</strong> ${escapeHtml(data.summary || 'No summary provided.')}</p>
      ${data.reading ? `<p><strong>Likely earliest reading:</strong> ${escapeHtml(data.reading)}</p>` : ''}
      ${data.details ? `<p><strong>Why it matters:</strong> ${escapeHtml(data.details)}</p>` : ''}
      ${witnesses.length ? `<p><strong>Witnesses:</strong> ${escapeHtml(witnesses.join(', '))}</p>` : ''}
      <div class="variant-subtitle">When and why</div>
      <div class="variant-timeline">${timeline}</div>
      ${sourceLinks.length ? `<div class="variant-subtitle">Research links</div><div class="variant-links">${sourceLinks.map(link => `<a class="pill-link" href="${escapeAttr(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a>`).join('')}</div>` : ''}
      <small class="tag">${escapeHtml(sourceMode)}</small>
    `;
  }

  function buildVariantTimeline(data){
    const items = [];
    if(data.reading) items.push(`<div class="timeline-row"><span class="timeline-dot"></span><div><strong>Earliest reading</strong><div>${escapeHtml(data.reading)}</div></div></div>`);
    if(data.details) items.push(`<div class="timeline-row"><span class="timeline-dot"></span><div><strong>Transmission note</strong><div>${escapeHtml(data.details)}</div></div></div>`);
    if(data.academicSource) items.push(`<div class="timeline-row"><span class="timeline-dot"></span><div><strong>Research support</strong><div>${escapeHtml(data.academicSource)}</div></div></div>`);
    if(!items.length) items.push(`<div class="timeline-row"><span class="timeline-dot"></span><div><strong>Study note</strong><div>${escapeHtml(data.summary || 'Variant detected for this verse.')}</div></div></div>`);
    return items.join('');
  }

  function buildVariantLinks(data){
    const links = [];
    if(data.sourceUrl) links.push({ label: 'Primary result', url: data.sourceUrl });
    const query = encodeURIComponent(`${state.currentVerseRef || ''} textual variant manuscript`);
    links.push({ label: 'Search variant', url: `https://www.google.com/search?q=${query}` });
    links.push({ label: 'BibleHub notes', url: `https://biblehub.com/commentaries/${encodeURIComponent((state.currentBook || '').toLowerCase().replace(/\s+/g,'_'))}/${state.currentChapter}-${parseVerseNumber(state.currentVerseRef || '')}.htm` });
    return dedupeLinks(links).filter(link => /^https?:/i.test(link.url));
  }

  function dedupeLinks(links){
    const seen = new Set();
    return links.filter(link => {
      if(!link || !link.url) return false;
      if(seen.has(link.url)) return false;
      seen.add(link.url);
      return true;
    });
  }

  function renderCrossRefs(ref){
    const refs = window.CROSS_REFS[ref] || [];
    els.crossRefs.innerHTML = refs.length ? refs.map(r => `<button class="pill" data-ref="${escapeHtml(r)}">${escapeHtml(r)}</button>`).join('') : '<div class="empty">No cross references stored yet for this verse.</div>';
    els.crossRefs.querySelectorAll('.pill').forEach(btn => btn.addEventListener('click', () => jumpToRef(btn.dataset.ref)));
  }

  function jumpToRef(ref){
    const m = ref.match(/^(.*) (\d+):(\d+)$/);
    if(!m) return;
    state.currentBook = m[1];
    state.currentChapter = Number(m[2]);
    refreshChapterSelect();
    renderChapter();
    switchTab('read');
    setTimeout(() => openVersePanel(Number(m[3])), 60);
  }

  function toggleSaveCurrentVerse(){
    if(!state.currentVerseRef) return;
    const i = state.savedVerses.indexOf(state.currentVerseRef);
    if(i >= 0) state.savedVerses.splice(i,1); else state.savedVerses.unshift(state.currentVerseRef);
    saveState();
    renderSaved();
    openVersePanel(Number(state.currentVerseRef.split(':')[1]));
  }

  function setHighlight(color){
    if(!state.currentVerseRef) return;
    if(state.highlights[state.currentVerseRef] === color) delete state.highlights[state.currentVerseRef]; else state.highlights[state.currentVerseRef] = color;
    saveState();
    renderChapter();
    renderSaved();
    const verseNum = Number((state.currentVerseRef.split(':')[1]||'').trim());
    if(verseNum) openVersePanel(verseNum);
  }

  function saveCurrentNote(){
    if(!state.currentVerseRef) return;
    const val = els.noteInput.value.trim();
    if(val) state.notes[state.currentVerseRef] = val; else delete state.notes[state.currentVerseRef];
    saveState();
    renderNotesTab();
  }

  function deleteCurrentNote(){
    if(!state.currentVerseRef) return;
    delete state.notes[state.currentVerseRef];
    els.noteInput.value = '';
    saveState();
    renderNotesTab();
  }

  function renderSaved(){
    els.savedVerses.innerHTML = state.savedVerses.length ? state.savedVerses.map(ref => renderStoredRef(ref)).join('') : '<div class="empty">No saved verses yet.</div>';
    els.savedHighlights.innerHTML = Object.keys(state.highlights).length ? Object.entries(state.highlights).map(([ref,color]) => renderStoredRef(ref, `Highlight: ${color}`)).join('') : '<div class="empty">No highlights yet.</div>';
    bindStoredRefClicks();
  }

  function renderNotesTab(){
    const refs = Object.keys(state.notes);
    els.allNotes.innerHTML = refs.length ? refs.map(ref => `<div class="result-card" data-open-ref="${escapeHtml(ref)}"><h3>${escapeHtml(ref)}</h3><p>${escapeHtml(state.notes[ref])}</p></div>`).join('') : '<div class="empty">No notes yet.</div>';
    bindStoredRefClicks();
  }

  function renderStoredRef(ref, meta=''){
    const text = verseTextByRef(ref);
    return `<div class="result-card" data-open-ref="${escapeHtml(ref)}"><h3>${escapeHtml(ref)}</h3><p>${escapeHtml(text)}</p>${meta?`<div class="meta">${escapeHtml(meta)}</div>`:''}</div>`;
  }

  function bindStoredRefClicks(){
    document.querySelectorAll('[data-open-ref]').forEach(node => node.addEventListener('click', () => jumpToRef(node.dataset.openRef)));
  }

  function verseTextByRef(ref){
    const m = ref.match(/^(.*) (\d+):(\d+)$/);
    if(!m) return '';
    const data = state.translations[state.currentTranslation][m[1]] || state.translations.KJV[m[1]] || {};
    return data[m[2]]?.[m[3]] || data[m[2]]?.[String(m[3])] || data[String(m[2])]?.[m[3]] || data[String(m[2])]?.[String(m[3])] || '';
  }

  async function doSearch(){
    const q = els.searchInput.value.trim().toLowerCase();
    if(!q) return;
    if(!state.searchIndex){
      els.searchStatus.textContent = 'Building search index…';
      await new Promise(r => setTimeout(r));
      buildSearchIndex();
      els.searchStatus.textContent = 'Search index ready.';
    }
    const results = state.searchIndex.filter(item => item.text.toLowerCase().includes(q)).slice(0,120);
    els.searchResults.innerHTML = results.length ? results.map(item => `<div class="result-card" data-open-ref="${escapeHtml(item.ref)}"><h3>${escapeHtml(item.ref)}</h3><p>${escapeHtml(item.text)}</p></div>`).join('') : '<div class="empty">No matches found.</div>';
    bindStoredRefClicks();
  }

  function buildSearchIndex(){
    const list = [];
    for(const book of state.bookOrder){
      const chapters = state.translations.KJV[book] || {};
      Object.keys(chapters).forEach(ch => {
        Object.keys(chapters[ch]).forEach(v => {
          list.push({ ref: `${book} ${ch}:${v}`, text: chapters[ch][v] });
        });
      });
    }
    state.searchIndex = list;
  }

  function renderOtto(){
    const localEntries = Object.entries(getLocalVariantMap()).map(([ref, data]) => ({ ref, ...data, sourceMode:'local' }));
    const liveEntries = Object.values(state.liveVariantCache).flat();
    const merged = new Map();
    localEntries.forEach(v => merged.set(v.ref, v));
    liveEntries.forEach(v => merged.set(v.ref, v));
    const all = Array.from(merged.values());
    const current = all.filter(v => v.ref.startsWith(`${state.currentBook} ${state.currentChapter}:`));
    const books = new Set(all.map(v => (v.ref.match(/^(.*) \d+:/) || [,''])[1])).size;
    els.ottoVariantCount.textContent = String(all.length);
    els.ottoBookCount.textContent = String(books);
    els.ottoCurrentCount.textContent = String(current.length);
    if(state.liveLoading){
      els.ottoFindings.innerHTML = '<div class="empty">Otto is checking live manuscript notes for this chapter…</div>';
      return;
    }
    els.ottoFindings.innerHTML = current.length ? current.map(data => `
      <div class="result-card" data-open-ref="${escapeHtml(data.ref)}">
        <h3>${escapeHtml(data.ref)}</h3>
        <p>${escapeHtml(data.summary || 'Variant found.')}</p>
        <div class="meta">${escapeHtml((data.witnesses||[]).join(', ') || data.academicSource || (data.sourceMode === 'live' ? 'Live web-backed result' : 'Local record'))}</div>
      </div>`).join('') : '<div class="empty">No variant records found for this chapter yet.</div>';
    bindStoredRefClicks();
  }

  function switchTab(name){
    els.tabs.forEach(tab => tab.classList.toggle('active', tab.dataset.tab === name));
    els.pages.forEach(page => page.classList.toggle('active', page.id === `tab-${name}`));
  }

  function prevChapter(){
    const chapters = Object.keys(getBookData()).map(Number).sort((a,b)=>a-b);
    const idx = chapters.indexOf(state.currentChapter);
    if(idx > 0){
      state.currentChapter = chapters[idx-1];
    } else {
      const bidx = state.bookOrder.indexOf(state.currentBook);
      if(bidx > 0){
        state.currentBook = state.bookOrder[bidx-1];
        const prevChs = Object.keys(getBookData()).map(Number).sort((a,b)=>a-b);
        state.currentChapter = prevChs[prevChs.length-1] || 1;
      }
      refreshChapterSelect();
    }
    renderChapter();
  }

  function nextChapter(){
    const chapters = Object.keys(getBookData()).map(Number).sort((a,b)=>a-b);
    const idx = chapters.indexOf(state.currentChapter);
    if(idx >= 0 && idx < chapters.length-1){
      state.currentChapter = chapters[idx+1];
    } else {
      const bidx = state.bookOrder.indexOf(state.currentBook);
      if(bidx < state.bookOrder.length-1){
        state.currentBook = state.bookOrder[bidx+1];
        state.currentChapter = 1;
      }
      refreshChapterSelect();
    }
    renderChapter();
  }

  function getBookData(){ return state.translations[state.currentTranslation][state.currentBook] || {}; }

  function loadState(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw){
        const saved = JSON.parse(raw);
        Object.assign(state, {
          currentTranslation: saved.currentTranslation || state.currentTranslation,
          currentBook: saved.currentBook || state.currentBook,
          currentChapter: saved.currentChapter || state.currentChapter,
          notes: saved.notes || {},
          highlights: saved.highlights || {},
          savedVerses: saved.savedVerses || []
        });
      }
      state.liveVariantCache = JSON.parse(localStorage.getItem(LIVE_CACHE_KEY) || '{}') || {};
    }catch(err){ console.warn('loadState failed', err); }
  }

  function saveState(){
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      currentTranslation: state.currentTranslation,
      currentBook: state.currentBook,
      currentChapter: state.currentChapter,
      notes: state.notes,
      highlights: state.highlights,
      savedVerses: state.savedVerses
    }));
    localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify(state.liveVariantCache));
  }

  function exportData(){
    const blob = new Blob([JSON.stringify({notes:state.notes,highlights:state.highlights,savedVerses:state.savedVerses,liveVariantCache:state.liveVariantCache}, null, 2)], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'bible-app-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function importData(e){
    const file = e.target.files && e.target.files[0];
    if(!file) return;
    file.text().then(text => {
      const data = JSON.parse(text);
      state.notes = data.notes || {};
      state.highlights = data.highlights || {};
      state.savedVerses = data.savedVerses || [];
      if(data.liveVariantCache && typeof data.liveVariantCache === 'object') state.liveVariantCache = data.liveVariantCache;
      saveState();
      renderChapter();
      renderSaved();
      renderNotesTab();
      alert('Import complete.');
    }).catch(() => alert('Import failed. Make sure the JSON file is valid.'));
  }

  function bindSwipe(){
    let x0 = null;
    document.addEventListener('touchstart', (e) => {
      const t = e.target.closest('input,textarea,select,.drawer-sheet');
      if(t && t.closest('.drawer-sheet')) return;
      x0 = e.changedTouches[0].clientX;
    }, {passive:true});
    document.addEventListener('touchend', (e) => {
      if(x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if(Math.abs(dx) < 90 || !document.getElementById('tab-read').classList.contains('active')) return;
      if(dx < 0) nextChapter(); else prevChapter();
    }, {passive:true});
  }

  function primeVoices(force){
    if(force || !state.voices.length){
      state.voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    }
    if(window.speechSynthesis){
      window.speechSynthesis.onvoiceschanged = () => { state.voices = window.speechSynthesis.getVoices(); };
    }
  }

  function getVoice(){
    const voices = state.voices.length ? state.voices : (window.speechSynthesis ? window.speechSynthesis.getVoices() : []);
    const preferences = [
      /aria/i, /jenny/i, /samantha/i, /ava/i, /victoria/i, /zira/i, /female/i,
      /google us english/i, /google uk english female/i, /susan/i, /karen/i
    ];
    for(const pattern of preferences){
      const match = voices.find(v => /^en/i.test(v.lang || '') && pattern.test(v.name || ''));
      if(match) return match;
    }
    return voices.find(v => /en(-|_)?(US|GB)/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || voices[0] || null;
  }

  function unlockSpeech(){
    if(state.speechUnlocked || !window.speechSynthesis) return;
    try{
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
      window.speechSynthesis.cancel();
      state.speechUnlocked = true;
    }catch(err){ console.warn(err); }
  }

  function speakText(text){
    if(!window.speechSynthesis || !window.SpeechSynthesisUtterance){ alert('Speech is not available in this browser.'); return; }
    unlockSpeech();
    stopSpeech();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.9;
    utter.pitch = 1.12;
    utter.voice = getVoice();
    try{ window.speechSynthesis.speak(utter); }catch(err){ alert('Speech could not start on this device.'); }
  }

  function speakChapter(){
    const chapter = getChapterData();
    const entries = Object.keys(chapter).map(Number).sort((a,b)=>a-b).map(v => chapter[v]);
    speakText(entries.join(' '));
  }

  function speakCurrentVerse(){
    if(!state.currentVerseRef) return;
    speakText(verseTextByRef(state.currentVerseRef));
  }

  function stopSpeech(){
    if(window.speechSynthesis) window.speechSynthesis.cancel();
  }

  async function fetchLiveVariantsForCurrentChapter(){
    const key = chapterKey();
    if(state.liveLoading) return;
    if(state.liveVariantCache[key]?.length) return;
    const verses = getChapterData();
    const verseEntries = Object.keys(verses).map(Number).sort((a,b)=>a-b).slice(0, 20).map(v => ({ verse: v, text: verses[v] }));
    if(!verseEntries.length) return;
    state.liveLoading = true;
    renderOtto();
    try{
      const resp = await fetch(`/api/variants?book=${encodeURIComponent(state.currentBook)}&chapter=${encodeURIComponent(state.currentChapter)}`, {
        headers: { 'Accept': 'application/json' }
      });
      if(!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const normalized = normalizeLiveVariants(data.variants || []);
      state.liveVariantCache[key] = normalized;
      saveState();
      if(state.lastRenderedChapterKey === key){
        renderChapter();
      }
    } catch(err){
      console.warn('Live variants unavailable', err);
      if(!state.liveVariantCache[key]) state.liveVariantCache[key] = [];
      renderOtto();
    } finally {
      state.liveLoading = false;
      renderOtto();
      openCurrentPanelIfNeeded();
    }
  }

  function normalizeLiveVariants(list){
    return list.map(item => {
      const verse = Number(item.verse);
      const ref = makeRef(state.currentBook, state.currentChapter, verse);
      const reading = item.reading || item.earliestReading || item.alternateReading || '';
      const details = item.details || item.whyItMatters || item.transmissionNote || '';
      const witnesses = Array.isArray(item.witnesses) ? item.witnesses : [];
      return {
        ref,
        verse,
        severity: item.severity || item.type || 'yellow',
        phrase: item.phrase || '',
        summary: item.summary || 'Live manuscript note found for this verse.',
        reading,
        details,
        witnesses,
        sources: Array.isArray(item.sources) ? item.sources : [],
        academicSource: item.academicSource || item.sourceName || '',
        sourceUrl: item.sourceUrl || item.url || '',
        sourceMode: 'live'
      };
    }).filter(v => Number.isFinite(v.verse) && v.verse > 0);
  }

  function registerSW(){
    if('serviceWorker' in navigator){
      window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {}));
    }
  }

  function escapeHtml(value){
    return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }

  function escapeAttr(value){
    return escapeHtml(value).replace(/`/g, '&#96;');
  }
})();
