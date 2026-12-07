// ---------------------------------------------------------
// Koza IPTV Pro - V76 (Metin & Durum Logu Güncellemeleri)
// ---------------------------------------------------------

var defaultM3uSources = [
];

var m3uSources = defaultM3uSources.slice();

var CACHE_KEY_DATA = "koza_cache_v76";
var CACHE_KEY_SOURCES = "koza_sources_v76";
var CACHE_KEY_FAVS = "koza_favs";
var CACHE_KEY_SETTINGS = "koza_settings_v76";
var CACHE_KEY_LAST = "koza_last_chan";

var settings = {
    startMode: "FIRST_MAIN",
    bufferMode: "BALANCED",
    aspectRatio: "FULL",
    autoFailover: true,
    cleanNames: false,
    showStreamUrl: false,
    showLogos: true,
    uiTimeout: 4000,
    dockRight: true
};

var sourceData = [];
var favoritesList = [];

var curSrcIdx = 0;
var curCatIdx = 0;
var curChanIdx = 0;
var currentSourceIdx = 0;
var idleTimer = null;
var isAppReady = false;
var hasStartedInitialPlay = false;

var longPressTimer = null;
var isOptionsOpen = false;
var isSettingsOpen = false;
var isAddFormOpen = false;
var formFocusIdx = 0;
var settingCursor = 0;
var mergePool = [];

var VISIBLE_ROWS = 8;

var Keys = {
    UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39, ENTER: 13, BACK: 10009,
    CH_UP: 427, CH_DOWN: 428, PLAY_PAUSE: 10252,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406
};

function initEmptySourceData() {
    sourceData = [];
    for (var i = 0; i < m3uSources.length; i++) {
        sourceData.push({ catNames: [], categories: {} });
    }
}

function loadCustomSources() {
    try {
        var raw = localStorage.getItem(CACHE_KEY_SOURCES);
        if (raw) {
            var parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                m3uSources = parsed;
            }
        }
    } catch (e) {}
}

function saveCustomSources() {
    try {
        localStorage.setItem(CACHE_KEY_SOURCES, JSON.stringify(m3uSources));
    } catch (e) {}
}

