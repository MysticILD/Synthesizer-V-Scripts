function getClientInfo() {
    return {
        "name": "EN to Vocaloid EN Converter",
        "category": "MysticTools",
        "author": "MysticILD",
        "versionNumber": 5,
        "minEditorVersion": 65536
    };
}

var WIKI_MAP = {
    "aa": "Q",
    "ae": "{",
    "ah": "V",
    "ao": "O:",
    "aw": "aU",
    "ay": "aI",
    "eh": "e",
    "er": "@r",
    "ey": "eI",
    "ih": "I",
    "iy": "i:",
    "ow": "@U",
    "oy": "OI",
    "uh": "U",
    "uw": "u:",
    "ch": "tS",
    "dh": "D",
    "f": "f",
    "hh": "h",
    "jh": "dZ",
    "m": "m",
    "n": "n",
    "ng": "N",
    "r": "r",
    "s": "s",
    "sh": "S",
    "th": "T",
    "v": "v",
    "w": "w",
    "y": "j",
    "z": "z",
    "zh": "Z",
    "ax": "@",
    "dx": "d",
    "cl": "Sil",
    "tr": "th r",
    "dr": "dh r",
    "ts": "th s",
    "dz": "dh z"
};

var PLOSIVES = {
    "p": { "start": "ph", "end": "p" },
    "t": { "start": "th", "end": "t" },
    "k": { "start": "kh", "end": "k" },
    "b": { "start": "bh", "end": "b" },
    "d": { "start": "dh", "end": "d" },
    "g": { "start": "gh", "end": "g" }
};

var LIQUIDS = {
    "l": { "start": "l0", "end": "l" }
};

var VOWELS = [
    "Q", "{", "V", "O:", "aU", "aI", "e", "@r", "eI", "I", "i:",
    "@U", "OI", "U", "u:", "@", "Q@", "e@", "I@", "U@", "O@"
];

function splitPhonemeTail(phonemeStr) {
    if (!phonemeStr) return { "head": "", "tail": "" };
    var parts = phonemeStr.split(" ");
    var lastVowelIdx = -1;
    for (var i = 0; i < parts.length; i++) {
        if (VOWELS.indexOf(parts[i]) !== -1) {
            lastVowelIdx = i;
        }
    }
    if (lastVowelIdx === -1) return { "head": phonemeStr, "tail": "" };
    return {
        "head": parts.slice(0, lastVowelIdx + 1).join(" "),
        "tail": parts.slice(lastVowelIdx + 1).join(" ")
    };
}

function translateToXsampa(phonesStr, isSyllableStart) {
    if (!phonesStr) return "";
    phonesStr = phonesStr.replace(/\s+/g, " ").trim();
    var phones = phonesStr.split(" ");
    var result = [];
    for (var i = 0; i < phones.length; i++) {
        var clean = phones[i].replace(/[0-9]/g, "").toLowerCase();
        if (PLOSIVES[clean]) {
            result.push((i === 0 && isSyllableStart) ? PLOSIVES[clean].start : PLOSIVES[clean].end);
        } else if (LIQUIDS[clean]) {
            result.push((i === 0 && isSyllableStart) ? LIQUIDS[clean].start : LIQUIDS[clean].end);
        } else {
            result.push(WIKI_MAP[clean] || clean);
        }
    }
    return result.join(" ");
}

function forceLettersToXsampa(text, isSyllableStart) {
    var clean = text.toLowerCase().replace(/[^a-z]/g, "");
    if (!clean) return "";
    var res = [];
    for (var i = 0; i < clean.length; i++) {
        var c = clean[i];
        if (c === "a") res.push("Q");
        else if (c === "e") res.push("e");
        else if (c === "i" || c === "y") res.push("I");
        else if (c === "o") res.push("Q");
        else if (c === "u") res.push("V");
        else if (c === "c" || c === "k" || c === "q") res.push((i === 0 && isSyllableStart) ? "kh" : "k");
        else if (c === "p") res.push((i === 0 && isSyllableStart) ? "ph" : "p");
        else if (c === "t") res.push((i === 0 && isSyllableStart) ? "th" : "t");
        else if (c === "b") res.push((i === 0 && isSyllableStart) ? "bh" : "b");
        else if (c === "d") res.push((i === 0 && isSyllableStart) ? "dh" : "d");
        else if (c === "g") res.push((i === 0 && isSyllableStart) ? "gh" : "g");
        else if (c === "l") res.push((i === 0 && isSyllableStart) ? "l0" : "l");
        else if (WIKI_MAP[c]) res.push(WIKI_MAP[c]);
    }
    var hasVowel = false;
    for (var j = 0; j < res.length; j++) {
        if (VOWELS.indexOf(res[j]) !== -1) hasVowel = true;
    }
    if (!hasVowel) res.unshift("V");
    return res.join(" ");
}