function setLog(msg) {
    var el = document.getElementById("statusLog");
    if (el) {
        var d = new Date();
        var ts = (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" +
                 (d.getMinutes() < 10 ? "0" : "") + d.getMinutes() + ":" +
                 (d.getSeconds() < 10 ? "0" : "") + d.getSeconds();
        el.textContent = "[" + ts + "] " + msg;
    }
}

function setBackdropState(isPlaying, title, sub) {
    var bd = document.getElementById("qledBackdrop");
    var ph = document.getElementById("streamPlaceholder");
    if (!bd) { return; }
    if (isPlaying) {
        bd.classList.add("playing");
        if (ph) { ph.classList.remove("visible"); }
    } else {
        bd.classList.remove("playing");
        if (ph) { ph.classList.add("visible"); }
        if (title) { document.getElementById("placeholderTitle").textContent = title; }
        if (sub) { document.getElementById("placeholderSub").textContent = sub; }
    }
}

function maskUrl(url) {
    if (!url) { return ""; }
    try {
        var parts = url.split("/");
        if (parts.length < 3) { return url.substring(0, 18) + "..."; }
        return parts[0] + "//" + parts[2] + "/*****" + url.substring(url.length - 6);
    } catch (e) {
        return "http://********";
    }
}

function formatDescText(catName, statusText, url) {
    var base = "[" + catName + "] " + statusText;
    if (settings.showStreamUrl && url) {
        return base + " • " + maskUrl(url);
    }
    return base;
}

function cleanChannelTitle(rawName) {
    if (!settings.cleanNames || !rawName) { return rawName || "Bilinmeyen Kanal"; }
    return rawName
        .replace(/^(\[.*?\]|\(.*?\)|TR\s*[:|\-]|VIP\s*[:|\-]|FHD\s*[:|\-]|HD\s*[:|\-]|4K\s*[:|\-])\s*/gi, "")
        .replace(/\s*(\|\s*(FHD|HD|SD|4K|HEVC|H265|RAW)|\[(FHD|HD|SD|4K)\])\s*$/gi, "")
        .trim() || rawName;
}

function loadSettings() {
    try {
        var raw = localStorage.getItem(CACHE_KEY_SETTINGS);
        if (raw) {
            var parsed = JSON.parse(raw);
            for (var k in parsed) {
                if (parsed.hasOwnProperty(k)) { settings[k] = parsed[k]; }
            }
        }
    } catch (e) {}
}

function saveSettings() {
    try {
        localStorage.setItem(CACHE_KEY_SETTINGS, JSON.stringify(settings));
    } catch (e) {}
}

function applyMenuDock() {
    var leftMenu = document.getElementById("leftMenu");
    if (!leftMenu) { return; }
    if (settings.dockRight) {
        leftMenu.classList.add("dock-right");
    } else {
        leftMenu.classList.remove("dock-right");
    }
}

function sortFavorites() {
    favoritesList.sort(function(a, b) {
        return a.name.localeCompare(b.name, "tr", { sensitivity: "base" });
    });
}

function getSourceCategories(srcIdx) {
    var sd = sourceData[srcIdx];
    var list = sd ? sd.catNames.slice() : [];
    if (favoritesList.length > 0) {
        list.push("FAVORİLER");
    }
    return list;
}

function getChannelsFor(srcIdx, catName) {
    if (catName === "FAVORİLER") {
        return favoritesList.filter(function(c) { return !c.hidden; });
    }
    var sd = sourceData[srcIdx];
    if (!sd || !sd.categories[catName]) { return []; }
    return sd.categories[catName].filter(function(c) { return !c.hidden; });
}

function getActiveList() {
    var cats = getSourceCategories(curSrcIdx);
    var cName = cats[curCatIdx];
    if (!cName) { return []; }
    return getChannelsFor(curSrcIdx, cName);
}

function hasAnyCachedChannels() {
    for (var i = 0; i < sourceData.length; i++) {
        if (sourceData[i] && sourceData[i].catNames.length > 0) {
            return true;
        }
    }
    return false;
}

function loadFromCacheFast() {
    initEmptySourceData();
    try {
        var raw = localStorage.getItem(CACHE_KEY_DATA);
        if (!raw) { return false; }
        var cached = JSON.parse(raw);
        if (!cached || !cached.sources) { return false; }
        for (var i = 0; i < m3uSources.length; i++) {
            if (cached.sources[i]) {
                sourceData[i] = cached.sources[i];
            }
        }
        return hasAnyCachedChannels();
    } catch (e) {
        return false;
    }
}

function saveToCache() {
    try {
        var slimSources = [];
        var total = 0;
        for (var s = 0; s < m3uSources.length; s++) {
            var sd = sourceData[s] || { catNames: [], categories: {} };
            var slimCats = {};
            var validCats = [];
            for (var c = 0; c < sd.catNames.length; c++) {
                var cName = sd.catNames[c];
                var chans = sd.categories[cName] || [];
                var arr = [];
                for (var k = 0; k < chans.length; k++) {
                    if (total >= 4500) { break; }
                    arr.push({
                        name: chans[k].name,
                        url: chans[k].url,
                        logo: chans[k].logo || "",
                        cat: cName,
                        srcIdx: s,
                        sources: chans[k].sources
                    });
                    total++;
                }
                if (arr.length > 0) {
                    slimCats[cName] = arr;
                    validCats.push(cName);
                }
            }
            slimSources.push({ catNames: validCats, categories: slimCats });
        }
        localStorage.setItem(CACHE_KEY_DATA, JSON.stringify({
            sources: slimSources,
            updatedAt: Date.now()
        }));
        setLog("Önbellek güncellendi (" + total + " kanal)");
    } catch (e) {
        setLog("Canlı liste aktif");
    }
}

window.onload = function() {
    try {
        tizen.tvinputdevice.registerKey("ChannelUp");
        tizen.tvinputdevice.registerKey("ChannelDown");
        tizen.tvinputdevice.registerKey("MediaPlayPause");
        tizen.tvinputdevice.registerKey("ColorF0Red");
        tizen.tvinputdevice.registerKey("ColorF1Green");
        tizen.tvinputdevice.registerKey("ColorF2Yellow");
        tizen.tvinputdevice.registerKey("ColorF3Blue");
    } catch (e) {}

    loadSettings();
    loadCustomSources();
    applyMenuDock();

    try {
        var savedFavs = localStorage.getItem(CACHE_KEY_FAVS);
        if (savedFavs) {
            favoritesList = JSON.parse(savedFavs);
            sortFavorites();
        }
    } catch (e) {}

    setInterval(updateClock, 1000);
    updateClock();

    var hasCache = loadFromCacheFast();
    if (hasCache) {
        isAppReady = true;
        var ldr = document.getElementById("loader");
        if (ldr) { ldr.style.display = "none"; }
        setLog("Önbellekten açıldı • Kaynaklar güncelleniyor...");
        selectInitialSourceAndPlay();
    } else {
        setLog("İlk açılış: Kaynaklar indiriliyor...");
    }

    refreshAllSourcesInBackground(!hasCache);
};

var pendingSources = 0;

function refreshAllSourcesInBackground(isColdStart) {
    var badge = document.getElementById("syncBadge");
    if (badge) {
        badge.textContent = "Kaynaklar güncelleniyor...";
        badge.classList.remove("hidden");
    }

    while (sourceData.length < m3uSources.length) {
        sourceData.push({ catNames: [], categories: {} });
    }

    pendingSources = m3uSources.length;
    for (var s = 0; s < m3uSources.length; s++) {
        fetchSource(m3uSources[s].url, s, isColdStart);
    }
}

function fetchSource(url, srcIdx, isColdStart) {
    var xhr = new XMLHttpRequest();
    var bustUrl = url + (url.indexOf("?") > -1 ? "&" : "?") + "_t=" + Date.now();
    xhr.open("GET", bustUrl, true);
    xhr.timeout = 25000;
    xhr.onreadystatechange = function() {
        if (this.readyState === 4) {
            if (this.status === 200 && this.responseText) {
                var parsed = parseM3U(this.responseText, srcIdx);
                if (parsed.catNames.length > 0) {
                    sourceData[srcIdx] = parsed;
                    setLog(m3uSources[srcIdx].name + " güncellendi (" + parsed.catNames.length + " kategori)");

                    if (srcIdx === curSrcIdx) {
                        renderUI();
                    }
                    if (isColdStart && !isAppReady && srcIdx === 0) {
                        isAppReady = true;
                        var ldr = document.getElementById("loader");
                        if (ldr) { ldr.style.display = "none"; }
                        selectInitialSourceAndPlay();
                    }
                }
            } else {
                setLog(m3uSources[srcIdx].name + " yanıt vermedi (" + this.status + ")");
            }

            pendingSources--;
            if (pendingSources <= 0) {
                finalizeBackgroundSync();
            }
        }
    };
    xhr.onerror = function() {
        pendingSources--;
        if (pendingSources <= 0) { finalizeBackgroundSync(); }
    };
    xhr.send();
}

function parseM3U(data, srcIdx) {
    var lines = data.split(/\r?\n/);
    var res = { catNames: [], categories: {} };

    for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf("#EXTINF") === 0) {
            var catM = line.match(/group-title="([^"]+)"/i);
            var curCat = (catM && catM[1].trim()) ? catM[1].trim().toUpperCase() : "GENEL";

            var logoM = line.match(/tvg-logo="([^"]+)"/i);
            var logoUrl = (logoM && logoM[1].trim()) ? logoM[1].trim() : "";

            var rawName = line.substring(line.lastIndexOf(",") + 1).trim();
            var nextLine = (lines[i + 1]) ? lines[i + 1].trim() : "";

            if (nextLine.indexOf("http") === 0) {
                if (!res.categories[curCat]) {
                    res.categories[curCat] = [];
                    res.catNames.push(curCat);
                }
                res.categories[curCat].push({
                    name: rawName,
                    url: nextLine,
                    logo: logoUrl,
                    cat: curCat,
                    srcIdx: srcIdx,
                    sources: [nextLine],
                    hidden: false
                });
                i++;
            }
        }
    }
    return res;
}

function finalizeBackgroundSync() {
    var badge = document.getElementById("syncBadge");
    if (badge) { badge.classList.add("hidden"); }

    var cats = getSourceCategories(curSrcIdx);
    if (curCatIdx >= cats.length) { curCatIdx = 0; }
    var list = getActiveList();
    if (curChanIdx >= list.length) { curChanIdx = 0; }

    renderUI();
    saveToCache();

    if (!hasStartedInitialPlay) {
        selectInitialSourceAndPlay();
    } else {
        setLog("Kaynaklar güncel • " + m3uSources[curSrcIdx].name);
    }
}

function selectInitialSourceAndPlay() {
    hasStartedInitialPlay = true;

    curSrcIdx = 0;
    if (!sourceData[0] || sourceData[0].catNames.length === 0) {
        for (var i = 1; i < sourceData.length; i++) {
            if (sourceData[i] && sourceData[i].catNames.length > 0) {
                curSrcIdx = i;
                break;
            }
        }
    }

    if (settings.startMode === "FAVORITES" && favoritesList.length > 0) {
        var cats = getSourceCategories(curSrcIdx);
        var favIdx = cats.indexOf("FAVORİLER");
        curCatIdx = (favIdx > -1) ? favIdx : 0;
        curChanIdx = 0;
    } else if (settings.startMode === "LAST_WATCHED") {
        var lastRaw = localStorage.getItem(CACHE_KEY_LAST);
        var found = false;
        if (lastRaw) {
            try {
                var last = JSON.parse(lastRaw);
                if (typeof last.srcIdx === "number" && sourceData[last.srcIdx]) {
                    var cList = sourceData[last.srcIdx].catNames;
                    var cIdx = cList.indexOf(last.cat);
                    if (cIdx > -1) {
                        var chans = sourceData[last.srcIdx].categories[last.cat] || [];
                        for (var k = 0; k < chans.length; k++) {
                            if (chans[k].url === last.url) {
                                curSrcIdx = last.srcIdx;
                                curCatIdx = cIdx;
                                curChanIdx = k;
                                found = true;
                                break;
                            }
                        }
                    }
                }
            } catch (e) {}
        }
        if (!found) {
            curCatIdx = 0;
            curChanIdx = 0;
        }
    } else {
        curCatIdx = 0;
        curChanIdx = 0;
    }

    renderUI();
    wakeUpUI(true);
    play();
}

function switchSource(dir) {
    curSrcIdx = (curSrcIdx + dir + m3uSources.length) % m3uSources.length;
    curCatIdx = 0;
    curChanIdx = 0;

    var cats = getSourceCategories(curSrcIdx);
    renderUI();
    wakeUpUI(true);

    if (cats.length > 0) {
        setLog(m3uSources[curSrcIdx].name + " • " + cats[0] + " (" + cats.length + ")");
    } else {
        setLog(m3uSources[curSrcIdx].name);
    }
}