function main() {
    if (typeof SV.getPhonemesForGroup !== "function") {
        SV.showMessageBox("Error", "This script requires Synthesizer V Studio 1.8.0 or higher.");
        return;
    }
    var project = SV.getProject();
    project.newUndoRecord();
    var numTracks = project.getNumTracks();
    var totalProcessed = 0;
    for (var t = 0; t < numTracks; t++) {
        var track = project.getTrack(t);
        var numGroups = track.getNumGroups();
        for (var g = 0; g < numGroups; g++) {
            var groupRef = track.getGroupReference(g);
            var group = groupRef.getTarget();
            var numNotes = group.getNumNotes();
            if (numNotes === 0) continue;
            var autoPhonemes = SV.getPhonemesForGroup(groupRef);
            var autoPhMap = {};
            var notes = [];
            for (var i = 0; i < numNotes; i++) {
                var n = group.getNote(i);
                notes.push(n);
                if (autoPhonemes) {
                    var key = n.getOnset() + "_" + n.getPitch();
                    autoPhMap[key] = autoPhonemes[i];
                }
            }
            notes.sort(function(a, b) { return a.getOnset() - b.getOnset(); });
            var chains = [];
            var currentChain = [];
            for (var j = 0; j < notes.length; j++) {
                var note = notes[j];
                var lyric = note.getLyrics();
                if (lyric !== "-") {
                    if (currentChain.length > 0) chains.push(currentChain);
                    currentChain = [note];
                } else {
                    if (currentChain.length > 0) {
                        currentChain.push(note);
                    } else {
                        chains.push([note]);
                    }
                }
            }
            if (currentChain.length > 0) chains.push(currentChain);
            for (var c = 0; c < chains.length; c++) {
                var chain = chains[c];
                var headNote = chain[0];
                var lyric = headNote.getLyrics();
                if (lyric === "-") {
                    headNote.setPhonemes("-");
                    totalProcessed++;
                    continue;
                }
                var key = headNote.getOnset() + "_" + headNote.getPitch();
                var rawPh = autoPhMap[key] || "";
                var userPh = headNote.getPhonemes();
                if (userPh && userPh !== "") {
                    rawPh = userPh;
                }
                var isSyllableStart = (lyric !== "+");
                var xsampa = "";
                if (rawPh !== "") {
                    xsampa = translateToXsampa(rawPh, isSyllableStart);
                } else {
                    xsampa = forceLettersToXsampa(lyric, isSyllableStart);
                }
                if (chain.length === 1) {
                    headNote.setPhonemes(xsampa);
                } else {
                    var split = splitPhonemeTail(xsampa);
                    headNote.setPhonemes(split.head);
                    for (var m = 1; m < chain.length - 1; m++) {
                        chain[m].setPhonemes("-");
                        totalProcessed++;
                    }
                    var lastNote = chain[chain.length - 1];
                    if (split.tail !== "") {
                        lastNote.setPhonemes("- " + split.tail);
                    } else {
                        lastNote.setPhonemes("-");
                    }
                    totalProcessed++;
                }
                if (lyric.indexOf("-") !== -1 && lyric !== "-") {
                    headNote.setLyrics(lyric.replace(/-/g, ""));
                }
                totalProcessed++;
            }
        }
    }
    SV.showMessageBox("Success", "Processed " + totalProcessed + " notes across the entire project!\nPhonemes locked to English Vocaloid X-SAMPA.");
    SV.finish();
}