function switchCategoryInSource(dir) {
    var cats = getSourceCategories(curSrcIdx);
    if (cats.length === 0) { return; }
    curCatIdx = (curCatIdx + dir + cats.length) % cats.length;
    curChanIdx = 0;
    renderUI();
    wakeUpUI(true);
    setLog("Kategori: " + cats[curCatIdx] + " (" + getActiveList().length + " kanal)");
}

function switchChannelDirect(dir) {
    var list = getActiveList();
    if (list.length === 0) { return; }
    curChanIdx = (curChanIdx + dir + list.length) % list.length;
    renderUI();
    wakeUpUI(false);
    play();
}

function play() {
    var list = getActiveList();
    var chan = list[curChanIdx];
    if (!chan) { return; }

    try {
        localStorage.setItem(CACHE_KEY_LAST, JSON.stringify({
            url: chan.url,
            cat: chan.cat,
            srcIdx: curSrcIdx
        }));
    } catch (e) {}

    currentSourceIdx = 0;
    startStream(chan);
}

function applyLogoToBanner(chan, displayName) {
    var img = document.getElementById("infoLogo");
    var fb = document.getElementById("infoLogoFallback");
    fb.textContent = displayName.substring(0, 2).toUpperCase();

    if (settings.showLogos && chan.logo) {
        img.onload = function() {
            img.style.display = "block";
            fb.style.display = "none";
        };
        img.onerror = function() {
            img.style.display = "none";
            fb.style.display = "block";
        };
        img.src = chan.logo;
    } else {
        img.style.display = "none";
        fb.style.display = "block";
    }
}

function startStream(chan) {
    var url = chan.sources[currentSourceIdx];
    if (!url) { return; }

    var displayName = cleanChannelTitle(chan.name);
    var srcLabel = m3uSources[curSrcIdx] ? m3uSources[curSrcIdx].name : ("Kaynak " + (curSrcIdx + 1));

    document.getElementById("infoNumber").textContent = (curChanIdx + 1);
    document.getElementById("infoName").textContent = displayName;
    document.getElementById("sourceBadge").textContent = srcLabel;
    document.getElementById("infoDesc").textContent = formatDescText(chan.cat, "Bağlanıyor...", url);
    document.getElementById("infoDesc").style.color = "#facc15";
    document.getElementById("favBadge").style.display = isChannelFavorite(chan.url) ? "inline-block" : "none";

    applyLogoToBanner(chan, displayName);
    setBackdropState(false, displayName, srcLabel + " • " + chan.cat);
    setLog("Bağlanıyor: " + displayName + " • " + chan.cat);

    try {
        webapis.avplay.stop();
        webapis.avplay.close();
    } catch (e) {}

    try {
        webapis.avplay.open(url);
        webapis.avplay.setDisplayRect(0, 0, 1920, 1080);

        try {
            var mode = (settings.aspectRatio === "ORIGINAL") ?
                "PLAYER_DISPLAY_MODE_LETTER_BOX" :
                "PLAYER_DISPLAY_MODE_FULL_SCREEN";
            webapis.avplay.setDisplayMethod(mode);
        } catch (e) {}

        try {
            var bufSec = (settings.bufferMode === "HIGH") ? 6 : (settings.bufferMode === "FAST" ? 1 : 3);
            webapis.avplay.setTimeoutForBuffering(bufSec);
        } catch (e) {}

        webapis.avplay.setListener({
            onbufferingstart: function() {
                setLog("Tamponlanıyor: " + displayName);
            },
            onbufferingprogress: function(percent) {
                setLog("Tamponlanıyor %" + percent + " • " + displayName);
            },
            onbufferingcomplete: function() {
                setBackdropState(true);
                document.getElementById("infoDesc").textContent = formatDescText(chan.cat, "Yayında", url);
                document.getElementById("infoDesc").style.color = "#4ade80";
                setLog("Yayında: " + displayName);
            },
            onstreamcompleted: function() {
                setBackdropState(false, displayName, "Yayın sona erdi");
                tryNextSource(chan);
            },
            onerror: function(err) {
                setBackdropState(false, displayName, "Sinyal alınamadı (" + err + ")");
                document.getElementById("infoDesc").textContent = formatDescText(chan.cat, "Yayın hatası (" + err + ")", url);
                document.getElementById("infoDesc").style.color = "#f87171";
                setLog("Yayın hatası (" + err + "): " + displayName);
                tryNextSource(chan);
            }
        });

        webapis.avplay.prepareAsync(
            function() {
                webapis.avplay.play();
                setBackdropState(true);
            },
            function() {
                setBackdropState(false, displayName, "Akış açılamadı");
                tryNextSource(chan);
            }
        );
    } catch (e) {
        setLog("AVPlay hatası: " + e.message);
    }
}

function tryNextSource(chan) {
    if (!settings.autoFailover) { return; }
    if (currentSourceIdx < chan.sources.length - 1) {
        currentSourceIdx++;
        startStream(chan);
    }
}

function wakeUpUI(showFullList) {
    var gui = document.getElementById("globalUI");
    var leftMenu = document.getElementById("leftMenu");
    if (gui) { gui.classList.add("show"); }

    if (isOptionsOpen || isSettingsOpen) {
        if (leftMenu) { leftMenu.style.display = "flex"; }
    } else {
        if (leftMenu) { leftMenu.style.display = showFullList ? "flex" : "none"; }
    }

    if (idleTimer) { clearTimeout(idleTimer); }
    if (!isOptionsOpen && !isSettingsOpen && settings.uiTimeout > 0) {
        idleTimer = setTimeout(function() {
            if (gui) { gui.classList.remove("show"); }
        }, settings.uiTimeout);
    }
}

function focusFormField(idx) {
    var targets = [
        document.getElementById("newSourceName"),
        document.getElementById("newSourceUrl"),
        document.getElementById("saveSourceBtn"),
        document.getElementById("cancelSourceBtn")
    ];
    formFocusIdx = (idx + targets.length) % targets.length;
    var el = targets[formFocusIdx];
    if (el) {
        el.focus();
        if (el.scrollIntoView) {
            el.scrollIntoView({ block: "nearest" });
        }
    }
}

function toggleAddSourceForm(show) {
    var form = document.getElementById("addSourceForm");
    var box = document.getElementById("settingsBox");
    if (!form) { return; }

    isAddFormOpen = !!show;
    form.style.display = show ? "block" : "none";

    if (show) {
        var nameInput = document.getElementById("newSourceName");
        var urlInput = document.getElementById("newSourceUrl");
        if (nameInput) { nameInput.value = "Kaynak " + (m3uSources.length + 1); }
        if (urlInput) { urlInput.value = ""; }

        setTimeout(function() {
            if (box) { box.scrollTop = box.scrollHeight; }
            focusFormField(0);
        }, 50);
        setLog("Kaynak adı ve M3U linkini girin");
    } else {
        formFocusIdx = 0;
        if (document.activeElement && document.activeElement.blur) {
            document.activeElement.blur();
        }
    }
}

function saveNewSourceFromForm() {
    var nameInput = document.getElementById("newSourceName");
    var urlInput = document.getElementById("newSourceUrl");
    var sName = nameInput ? nameInput.value.trim() : "";
    var sUrl = urlInput ? urlInput.value.trim() : "";

    if (!sUrl || sUrl.indexOf("http") !== 0) {
        setLog("Geçerli bir http/https link girin");
        focusFormField(1);
        return;
    }
    if (!sName) {
        sName = "Kaynak " + (m3uSources.length + 1);
    }

    m3uSources.push({ name: sName, url: sUrl });
    sourceData.push({ catNames: [], categories: {} });
    saveCustomSources();

    var newIdx = m3uSources.length - 1;
    curSrcIdx = newIdx;
    curCatIdx = 0;
    curChanIdx = 0;

    toggleAddSourceForm(false);
    closeSettings();
    renderUI();
    setLog(sName + " eklendi, indiriliyor...");
    fetchSource(sUrl, newIdx, false);
}

var settingsSchema = [
    {
        key: "dockRight",
        label: "Kanal Listesi Konumu",
        desc: "Kanal listesini sağda veya solda göster",
        getText: function() { return settings.dockRight ? "SAĞ" : "SOL"; },
        toggle: function() {
            settings.dockRight = !settings.dockRight;
            applyMenuDock();
        }
    },
    {
        key: "addSource",
        label: "Yeni Kaynak Ekle (İsim + Link)",
        desc: "Yeni bir M3U/M3U8 yayın listesi adı ve adresi ekleyin",
        getText: function() { return "+ KAYNAK EKLE"; },
        toggle: function() { toggleAddSourceForm(true); }
    },
    {
        key: "showStreamUrl",
        label: "Alt Barda Yayın Linkini Göster",
        desc: "Açıkken alt bilgi satırında yayın adresini gösterir",
        getText: function() { return settings.showStreamUrl ? "AÇIK" : "KAPALI"; },
        toggle: function() { settings.showStreamUrl = !settings.showStreamUrl; }
    },
    {
        key: "cleanNames",
        label: "Kanal İsimlerini Temizle",
        desc: "TR:, VIP:, | HD | gibi etiketleri temizler",
        getText: function() { return settings.cleanNames ? "AÇIK" : "KAPALI"; },
        toggle: function() { settings.cleanNames = !settings.cleanNames; renderUI(); }
    },
    {
        key: "startMode",
        label: "Açılış Kanalı / Kategorisi",
        desc: "Uygulama açıldığında başlayacak liste",
        getText: function() {
            if (settings.startMode === "FAVORITES") { return "Favoriler (1. Kanal)"; }
            if (settings.startMode === "LAST_WATCHED") { return "Son İzlenen Kanal"; }
            return "İlk Kaynak • İlk Kategori";
        },
        toggle: function(dir) {
            var modes = ["FIRST_MAIN", "LAST_WATCHED", "FAVORITES"];
            var idx = (modes.indexOf(settings.startMode) + dir + modes.length) % modes.length;
            settings.startMode = modes[idx];
        }
    },
    {
        key: "bufferMode",
        label: "Oynatıcı Tampon (Buffer) Modu",
        desc: "Varsayılan 3 saniye dengeli tampon veya hızlı/yüksek mod",
        getText: function() {
            if (settings.bufferMode === "HIGH") { return "Yüksek Tampon (6 sn)"; }
            if (settings.bufferMode === "FAST") { return "Hızlı Geçiş (1 sn)"; }
            return "Dengeli (3 sn)";
        },
        toggle: function(dir) {
            var modes = ["BALANCED", "FAST", "HIGH"];
            var idx = (modes.indexOf(settings.bufferMode) + dir + modes.length) % modes.length;
            settings.bufferMode = modes[idx];
        }
    },
    {
        key: "aspectRatio",
        label: "Görüntü En-Boy Oranı",
        desc: "Yayın ekran ölçekleme modu",
        getText: function() {
            return (settings.aspectRatio === "ORIGINAL") ? "Orijinal Oran" : "Tam Ekran (16:9)";
        },
        toggle: function() {
            settings.aspectRatio = (settings.aspectRatio === "FULL") ? "ORIGINAL" : "FULL";
        }
    },
    {
        key: "showLogos",
        label: "Kanal Logoları (TVG-Logo)",
        desc: "Listede ve bilgi çubuğunda kanal logolarını göster",
        getText: function() { return settings.showLogos ? "GÖSTER" : "GİZLE"; },
        toggle: function() { settings.showLogos = !settings.showLogos; renderUI(); }
    },
    {
        key: "autoFailover",
        label: "Otomatik Yedek Kaynak (Failover)",
        desc: "Yayın koparsa birleşik kanaldaki sıradaki kaynağa geç",
        getText: function() { return settings.autoFailover ? "AÇIK" : "KAPALI"; },
        toggle: function() { settings.autoFailover = !settings.autoFailover; }
    },
    {
        key: "uiTimeout",
        label: "Bilgi Çubuğu Zaman Aşımı",
        desc: "Varsayılan 4 saniye veya diğer süre seçenekleri",
        getText: function() {
            if (settings.uiTimeout === 0) { return "Sürekli Açık"; }
            return (settings.uiTimeout / 1000) + " Saniye";
        },
        toggle: function(dir) {
            var opts = [4000, 6000, 10000, 15000, 0];
            var idx = (opts.indexOf(settings.uiTimeout) + dir + opts.length) % opts.length;
            settings.uiTimeout = opts[idx];
        }
    },
    {
        key: "forceRefresh",
        label: "Kaynakları & Önbelleği Şimdi Yenile",
        desc: "Tüm M3U kaynaklarını tekrar indirir ve önbelleği günceller",
        getText: function() { return "ŞİMDİ GÜNCELLE"; },
        toggle: function() {
            closeSettings();
            setLog("Kaynaklar yenileniyor...");
            refreshAllSourcesInBackground(false);
        }
    }
];

function openSettings() {
    isSettingsOpen = true;
    settingCursor = 0;
    toggleAddSourceForm(false);
    document.getElementById("settingsModal").classList.add("open");
    var box = document.getElementById("settingsBox");
    if (box) { box.scrollTop = 0; }
    renderSettings();
    wakeUpUI(true);
    setLog("Ayarlar • [YEŞİL] Kapat");
}

function closeSettings() {
    isSettingsOpen = false;
    toggleAddSourceForm(false);
    document.getElementById("settingsModal").classList.remove("open");
    saveSettings();
    wakeUpUI(true);
    setLog("Ayarlar kaydedildi");
}

function renderSettings() {
    var container = document.getElementById("settingsList");
    var html = "";
    for (var i = 0; i < settingsSchema.length; i++) {
        var item = settingsSchema[i];
        var cls = (i === settingCursor) ? "setting-row active" : "setting-row";
        html += '<div id="setRow_' + i + '" class="' + cls + '">' +
                '<div><div class="setting-label">' + item.label + '</div>' +
                '<div class="setting-desc">' + item.desc + '</div></div>' +
                '<div class="setting-val">' + item.getText() + '</div>' +
                '</div>';
    }
    container.innerHTML = html;

    var activeEl = document.getElementById("setRow_" + settingCursor);
    if (activeEl && activeEl.scrollIntoView) {
        activeEl.scrollIntoView({ block: "nearest" });
    }
}

document.addEventListener("keydown", function(e) {
    if (isAddFormOpen) {
        if (e.keyCode === Keys.DOWN) {
            focusFormField(formFocusIdx + 1);
            e.preventDefault();
            return;
        }
        if (e.keyCode === Keys.UP) {
            focusFormField(formFocusIdx - 1);
            e.preventDefault();
            return;
        }
        if (e.keyCode === Keys.ENTER) {
            if (formFocusIdx === 0) {
                focusFormField(1);
                e.preventDefault();
                return;
            }
            if (formFocusIdx === 1) {
                focusFormField(2);
                e.preventDefault();
                return;
            }
            if (formFocusIdx === 2) {
                saveNewSourceFromForm();
                e.preventDefault();
                return;
            }
            if (formFocusIdx === 3) {
                toggleAddSourceForm(false);
                e.preventDefault();
                return;
            }
        }
        if (e.keyCode === Keys.BACK) {
            toggleAddSourceForm(false);
            e.preventDefault();
            return;
        }
        return;
    }

    if (e.keyCode === Keys.GREEN) {
        if (isSettingsOpen) {
            closeSettings();
        } else {
            openSettings();
        }
        return;
    }

    if (e.keyCode === Keys.YELLOW && !isSettingsOpen) {
        addToMerge();
        return;
    }

    if (e.keyCode === Keys.BLUE && !isSettingsOpen) {
        finalizeMerge();
        return;
    }

    if (isSettingsOpen) {
        if (e.keyCode === Keys.UP) {
            settingCursor = (settingCursor - 1 + settingsSchema.length) % settingsSchema.length;
            renderSettings();
        } else if (e.keyCode === Keys.DOWN) {
            settingCursor = (settingCursor + 1) % settingsSchema.length;
            renderSettings();
        } else if (e.keyCode === Keys.LEFT) {
            settingsSchema[settingCursor].toggle(-1);
            renderSettings();
        } else if (e.keyCode === Keys.RIGHT || e.keyCode === Keys.ENTER) {
            settingsSchema[settingCursor].toggle(1);
            renderSettings();
        } else if (e.keyCode === Keys.BACK) {
            closeSettings();
            e.preventDefault();
        }
        return;
    }

    var list = getActiveList();
    var gui = document.getElementById("globalUI");
    var leftMenu = document.getElementById("leftMenu");
    var isUIVisible = gui && gui.classList.contains("show");
    var isMenuVisible = leftMenu && leftMenu.style.display !== "none";

    if (e.keyCode === Keys.RED) {
        switchSource(1);
        return;
    }

    if (e.keyCode === Keys.CH_UP) {
        switchChannelDirect(-1);
        return;
    }
    if (e.keyCode === Keys.CH_DOWN) {
        switchChannelDirect(1);
        return;
    }

    if (e.keyCode === Keys.ENTER) {
        if (isOptionsOpen) {
            toggleFavorite();
        } else if (!isUIVisible || !isMenuVisible) {
            wakeUpUI(true);
            setLog("Liste açıldı • Seçmek için OK basın");
        } else if (!longPressTimer) {
            longPressTimer = setTimeout(function() {
                longPressTimer = null;
                openOptions();
            }, 900);
        }
        return;
    }

    if (e.keyCode === Keys.UP && list.length > 0) {
        wakeUpUI(true);
        curChanIdx = (curChanIdx - 1 + list.length) % list.length;
        renderUI();
        return;
    }
    if (e.keyCode === Keys.DOWN && list.length > 0) {
        wakeUpUI(true);
        curChanIdx = (curChanIdx + 1) % list.length;
        renderUI();
        return;
    }

    if (isOptionsOpen) {
        if (e.keyCode === Keys.RIGHT) { addToMerge(); }
        if (e.keyCode === Keys.LEFT) { finalizeMerge(); }
    } else {
        if (e.keyCode === Keys.LEFT) {
            switchCategoryInSource(-1);
            return;
        }
        if (e.keyCode === Keys.RIGHT) {
            switchCategoryInSource(1);
            return;
        }
    }

    if (e.keyCode === Keys.BACK) {
        if (isOptionsOpen) {
            closeOptions();
            e.preventDefault();
            return;
        }
        if (isUIVisible && isMenuVisible) {
            leftMenu.style.display = "none";
            e.preventDefault();
        } else if (isUIVisible) {
            gui.classList.remove("show");
            e.preventDefault();
        }
    }
});

document.addEventListener("keyup", function(e) {
    if (e.keyCode === Keys.ENTER) {
        if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
            if (!isOptionsOpen && !isSettingsOpen && !isAddFormOpen) {
                var leftMenu = document.getElementById("leftMenu");
                if (leftMenu && leftMenu.style.display !== "none") {
                    play();
                }
            }
        }
    }
});

function openOptions() {
    isOptionsOpen = true;
    var list = getActiveList();
    var chan = list[curChanIdx];
    if (chan) {
        document.getElementById("infoName").textContent = "KANAL İŞLEMİ: " + cleanChannelTitle(chan.name);
        document.getElementById("infoDesc").innerHTML = "<b>[OK]</b> Favori &nbsp;|&nbsp; <b>[SARI]</b> Havuza Ekle &nbsp;|&nbsp; <b>[MAVİ]</b> Birleştir";
        document.getElementById("infoDesc").style.color = "#facc15";
    }
    wakeUpUI(true);
}

function addToMerge() {
    var list = getActiveList();
    var chan = list[curChanIdx];
    if (!chan) { return; }

    var exists = false;
    for (var i = 0; i < mergePool.length; i++) {
        if (mergePool[i].url === chan.url) { exists = true; break; }
    }
    if (!exists) {
        mergePool.push(JSON.parse(JSON.stringify(chan)));
    }

    var cats = getSourceCategories(curSrcIdx);
    if (cats[curCatIdx] === "FAVORİLER") {
        chan.hidden = true;
    }

    renderUI();
    setLog("Havuz: " + mergePool.length + " kanal (" + cleanChannelTitle(chan.name) + ")");
}

function finalizeMerge() {
    if (mergePool.length < 2) {
        setLog("Birleştirme için Sarı tuş ile en az 2 kanal ekleyin");
        return;
    }
    var base = JSON.parse(JSON.stringify(mergePool[0]));
    base.name = cleanChannelTitle(base.name) + " [BİRLEŞİK]";
    base.sources = mergePool.map(function(m) { return m.url; });
    base.hidden = false;

    for (var i = 0; i < mergePool.length; i++) {
        for (var j = favoritesList.length - 1; j >= 0; j--) {
            if (favoritesList[j].url === mergePool[i].url) { favoritesList.splice(j, 1); }
        }
    }
    favoritesList.push(base);
    sortFavorites();
    localStorage.setItem(CACHE_KEY_FAVS, JSON.stringify(favoritesList));
    mergePool = [];
    setLog("Kanallar birleştirildi • Favorilere eklendi");
    closeOptions();
}

function isChannelFavorite(url) {
    for (var i = 0; i < favoritesList.length; i++) {
        if (favoritesList[i].url === url) { return true; }
    }
    return false;
}

function toggleFavorite() {
    var list = getActiveList();
    var chan = list[curChanIdx];
    if (!chan) { return; }
    var idx = -1;
    for (var i = 0; i < favoritesList.length; i++) {
        if (favoritesList[i].url === chan.url) { idx = i; break; }
    }
    if (idx > -1) {
        favoritesList.splice(idx, 1);
        setLog("Favorilerden çıkarıldı: " + cleanChannelTitle(chan.name));
    } else {
        favoritesList.push(JSON.parse(JSON.stringify(chan)));
        setLog("Favorilere eklendi: " + cleanChannelTitle(chan.name));
    }
    sortFavorites();
    localStorage.setItem(CACHE_KEY_FAVS, JSON.stringify(favoritesList));
    renderUI();
}

function closeOptions() {
    isOptionsOpen = false;
    for (var i = 0; i < favoritesList.length; i++) { favoritesList[i].hidden = false; }
    renderUI();
    wakeUpUI(true);
}

function renderUI() {
    var prevSrc = m3uSources[(curSrcIdx - 1 + m3uSources.length) % m3uSources.length];
    var curSrc = m3uSources[curSrcIdx];
    var nextSrc = m3uSources[(curSrcIdx + 1) % m3uSources.length];

    document.getElementById("prevSource").textContent = "Önceki: " + (prevSrc ? prevSrc.name : "");
    document.getElementById("currentSource").textContent = curSrc ? curSrc.name : "KAYNAK";
    document.getElementById("nextSource").textContent = "Sonraki: " + (nextSrc ? nextSrc.name : "");

    var cats = getSourceCategories(curSrcIdx);
    if (curCatIdx >= cats.length) { curCatIdx = 0; }
    var activeCatName = cats[curCatIdx] || "KATEGORİ YOK";

    document.getElementById("currentCat").textContent = activeCatName;
    document.getElementById("catCounter").textContent = (cats.length > 0 ? (curCatIdx + 1) : 0) + "/" + cats.length;

    var listEl = document.getElementById("channelList");
    var list = getActiveList();
    document.getElementById("channelCountInfo").textContent = list.length + " Kanal";

    if (curChanIdx >= list.length) { curChanIdx = 0; }

    var half = Math.floor(VISIBLE_ROWS / 2);
    var start = Math.max(0, curChanIdx - half);
    var end = Math.min(list.length, start + VISIBLE_ROWS);
    if (end - start < VISIBLE_ROWS) {
        start = Math.max(0, end - VISIBLE_ROWS);
    }

    var frag = document.createDocumentFragment();
    for (var i = start; i < end; i++) {
        var ch = list[i];
        var div = document.createElement("div");
        div.className = (i === curChanIdx) ? "channel focus" : "channel";

        var displayName = cleanChannelTitle(ch.name);
        var isFav = isChannelFavorite(ch.url);
        var initial = displayName.substring(0, 2).toUpperCase();

        var logoHtml = "";
        if (settings.showLogos && ch.logo) {
            logoHtml = '<div class="ch-logo-box">' +
                       '<img src="' + ch.logo + '" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\';">' +
                       '<span class="ch-logo-initial" style="display:none;">' + initial + '</span>' +
                       '</div>';
        } else {
            logoHtml = '<div class="ch-logo-box"><span class="ch-logo-initial">' + initial + '</span></div>';
        }

        div.innerHTML = '<div class="ch-num">' + (i + 1) + '</div>' +
                        logoHtml +
                        '<div class="name">' + displayName + (isFav ? " *" : "") + '</div>';
        frag.appendChild(div);
    }

    listEl.innerHTML = "";
    listEl.appendChild(frag);
}

function updateClock() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes();
    var clockEl = document.getElementById("clock");
    if (clockEl) {
        clockEl.textContent = (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m);
    }
}